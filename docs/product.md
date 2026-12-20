# Product plan

## Goal

Give the owner of an independent restaurant a reliable food cost (CMV) with **less work than the POS** already offers, while keeping cost and margin data private.

## Users now

| Role      | Has screens now | What they do                                                                                     |
| --------- | --------------- | ------------------------------------------------------------------------------------------------ |
| `owner`   | Yes             | Sees costs, recipes, stock value, theoretical vs actual food cost                                |
| `admin`   | Yes             | Sets up the company, imports data, launches invoices and counts while there is no manager screen |
| `manager` | Not yet         | Exists in the model and in the policies                                                          |
| `chef`    | Not yet         | Exists in the model and in the policies                                                          |

## Shared pieces (E0)

Companies and RLS, auth and roles, module guard, data status, change log, dark design system, synthetic seed (Restaurante X), verify + CI.

## Modules

| Stage | Id          | Name                                                              | Depends on                      |
| ----- | ----------- | ----------------------------------------------------------------- | ------------------------------- |
| E0    | `core`      | Companies, auth, roles, guard, design system, seed                | —                               |
| E1    | `items`     | Ingredients, packages, units, setup wizard                        | `core`                          |
| E1    | `import`    | Import from the private spreadsheet (private instance only)       | `items`                         |
| E2    | `suppliers` | Suppliers and per-supplier catalog                                | `items`                         |
| E2    | `purchases` | Invoice review, XML upload, manual entry, checks                  | `suppliers`                     |
| E3–E4 | `recipes`   | House preparations (E4, before stock value) and recipe cards (E3) | `items`, `purchases`            |
| E3    | `sales`     | Sales import from the POS export                                  | `core`                          |
| E3–E4 | `cmv`       | Theoretical and actual food cost                                  | `recipes`, `sales`, `inventory` |
| E4    | `inventory` | Stock counts on the phone, stock value                            | `items`, `recipes`              |

Build order: E0, E1, E2, E4, D1, E3. Actual food cost (E4) needs counts and house preparations, not dish recipes, so it comes before E3. Right after the MVP gate, D1 settles the design system and brand ([design.md](design.md)).

**MVP gate (end of E4):** close one real month of actual food cost without opening the spreadsheet.

**What the MVP shows (cost control practice):** the food cost consumed and sold, for food and beverage, and the usage of each ingredient between two counts, sorted by money. A percentage says that something is wrong; the list of ingredients says what. Issues #69 to #73 come before the stock value (R24) and the food cost (R25); #74 and #75 right after the gate.

## Tabs

The bar has at most five. A tab appears only with its first screen.

| Tab     | Now                                 | End of the MVP (E4)               | With dish recipes (E3) |
| ------- | ----------------------------------- | --------------------------------- | ---------------------- |
| Início  | What to do now                      | The same, plus the food cost      | The same               |
| Compras | Invoices, with the suppliers inside | The same                          | The same               |
| Estoque | Stock counts                        | Counts and stock value            | The same               |
| Insumos | Ingredients                         | The same, plus house preparations | The same               |
| Equipe  | Invites                             | The same                          | A link on the home     |
| Pratos  | –                                   | –                                 | Recipe cards           |

## Out of scope

- Querying SEFAZ, digital certificates, third-party invoice services.
- Photo/OCR invoice reading (future idea).
- Profit, P&L, break-even (needs fixed costs the restaurant does not have yet).
- Service charge.
- Anything commercial (billing, WhatsApp, usage analytics) until a second real user exists.
