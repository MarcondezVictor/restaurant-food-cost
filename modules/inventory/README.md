# Stock counts

Owner: repository owner. Route: `/empresa/[companyId]/estoque`. Registry id: `inventory.counts`.

## 1. Goal

The owner and the admin count the stock on the phone, in front of the shelf. Two counts and the purchases between them give the real food cost (R25). What a closed count is worth is calculated by the database (section 5) and shown on the count.

## 2. Who uses it and what they do

| Role              | Actions                                                        |
| ----------------- | -------------------------------------------------------------- |
| `owner`, `admin`  | Read, count, correct, close, cancel, bring back, set up places |
| `manager`, `chef` | Read, with no screen yet                                       |
| Anyone outside    | Nothing                                                        |

Nobody deletes.

## 3. How it works

- **A count is the stock at the end of a day** (`count_date`). Invoices up to that day came before it, and from the next day on, after it. One count per day and one open count per company, among the ones not cancelled.
- **Places are the company's own**, in the order people walk. A company may have none, and then there is one list. An item may be in several places.
- **Counting in a place puts the item in it.** The order inside a place is the order the items were first counted there. Correcting a line that already exists puts nothing in a place.
- **Several people count at once**, each one in a place. Answers go place by place, with `save_count_lines`.

## 4. Data

Columns and limits: `supabase/migrations/20261223000000_r23_stock_counts.sql`.

- `stock_places`, and `stock_place_items`: what is kept where.
- `stock_counts`: the day, and whether it is closed or cancelled.
- `stock_count_lines`: one item in one place of one count.
- `stock_count_amounts`: what was typed for a line. One row for each kind of closed package, and one for what is open or loose.

Rules that later code must know:

- **Not counted is not zero.** A line with no amount was not counted. "Acabou" is 0 loose, and it is `real` even when nobody knows the size of the package.
- **Only one of the fields typed:** the others count as none and stay empty in the table. A field typed and then emptied keeps its row, with no quantity.
- **Read the totals from the views**, never from the amounts. `stock_count_line_totals` is one item in one place, and `stock_count_item_totals` is the item in all of them. One size unknown, or one place not counted, leaves no total and `missing`: never a smaller number that looks right.
- **`base_quantity` is written only by a trigger**, with the packages of that moment (ADR 0012, rule 7). `amountInBase()` in `rules.ts` is the same rule, for the screen. A package corrected later changes nothing; `outdatedPackages()` finds it, and writing the quantity again calculates it again, on purpose. A size that was missing is filled once, when someone answers it.
- **Closing writes down what was not counted**, with empty lines, for every active item in each active place where it is kept, or with no place. Partial is a fact of that day: `not_counted` in `stock_count_summaries`, above zero. An item registered later does not change an old count.
- **A closed count** takes corrections, also in the empty lines, and answers that were still on a phone. It does not open again and does not lose lines.
- **An item that leaves a place** leaves the open count there too, and the undo brings back both. Closed counts stay as they were.
- **A counted item keeps its recipe unit** (`items_base_unit_locked_by_counts`).
- **A count left open** since before yesterday mixes two days. `isLeftOpen()` finds it, and the screen asks before going on.

## 5. Value

ADR 0012, rules 5, 6 and 9. Migration: `supabase/migrations/20261227000000_r24_stock_value.sql`. Cases: section 10 of [`docs/unit-cases.md`](../../docs/unit-cases.md).

| Function                   | One row for                                                        |
| -------------------------- | ------------------------------------------------------------------ |
| `stock_count_costs`        | Each item of the count and what goes in its recipes: the unit cost |
| `stock_count_values`       | Each item of the count: quantity × unit cost, to the cent          |
| `stock_count_value_totals` | Each group, and the total (`is_total`)                             |

- **Only of a closed count.** An open or cancelled one gives no rows.
- **Calculated when it is read.** Until #70, a corrected invoice or recipe changes the value of old counts.
- **Why, and who has the answer.** `reason` is there when a value is `simulated` or `missing`, and `reason_item_id` is the item to open: for a sauce, it may be the milk two recipes below. With several reasons, it is the first one of `stock_value_reason` among the weakest; the next one shows up when it is answered.
- **Read the total from `stock_count_value_totals`,** never by adding up a list: the API cuts it at 1,000 rows.
- **`value` is empty when something in it has no value.** `known_value` is the sum of the rest, and is shown only in a sentence that says what is out of it.
- **An item with no group** that is worth something, or has no value, makes food and beverage at most `simulated`. The total of the stock has every group in it, so it does not change.
- **Nothing waits for it.** With years of invoices it takes seconds. `askStockValue()` asks for the total and for the list at the same time, and the page sends the count without waiting for either.
- **Each reason leads to its answer** (`pathOf()` and `whyPhrase()` in `value.ts`). A guessed size is never offered as a question: the count keeps the size it was saved with, so what ends that estimate is correcting the count line.
- **The rule is only here.** `modules/items/rules.ts` calculates recipes at the last purchase, and no average.

## 6. Saving

`save_count_lines` runs with the rights of the person (`security invoker`). It takes the answers of one place, each with the base unit it was typed in (`unit`) and the answer that was on the screen before (`seen`).

- **Two different answers for one line:** the second one is not saved and comes back as `changed`, with what is stored. The others are saved. The conflict is about the item in that place, not about each amount.
- **The recipe unit changed while the answer was on the phone:** it comes back as `unit`. 2,000 g never become 2,000 ml.
- **The same answer twice** changes nothing, so a lost reply can be sent again.
- **Counted with no place and then put in one:** the line moves, so the item does not add up twice. Sent with no place when the item already has one, or was already counted in one (archived since, or no longer its place), it comes back as `placed`, with those places and their answers.

**Locks.** It takes the lock per item of R7 for every item, in order and before any row, and then a share of the count. Closing holds the count: an answer is either in before the empty lines are written, or it finds them.

## 7. Screens

| Address              | What it is                                                             |
| -------------------- | ---------------------------------------------------------------------- |
| `estoque`            | The open count, the closed ones, and "Contar estoque"                  |
| `estoque/contar`     | Which day the stock is from. With a count open, it goes straight to it |
| `estoque/[countId]`  | The whole count, open or closed. Each question is a step (`?passo=`)   |
| `estoque/canceladas` | Cancelled counts, to bring one back                                    |

- **The whole count is one page** (`CountScreen`), with every place already loaded: walking between places and counting need no internet. Opening the page, creating a place and closing do.
- **The draft** (`storage.ts`) is on the phone, one per person, company and count, written at every answer. It is sent when a place is done, on the way back to the places and before closing. An answer leaves the phone only when the server says that it was saved.
- **What a place shows** comes from `groupsOf()` in `counting.ts`: what is saved, with the draft over it. It is the same list that closing writes down.
- **What it is worth** (`StockTotalCard`, and `?passo=valor` for each item) is only on a closed count. What has no value or is an estimate comes first, and an answer given in the count goes back to that list.
- **The last count is only shown**, never filled in: one tap on "the same" would give counts that nobody counted.
- **Conflicts** are asked one at a time, and never over the answer being typed.

## 8. In and out of this stage

In: places, counts by hand, closing, correcting, cancelling, the value of a closed count (R24).
Out: unit costs stored at closing, and adjustments in place of corrections (#70), food cost (R25), old counts (R26), halves of a package by eye.
