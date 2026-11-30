import { readFile, writeFile } from 'node:fs/promises'
import { logger } from '#/lib/logger'
import { createPgClient } from './backup-runtime'

/**
 * A runtime-independent logical backup. Data is selected as text and restored
 * through pg, so no pg_dump/pg_restore binaries are needed (useful when the API
 * runs on the host but PostgreSQL runs in Docker).
 */
export type BackupColumn = {
  name: string
  type: string
  insertable: boolean
  sequence: boolean
}

export type BackupTable = {
  schema: string
  name: string
  columns: BackupColumn[]
  rows: (string | null)[][]
}

export type DatabaseDump = {
  version: 1
  createdAt: string
  tables: BackupTable[]
}

type ColumnMeta = {
  schema: string
  tableName: string
  columnName: string
  dataType: string
  insertable: boolean
  sequence: boolean
}

type TableMeta = {
  schema: string
  name: string
  columns: ColumnMeta[]
}

type ForeignKeyEdge = { parent: string; child: string }

type SchemaMeta = {
  tables: Map<string, TableMeta>
  primaryKeys: Map<string, string[]>
  foreignKeys: ForeignKeyEdge[]
  selfForeignKeys: Map<string, string[]>
}

const INSERT_BATCH_SIZE = 100

export function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`
}

function tableKey(schema: string, name: string): string {
  return `${schema}.${name}`
}

function qualifiedTable(key: string): string {
  const [schema, name] = key.split('.')
  return `${quoteIdentifier(schema)}.${quoteIdentifier(name)}`
}

/** Parents before children, so foreign keys are satisfied during restore. */
export function orderTables(tables: string[], edges: ForeignKeyEdge[]): string[] {
  const indegree = new Map(tables.map((table) => [table, 0]))
  const children = new Map<string, string[]>()
  for (const edge of edges) {
    if (!indegree.has(edge.parent) || !indegree.has(edge.child)) continue
    indegree.set(edge.child, (indegree.get(edge.child) ?? 0) + 1)
    children.set(edge.parent, [...(children.get(edge.parent) ?? []), edge.child])
  }

  const queue = tables.filter((table) => indegree.get(table) === 0)
  const ordered: string[] = []
  while (queue.length) {
    const table = queue.shift() as string
    ordered.push(table)
    for (const child of children.get(table) ?? []) {
      const remaining = (indegree.get(child) ?? 0) - 1
      indegree.set(child, remaining)
      if (remaining === 0) queue.push(child)
    }
  }
  // Cycles are rare; append them so the restore still surfaces a clear DB error.
  for (const table of tables) {
    if (!ordered.includes(table)) ordered.push(table)
  }
  return ordered
}

/** Inserts child rows only after their parent row exists within a self-referencing table. */
export function orderRowsForSelfReferences(
  rows: (string | null)[][],
  columns: string[],
  primaryKeys: string[],
  selfForeignKeys: string[],
): (string | null)[][] {
  if (!selfForeignKeys.length || !primaryKeys.length) return rows

  const remaining = rows.slice()
  const ordered: (string | null)[][] = []
  const inserted = new Set<string>()
  const pkIndex = columns.indexOf(primaryKeys[0])
  const fkIndexes = selfForeignKeys.map((column) => columns.indexOf(column)).filter((index) => index >= 0)

  while (remaining.length) {
    let progressed = false
    for (let index = remaining.length - 1; index >= 0; index -= 1) {
      const row = remaining[index]
      const ready = fkIndexes.every((fkIndex) => {
        const value = row[fkIndex]
        return value === null || value === undefined || inserted.has(String(value))
      })
      if (!ready) continue
      ordered.push(row)
      if (pkIndex >= 0 && row[pkIndex] !== null && row[pkIndex] !== undefined) {
        inserted.add(String(row[pkIndex]))
      }
      remaining.splice(index, 1)
      progressed = true
    }
    if (!progressed) {
      ordered.push(...remaining)
      break
    }
  }
  return ordered
}

async function introspectSchema(client: { query: (sql: string) => Promise<{ rows: any[] }> }): Promise<SchemaMeta> {
  const columnsResult = await client.query(`
    SELECT
      n.nspname AS schema,
      c.relname AS table_name,
      a.attname AS column_name,
      format_type(a.atttypid, a.atttypmod) AS data_type,
      (a.attgenerated = '' AND a.attidentity <> 'a') AS insertable,
      (a.attidentity <> '' OR COALESCE(a.attgenerated, '') = '' AND a.atthasdef) AS sequence_hint,
      pg_get_serial_sequence(format('%I.%I', n.nspname, c.relname), a.attname) IS NOT NULL AS sequence
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    WHERE c.relkind = 'r'
      AND n.nspname NOT IN ('pg_catalog', 'information_schema')
      AND n.nspname NOT LIKE 'pg_toast%'
      AND c.relname <> '_prisma_migrations'
    ORDER BY n.nspname, c.relname, a.attnum
  `)

  const tables = new Map<string, TableMeta>()
  for (const row of columnsResult.rows) {
    const key = tableKey(row.schema, row.table_name)
    const table: TableMeta = tables.get(key) ?? {
      schema: row.schema,
      name: row.table_name,
      columns: [],
    }
    table.columns.push({
      schema: row.schema,
      tableName: row.table_name,
      columnName: row.column_name,
      dataType: row.data_type,
      insertable: Boolean(row.insertable),
      sequence: Boolean(row.sequence),
    })
    tables.set(key, table)
  }

  const primaryKeyResult = await client.query(`
    SELECT n.nspname AS schema, c.relname AS table_name, a.attname AS column_name
    FROM pg_index i
    JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, position) ON true
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
    JOIN pg_class c ON c.oid = i.indrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE i.indisprimary
    ORDER BY n.nspname, c.relname, k.position
  `)
  const primaryKeys = new Map<string, string[]>()
  for (const row of primaryKeyResult.rows) {
    const key = tableKey(row.schema, row.table_name)
    primaryKeys.set(key, [...(primaryKeys.get(key) ?? []), row.column_name])
  }

  const foreignKeyResult = await client.query(`
    SELECT
      child_ns.nspname AS child_schema, child.relname AS child_name,
      parent_ns.nspname AS parent_schema, parent.relname AS parent_name
    FROM pg_constraint con
    JOIN pg_class child ON child.oid = con.conrelid
    JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
    JOIN pg_class parent ON parent.oid = con.confrelid
    JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
    WHERE con.contype = 'f' AND con.conrelid <> con.confrelid
  `)
  const foreignKeys: ForeignKeyEdge[] = foreignKeyResult.rows.map((row) => ({
    parent: tableKey(row.parent_schema, row.parent_name),
    child: tableKey(row.child_schema, row.child_name),
  }))

  const selfForeignKeyResult = await client.query(`
    SELECT fk_ns.nspname AS schema, fk.relname AS table_name, fa.attname AS column_name
    FROM pg_constraint con
    JOIN pg_class fk ON fk.oid = con.conrelid
    JOIN pg_namespace fk_ns ON fk_ns.oid = fk.relnamespace
    JOIN LATERAL unnest(con.conkey) AS k(attnum) ON true
    JOIN pg_attribute fa ON fa.attrelid = con.conrelid AND fa.attnum = k.attnum
    WHERE con.contype = 'f' AND con.conrelid = con.confrelid
  `)
  const selfForeignKeys = new Map<string, string[]>()
  for (const row of selfForeignKeyResult.rows) {
    const key = tableKey(row.schema, row.table_name)
    selfForeignKeys.set(key, [...(selfForeignKeys.get(key) ?? []), row.column_name])
  }

  return { tables, primaryKeys, foreignKeys, selfForeignKeys }
}

/** Writes a JSON logical dump; no pg_dump binary is required. */
export async function writeDatabaseDump(databaseUrl: string, filePath: string): Promise<void> {
  const client = createPgClient(databaseUrl)
  await client.connect()
  try {
    const schema = await introspectSchema(client)
    const tableOrder = orderTables([...schema.tables.keys()], schema.foreignKeys)
    const tables: BackupTable[] = []

    for (const key of tableOrder) {
      const table = schema.tables.get(key) as TableMeta
      const columnNames = table.columns.map((column) => column.columnName)
      const select = columnNames.map((name) => `${quoteIdentifier(name)}::text`).join(', ')
      const orderBy = (schema.primaryKeys.get(key)?.length
        ? schema.primaryKeys.get(key) as string[]
        : columnNames).map(quoteIdentifier).join(', ')
      const result = await client.query(
        `SELECT ${select} FROM ${qualifiedTable(key)} ORDER BY ${orderBy}`,
      )
      const rows = result.rows.map((row: Record<string, string | null>) =>
        columnNames.map((name) => row[name] ?? null),
      )
      tables.push({
        schema: table.schema,
        name: table.name,
        columns: table.columns.map((column) => ({
          name: column.columnName,
          type: column.dataType,
          insertable: column.insertable,
          sequence: column.sequence,
        })),
        rows: orderRowsForSelfReferences(
          rows,
          columnNames,
          schema.primaryKeys.get(key) ?? [],
          schema.selfForeignKeys.get(key) ?? [],
        ),
      })
    }

    const dump: DatabaseDump = {
      version: 1,
      createdAt: new Date().toISOString(),
      tables,
    }
    await writeFile(filePath, JSON.stringify(dump))
  } finally {
    await client.end()
  }
}

/** Restores a logical dump in one transaction; no pg_restore binary is required. */
export async function restoreDatabaseDump(databaseUrl: string, filePath: string): Promise<void> {
  const dump = JSON.parse(await readFile(filePath, 'utf8')) as DatabaseDump
  if (dump?.version !== 1 || !Array.isArray(dump.tables)) {
    throw new Error('The selected backup is not a supported Jayam Granites logical dump')
  }

  const client = createPgClient(databaseUrl)
  await client.connect()
  try {
    const schema = await introspectSchema(client)
    await client.query('BEGIN')
    await client.query('SET CONSTRAINTS ALL DEFERRED').catch(() => undefined)

    const currentKeys = [...schema.tables.keys()]
    if (currentKeys.length) {
      await client.query(
        `TRUNCATE TABLE ${currentKeys.map(qualifiedTable).join(', ')} RESTART IDENTITY CASCADE`,
      )
    }

    const order = orderTables(currentKeys, schema.foreignKeys)
    for (const key of order) {
      const dumped = dump.tables.find((table) => tableKey(table.schema, table.name) === key)
      if (!dumped) {
        logger.warn({ table: key }, 'Backup does not contain a table present in the current schema')
        continue
      }
      const currentColumns = (schema.tables.get(key) as TableMeta).columns
      const columns = dumped.columns
        .filter((column) => currentColumns.some((current) =>
          current.columnName === column.name && current.insertable))
        .map((column) => ({
          name: column.name,
          type: currentColumns.find((current) => current.columnName === column.name)?.dataType as string,
        }))
      if (!columns.length) continue

      const indexes = columns.map((column) => dumped.columns.findIndex((item) => item.name === column.name))

      for (let offset = 0; offset < dumped.rows.length; offset += INSERT_BATCH_SIZE) {
        const batch = dumped.rows.slice(offset, offset + INSERT_BATCH_SIZE)
        const values = batch
          .map((_, rowIndex) =>
            `(${columns.map((column, columnIndex) =>
              `$${rowIndex * columns.length + columnIndex + 1}::${column.type}`).join(', ')})`,
          )
          .join(', ')
        const parameters = batch.flatMap((row) =>
          indexes.map((index) => (index >= 0 ? row[index] ?? null : null)),
        )
        await client.query(
          `INSERT INTO ${qualifiedTable(key)} (${columns.map((column) => quoteIdentifier(column.name)).join(', ')}) VALUES ${values}`,
          parameters,
        )
      }
    }

    for (const [key, table] of schema.tables) {
      for (const column of table.columns) {
        if (!column.sequence) continue
        const maxValue = await client.query<{ value: string | null }>(
          `SELECT max(${quoteIdentifier(column.columnName)})::text AS value FROM ${qualifiedTable(key)}`,
        )
        const current = await client.query<{ last_value: string; is_called: boolean }>(
          `SELECT last_value::text, is_called FROM ${quoteIdentifier(table.schema)}.${quoteIdentifier(`${table.name}_${column.columnName}_seq`)}`,
        )
        const max = BigInt(maxValue.rows[0]?.value ?? '0')
        const last = BigInt(current.rows[0]?.last_value ?? '0')
        const shouldAdvance = max > 0 && (!current.rows[0]?.is_called || max > last)
        if (shouldAdvance) {
          await client.query(
            `SELECT setval(pg_get_serial_sequence($1, $2), $3::bigint, true)`,
            [`${table.schema}.${table.name}`, column.columnName, max.toString()],
          )
        }
      }
    }

    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    await client.end()
  }
}
