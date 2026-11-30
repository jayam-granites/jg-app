# Product Listing — Notes

## Where it lives

| Layer | File |
| --- | --- |
| Routes | `apps/web/src/routes/products.tsx`, `products.index.tsx`, `products.$id.tsx`, `products.$id.edit.tsx`, `products.create.tsx` |
| List page | `apps/web/src/features/products/pages/products-page.tsx` (`ProductsPage`, lines 105–302) |
| Data hook | `apps/web/src/features/products/hooks/use-products.ts` (`useProducts`, lines 4–16) |
| API client | `apps/web/src/lib/api.ts` (typed Hono client, credentials included) |
| API route | `apps/api/src/modules/products/products.routes.ts` (`GET /products`, lines 7–10) |
| Service / repository | `apps/api/src/modules/products/products.service.ts`, `apps/api/src/modules/products/products.repository.ts` (`findAll`, lines 31–37) |
| Shared types | `packages/shared/src/types/product.ts` |
| Validation | `packages/validators/src/schemas/product.ts` (Valibot; create/update only) |
| DB model | `apps/api/prisma/schema.prisma` (`Product`, `ProductVariant`, `Category`, `Unit`) |

## How a product becomes a row

1. `useProducts()` calls `GET /api/products` with **no query parameters** and caches it under `['products']`.
2. `productRepository.findAll()` runs a single Prisma `product.findMany` with `productSelect`, ordered by `createdAt: desc`. It includes:
   - category (`id`, `name`)
   - all variants with primary/secondary unit and variant attributes (attribute code/name + value)
   - It has **no `where`, search, category/type filter, `take` or `skip`**.
3. Response is `{ data: Product[] }` with no pagination metadata.
4. `ProductsPage` maps each product into a `ProductRow`: `name`, `category` (category name), `isActive`, `variantCount`, and `variants[]` (`skuCode`, `unit.code`, `secondaryUnit.code`, formatted attributes, `isActive`).
5. The mapped rows are sorted **client-side** by category name (`localeCompare`) before being handed to `DataTable`.
6. `mrp` / `sellingPrice` exist in the schema but are **not selected** in `productSelect`, so prices are not available in the list.

## What is displayed

- **Visible columns**
  - `Product` — name button navigating to `/products/:id`.
  - `Status` — coloured dot + `Active` / `Inactive` text.
- **Hidden helper columns** (`defaultColumnVisibility: { search: false, categoryFilter: false }`)
  - `search` — concatenated name + category + all variant SKUs + all variant attributes; used only by global search.
  - `categoryFilter` — category name; used only by the faceted filter.
- **Expanded row** (`VariantSubTable`): SKU, Unit (`unit / secondaryUnit`), Attributes, Status. A row can expand only if it has variants; clicking an expandable row toggles it (`expandOnRowClick`).

## Search, filters, sorting, grouping, pagination — all client-side

- Toolbar: `Search by name, category or SKU…` → TanStack global filter over the hidden `search` column.
- Faceted filters: **Category** (options derived from loaded rows) and **Status** (`true`/`false` options).
- Sorting: standard TanStack header sorting. The `search` and `categoryFilter` helper columns are explicitly `enableSorting: false`.
- Grouping: `groupByKey={(row) => row.category}` renders category group headers.
- Pagination: `defaultPageSize={10}`, options 10 / 20 / 50. (Pagination controls rely on the current working-tree change in `data-table.tsx` that adds real `PaginationState` + `onPaginationChange`.)

## Create / edit / delete

- **Add Product** → `/products/create`. Shown unconditionally (not permission-gated in the page).
- **Bulk Upload** → `ProductImportDialog`; gated by `canWrite = catalog:write && cost_control:write`.
- **Product name** → detail page `/products/:id`; edit route is `/products/:id/edit`.
- `rowActions` (Edit, Delete with `confirm()`) are defined at `products-page.tsx:143–163`, but **no column with `id: 'actions'` exists** in the column list. `data-table.tsx:290–292` only renders row actions inside an `actions` cell, so the Edit/Delete row menu is currently unreachable from the list.
- Create / update / delete mutations invalidate `['products']`, so the list refetches after a write.

## API & permissions

- `GET /products` requires `catalog:read`; write methods require `cost_control:write` (`apps/api/src/routes/index.ts:37–42`, `:81`). Global session auth is applied in `apps/api/src/app.ts` / `middleware/auth.ts`.
- Route handlers are thin wrappers around the service; `getById` throws `NotFoundError` when missing.
- Delete is a **hard delete** (`prisma.product.delete`), not a soft delete.

## Data model notes

- `Product`: `id`, `categoryId`, `name`, optional `description` / `hsnCode` / `lotNumber` / `widthReduction`, `isActive`, timestamps. No unique constraint on name, no `deletedAt`.
- `ProductVariant`: `productId`, `unitId`, optional `secondaryUnitId`, `skuCode @unique`, `mrp`, `sellingPrice`, optional gst, `isActive`.
- `Category`: optional `parentId`, `name`, `type`, `isActive`; `@@unique([parentId, name])`.
- `Unit`: `code @unique`, `isActive`.
- Variant attributes join through `ProductVariantAttribute` (`@@unique([productVariantId, attributeId])`).

## Known gaps / things to watch

- Everything beyond fetching is done in the browser; a large catalogue is loaded in one request and then filtered/paginated locally.
- Row-level Edit/Delete actions are configured but never rendered (missing `actions` column).
- Add Product button is not permission-gated while Bulk Upload is.
- No dedicated tests for the list route, `findAll`, or `useProducts` (existing product tests cover SKU allocation and import parsing only).
- Sample data for local testing comes from `apps/api/prisma/seed-products.ts` and `prodcuct list.csv` (both untracked).
