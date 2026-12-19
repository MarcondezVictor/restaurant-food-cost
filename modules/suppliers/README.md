# Suppliers and what each one sells

Owner: repository owner. Routes: `/empresa/[companyId]/compras/fornecedores` (list), `…/novo`, `…/arquivados`, `…/[supplierId]` (one supplier), and inside it `…/colocar` (add a product), `…/insumo-novo` (the item wizard), `…/saiu` (what left the list) and `…/[productId]` (one product). Registry id: `suppliers.list`. It has no tab of its own: "Compras" opens the invoices (`modules/purchases`), and "Fornecedores" is the first row there. An invoice opens `AddProduct` and `NewProduct` under its own address, so a product that is not in the list yet goes in and comes back with its line open.

## 1. Goal

The owner and the admin say once who sells what, and how it arrives. The invoice (R13) then starts from the products of the supplier instead of a blank page.

## 2. Who uses it and what they do

| Role              | Actions                                |
| ----------------- | -------------------------------------- |
| `owner`, `admin`  | Read, create, rename, archive, restore |
| `manager`, `chef` | Read, with no screen yet               |
| Anyone outside    | Nothing                                |

## 3. Main path

"Colocar produto", the ingredient, how it arrives: 3 taps and nothing typed (`tests/e2e/suppliers.spec.ts` counts them). The name on the invoice comes later and is optional.

- **A new ingredient on the way** uses the wizard of `modules/items`, under the address of the supplier. "Está certo" saves it and puts it in the list, in the outer package that was just described (`saveNewProduct`). "Como ele chega?" is asked only when nobody but the person knows: loose and used by the unit, it may be sold by the unit or by the kilo. It is also where a product that failed lands, with the reason. "Desfazer" takes it out of the list and keeps the ingredient.
- **A new package on the way** uses the same questions as the item screen, and "Desfazer" takes out both. The wizard keeps one draft per supplier on the phone, apart from the one of the "Insumos" tab.
- **One `ToastProvider`** in `compras/layout.tsx`: adding or taking out ends on another screen, and "Desfazer" goes along.

## 4. Data

Columns and limits: `supabase/migrations/20261221000000_r12_suppliers.sql`.

- `suppliers`: a company name, and nothing about people, phones, tax numbers or banks. Eight digits or more are refused by the action.
- `supplier_items`: one item, from one supplier, in one package **or** loose. No price: the last one comes from the purchases.

Rules that later code must know:

- **`loose_unit` says how a loose product is sold** (`g`, `ml`, `un`). It is the recipe unit, except for an item in `un`, which can also be bought by weight or volume (bananas used by the unit and bought by the kilo). Without the size of one unit such a product has no cost: it shows "Falta o peso de 1 unidade".
- **One row per supplier, item and package or loose unit**, archived included. Adding again what was taken out brings the same row back, with its invoice name, so its purchases keep one history.
- **An item that is or was in the catalog keeps its recipe unit**, as with packages. The trigger takes the same lock per item as R7. `addProduct` also reads the unit again after writing, and takes the product out if it changed while the person was answering.
- **Archiving an item, a package or a supplier changes nothing here.** The product stays, with a mark read from the item, and is not offered for new use. The screen of the item says so before a package is taken out (`soldInNotes`).
- **The lines of an invoice point here** (`modules/purchases`), by company, supplier and product. The item, the package and `loose_unit` of a product never change, so a saved line keeps its meaning.
- **The database accepts a house-made item;** the action refuses it.

`items` does not import this module. The page of an item puts the two together ("Quem vende").

## 5. In and out of this stage

In: suppliers, what each one sells, invoice name, archive and restore.
Out: prices, invoices and checks (R13, R14), supplier product codes (R44), orders, payment terms.
