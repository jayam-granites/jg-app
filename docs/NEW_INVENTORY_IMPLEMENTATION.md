# New Inventory (Create Inventory Batch) - Current Implementation

## Overview

The "New Inventory" flow creates an **inventory batch** for a selected product variant, optionally with slab rows in the same submit. It is implemented as a frontend form page + React Query mutation + Hono API route + service/repository transaction.

There is no separate "edit inventory batch" page. After creation, users are redirected to the inventory list; batch/slab management after creation happens on the inventory batch detail page (`/inventory/$id`).

## Entry Points

- Inventory list page has a **New Inventory** button that navigates to `/inventory/create`.
  - `apps/web/src/features/inventory/pages/inventory-list-page.tsx`
- Route mapping:
  - `apps/web/src/routes/inventory.create.tsx` -> `CreateInventoryPage`
- Batch detail route (post-create management, not create flow):
  - `apps/web/src/routes/inventory.$id.tsx` -> `InventoryBatchPage`

## Frontend (Create Page)

**File:** `apps/web/src/features/inventory/pages/create-inventory-page.tsx`

### Data dependencies

- `useProducts()` loads products.
- Product variants are flattened into combobox options:
  - `products.flatMap(p => (p.variants ?? []).map(v => ({ ...v, product: p })))`
- `ProductVariantCombobox` is used to select `productVariantId`.
- `useCreateInventoryBatch()` performs the create mutation.

### Form state

Batch fields:

- `productVariantId` (string in state, converted to number on submit)
- `batchNo` (initialized by `generateBatchNo()`)
- `buyingPrice`
- `landingPrice`
- `sellingPriceFrom` (min selling)
- `sellingPriceTo` (max selling)
- `remarks`

Slab UI state:

- `slabs: SlabEntry[]` (starts with one empty slab)
- Crack dialog state: `crackDialogOpen`, `activeSlabId`, `crackW`, `crackH`

### Slab model (local UI)

```ts
type SlabEntry = {
  id: string
  serialNo: string
  length: number      // height (in)
  width: number       // width (in)
  thickness: number
  sqft: number
  isCrack: boolean
  crackWidth: number
  crackHeight: number
  crackArea: number
}
```

Notes:
- `id` is a local-only key like `new-${Date.now()}-${Math.random()}`.
- New rows start as empty zeros/false via `emptySlab()`.

### Calculations/helpers

- `calcSqft(length, width) = (length * width) / 144` when both > 0, else `0`.
- `generateBatchNo()` creates `BAT-YYYYMMDD-XXX` (date + random 001-999).
- `totalSqft` is `useMemo` sum of `slab.sqft`.

### Slab interactions

- **Add Slab**: appends `emptySlab()`.
- **Update slab field** (`updateSlab`):
  - Updates the changed field.
  - Recalculates `sqft` when `length` or `width` changes.
  - If slab is cracked and has `crackArea`, sqft becomes `max(baseSqft - crackArea, 0)`.
  - Auto-add behavior: when editing `length` or `width` on the **last row** and both `length > 0` and `width > 0`, a new empty slab row is appended automatically.
- **Duplicate slab** (`duplicateSlab`): copies the slab values, inserts after the source row, assigns a new local id, and clears `serialNo`.
- **Remove slab**: removes the row by local id.
- **Crack dialog** (`Mark as cracks` / `Cracks`):
  - Opens dialog for selected slab.
  - User enters crack width/height (inches).
  - `applyCrack()` computes `crackArea = calcSqft(cw, ch)` (if both > 0), sets `isCrack=true`, stores crack dimensions/area, and recalculates slab sqft as `max(baseSqft - crackArea, 0)`.

### UI display (current)

- Header: "New Inventory" / "Create inventory batch with slabs".
- Batch details card: product variant, batch no, remarks, prices.
- Slabs card:
  - Title shows count: `Slabs ({slabs.length})`
  - Subtitle shows rows with details: `{count} with details` (rows where any of length/width/thickness/serialNo is present)
  - `Add Slab` button
  - Table columns: Slab No, Width (in), Height (in), Thickness (in), Area (sq.ft), Cracks, actions
  - Row actions: duplicate, remove
  - Footer total area (`totalSqft`)
- Submit actions: Cancel, Create Inventory (disabled while pending)

### Submit behavior

On submit (`handleSubmit`):

1. Prevent default form submit.
2. Manual required validation (alert):
   - requires `productVariantId`, `buyingPrice`, `landingPrice`, `sellingPriceFrom`, `sellingPriceTo`
3. Builds payload:
   - numeric conversion for variant/prices
   - trims `batchNo`/`remarks` (empty remarks -> `undefined`)
4. Filters slabs before sending:
   - keeps rows where `length > 0 || width > 0 || thickness > 0 || serialNo.trim() !== ''`
5. Maps kept slabs:
   - `serialNo`: trimmed value or fallback `${batchNo}-S${index+1}`
   - numeric dimensions/sqft sent as `undefined` when falsy (`0` becomes `undefined`)
   - crack fields sent only when `isCrack` is true
6. Calls `createBatch.mutateAsync(payload)`.
7. On success: navigates to `/inventory`.
8. On failure: `alert(err?.message || 'Failed to create inventory')`.

Important current behavior:
- No client-side schema library validation on this page; validation is mostly manual + backend schema.
- Slab dimension validation is lenient on create page (empty/zero rows are filtered out; rows are not strictly required to have width/height > 0 except by user intent).
- `slabCount/totalQty/availableQty` are not explicitly sent from this page; backend/service derives defaults.

## Frontend API Hook

**File:** `apps/web/src/features/inventory/hooks/use-inventory.ts`

`useCreateInventoryBatch()`:
- `POST /api/inventory/batches` via Hono client (`api.api.inventory.batches.$post`)
- Sends JSON body (`CreateInventoryBatchFormData` shape)
- On non-OK response:
  - tries to parse JSON error message (`errorData.error?.message`)
  - falls back to response text
  - throws `Error`
- On success invalidates query key `['inventory']`

## Backend API

**File:** `apps/api/src/modules/inventory/inventory.routes.ts`

- `POST /batches`
  - Validates JSON body with `CreateInventoryBatchSchema` (`@hono/valibot-validator`)
  - Calls `inventoryService.createBatch(data)`
  - Returns `{ data: batch }` with status `201`

Related routes (used by batch detail / other flows, not create page):
- `POST /slabs` (single)
- `POST /slabs/bulk`
- `PUT /batches/:id`, `PUT /slabs/:id`, `DELETE /slabs/:id`

## Backend Service

**File:** `apps/api/src/modules/inventory/inventory.service.ts`

`createBatch(data)` normalizes payload before repository:

- `batchNo`: `data.batchNo || \`BAT-${Date.now()}\``
- `slabCount`: `data.slabCount ?? (data.slabs?.length ?? null)`
- `totalQty`: `data.totalQty ?? data.slabs?.length ?? 0`
- `availableQty`: `data.availableQty ?? data.totalQty ?? data.slabs?.length ?? 0`
- `damagedQty`: `data.damagedQty ?? null`
- `sellingPriceFrom/To`: `null` if omitted
- `remarks`: `null` if omitted
- `isActive`: `data.isActive ?? true`
- passes `slabs` through as-is

This means create-page submissions (which omit qty/count) get counts derived from submitted slab array length.

## Backend Repository (Persistence)

**File:** `apps/api/src/modules/inventory/inventory.repository.ts`

`createBatch(data)` uses a Prisma transaction:

1. Creates `inventoryBatch` with:
   - `purchaseReceiptItemId: null` (manual/new inventory batch, not receipt-linked in this flow)
   - variant/prices/batch no/qty fields/remarks/isActive
2. If `slabs` is a non-empty array:
   - loops slabs sequentially
   - creates each `inventorySlab` row
   - serial fallback per slab: `slab.serialNo || \`${batchData.batchNo}-S${i + 1}\``
   - stores dimensions/sqft/crack fields/remarks
   - sets `isActive: true`
3. Returns the created batch with `batchInclude`

`batchInclude` returns:
- `productVariant` (id, skuCode, product, unit, attributes + values)
- `purchaseReceiptItem` (receipt info, if any)
- active `slabs` ordered by `id desc`

## Validation Schemas

**File:** `packages/validators/src/schemas/inventory.ts`

### `CreateInventoryBatchSchema`
Required:
- `productVariantId` (number)
- `buyingPrice` (number)
- `landingPrice` (number)
- `sellingPriceFrom` (number)
- `sellingPriceTo` (number)

Optional:
- `batchNo`, `slabCount`, `totalQty`, `availableQty`, `damagedQty`, `remarks`, `isActive`
- `slabs`: array of `InventorySlabCreateSchema`

### `InventorySlabCreateSchema` (used inside create-batch payload)
All optional fields:
- `serialNo`, `length`, `width`, `thickness`, `sqft`
- `isCrack`, `isBroken`
- `crackWidth`, `crackHeight`, `crackArea`
- `remarks`

### Related (not used by create page submit, but used by batch detail add-slab flows)
- `CreateInventorySlabSchema` requires `inventoryBatchId` and requires `length`/`width` > 0.
- `CreateInventorySlabsSchema` is non-empty array of `CreateInventorySlabSchema`.

## Post-Create Management (Context)

After creation, slabs can be added/edited/duplicated/deleted on the batch detail page:
- `apps/web/src/features/inventory/pages/inventory-batch-page.tsx`
- Uses `useCreateInventorySlabs()` (`POST /api/inventory/slabs/bulk`) for saving new slab rows
- Supports inline edit, duplicate, delete, crack marking

This is separate from the New Inventory create form, but it is the continuation of inventory slab management.

## Key Files

- `apps/web/src/routes/inventory.create.tsx` - create route
- `apps/web/src/features/inventory/pages/create-inventory-page.tsx` - create UI/form logic
- `apps/web/src/features/inventory/hooks/use-inventory.ts` - API mutation hooks
- `apps/web/src/features/products/components/product-variant-combobox.tsx` - variant selector (used by form)
- `apps/api/src/modules/inventory/inventory.routes.ts` - inventory API routes
- `apps/api/src/modules/inventory/inventory.service.ts` - batch/slab business logic/defaults
- `apps/api/src/modules/inventory/inventory.repository.ts` - Prisma persistence/transaction
- `packages/validators/src/schemas/inventory.ts` - validation schemas/types
- `apps/web/src/features/inventory/pages/inventory-batch-page.tsx` - post-create slab management (related)
