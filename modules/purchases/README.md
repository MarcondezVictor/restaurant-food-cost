# Purchase invoices

Owner: repository owner. Routes: `/empresa/[companyId]/compras` (list; `?mostrar=conferir`, `?pagina=2`), `…/canceladas`, `…/nota/[purchaseId]` (a saved invoice), `…/lancar` (whose invoice it is) and `…/lancar/[supplierId]/[nota]` (the editor; `nota` is `nova`, or the id of the invoice being corrected), with `…/colocar` and `…/insumo-novo` inside. Registry id: `purchases.list`, tab "Compras".

## 1. Goal

The owner and the admin type an invoice once, the app says what does not add up, and every item gets its last price.

## 2. Who uses it and what they do

| Role              | Actions                                   |
| ----------------- | ----------------------------------------- |
| `owner`, `admin`  | Read, save, correct, cancel, bring back   |
| `manager`, `chef` | Read, prices included, with no screen yet |
| Anyone outside    | Nothing                                   |

Nobody deletes. Permission per person (#18) narrows who reads prices.

### Main path

The supplier, the paper (date, total, number), the products that came, the check. `tests/e2e/purchases.spec.ts` counts a 5-line invoice from the home:

| 5 lines, everything matches                     | Taps | "Next" key | Typed fields |
| ----------------------------------------------- | ---- | ---------- | ------------ |
| Everything typed                                | 15   | 5          | 11           |
| "Como da última vez" for the quantity of a line | 20   | 0          | 6            |

- **The draft is on the phone** (`draft.ts`, `storage.ts`): one per person, company and supplier, and another for each invoice being corrected. It is kept at every answer. Its id becomes the id of the invoice, so a lost answer and a second tap make one invoice.
- **"Está certo" is about the numbers that were on the screen.** Another value, discount, quantity or date asks again (`putLine`, `putPaper`). The database keeps the answer as it was sent, so this lives in the draft.
- **The server asks again.** `savePurchase` runs the checks with what is stored. If the phone said "all right" and the server has a question, nothing is saved and the question goes to the screen.
- **A 23505 is not always a repeated invoice**: `isNumberTaken` looks at the constraint.
- **The last price on the ingredient** comes from `getLastPrice`. It says when the invoice charged freight, taxes or had a discount outside of the lines, because that is not in the price. `items` does not import this module: the page of the ingredient puts the two together.
- **A line saved with a package that was corrected later** shows both quantities, and changes only when someone asks for it. There is no undo: the old package is not there to calculate with.

## 3. Data

Columns and limits: `supabase/migrations/20261222000000_r13_purchases.sql`.

- `purchases`: one invoice of one supplier. Date, optional number, total, and three values of the whole invoice: `freight`, `charges` (ST, IPI, insurance and other expenses) and `discount`. No person, tax number or payment data.
- `purchase_lines`: a product of that supplier **or** a description (what is not an item), with the value and the discount of the line.

Rules that later code must know:

- **The price is `net_total`**, value minus the discount of the line. Freight, charges and the discount of the whole invoice count in the sum and not in the price. They are stored apart, so spreading them later needs no retyping.
- **`base_quantity` is written only by a trigger**, with the packages of that moment (ADR 0012, rule 7). `baseQuantity()` in `rules.ts` is the same rule, for the screen. A package corrected later changes no line. Writing the quantity again calculates it again, on purpose.
- **A missing base quantity is filled once**, when someone answers the size of the package or of one unit. Correcting that answer later does not touch the line again.
- **`checked` is proved by the database**: the sum matches to the cent and no line is in doubt. The taps on "Está certo" are the word of the person.
- **A line `in_doubt` does not count as a price**, nor in the history that the checks use: a line the sum points to, or one with a price or quantity question with no answer. The previous price stays. Stock and food cost have to decide what they do with it (R24, R25).
- **The other lines of an invoice "para conferir" count**, as `informed`. In a checked one they are `real`.
- **An invoice is saved with at least one line.** Cancelling is what takes everything out.
- **The number is unique per supplier** among invoices that are not cancelled.
- **The supplier of an invoice and the product of a line never change.** The wrong supplier: cancel it and enter it again.

## 4. Checks

`reviewInvoice()` in `checks.ts` is pure and knows nothing about where the invoice came from, so the XML (R44) uses it too. It returns what it found, without sentences. The phone runs it to show; the server runs it again to decide `state` and `in_doubt`. Limits and examples: section 7 of [`docs/unit-cases.md`](../../docs/unit-cases.md).

| Check       | Asks when                                                                                                                                                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sum         | Any difference. Points to a line that is extra, has the decimal point or two digits wrong, or a price that moved to the side of the difference: up when money is left over, down when it is missing. With no line to point to and money missing, it asks about a forgotten product or the freight |
| Price       | More than 15% from the last purchase of the product, or of the item from anyone when the product has none                                                                                                                                                                                         |
| Quantity    | More than 3 times or less than a third of the median of the last 8 invoices, from 4 invoices on                                                                                                                                                                                                   |
| Same number | The supplier already has it. It cannot be saved                                                                                                                                                                                                                                                   |
| Maybe same  | Same supplier, date and total, and one of the two has no number                                                                                                                                                                                                                                   |

"Today" is the day in `America/Sao_Paulo`, one for every company for now.

## 5. Functions in the database

All run with the rights of the person (`security invoker`).

- `save_purchase`: the invoice and its lines, all or nothing. The ids come from the draft, so sending twice makes one invoice. A correction sends the version that was on the screen. The comment of the function lists what it returns.
- `last_purchases`: the purchases of the last day an item was paid for, ready for `toPurchase()` and `lastPrice()`.
- `product_history`: per product of a supplier, the last quantities and the last paid day, for the checks.

The last two exist because the API cuts a list at 1,000 rows without saying so: they return only what is used.

**Locks.** Calculating or filling a base quantity takes the lock per item of R7 before it looks, and `save_purchase` takes all of them first, in the order of the items. The check of the sum locks the invoice before it adds up.

## 6. In and out of this stage

In: invoices typed by hand, checks, correction, cancelling, last price.
Out: XML (R44), photo, price history and alerts (R18), orders, payment, freight in the cost.
