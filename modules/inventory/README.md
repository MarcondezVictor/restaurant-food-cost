# Stock counts

Owner: repository owner. Route: `/empresa/[companyId]/estoque`. Registry id: `inventory.counts`.

## 1. Goal

The owner and the admin count the stock on the phone, in front of the shelf. Two counts and the purchases between them give the real food cost (R25). What a closed count is worth is calculated by the database when it closes, stored with it (section 5) and shown on it.

## 2. Who uses it and what they do

| Role              | Actions                                                                                                        |
| ----------------- | -------------------------------------------------------------------------------------------------------------- |
| `owner`, `admin`  | Read, count, correct, close, cancel, bring back, set up places, update the costs of a closed count and undo it |
| `manager`, `chef` | Read, with no screen yet                                                                                       |
| Anyone outside    | Nothing                                                                                                        |

Nobody deletes.

## 3. How it works

- **A count is the stock at the end of a day** (`count_date`). Invoices whose goods arrived up to that day came before it, and from the next day on, after it (`stock_date`, #113). One count per day and one open count per company, among the ones not cancelled.
- **Places are the company's own**, in the order people walk. A company may have none, and then there is one list. An item may be in several places.
- **Counting in a place puts the item in it.** The order inside a place is the order the items were first counted there. Correcting a line that already exists puts nothing in a place.
- **Several people count at once**, each one in a place. Answers go place by place, with `save_count_lines`.

## 4. Data

Columns and limits: `supabase/migrations/20261223000000_r23_stock_counts.sql`, `20261228000000_stored_costs.sql` for `stock_valuations`, and `20261229000000_count_adjustments.sql` for adjustments.

- `stock_places`, and `stock_place_items`: what is kept where.
- `stock_counts`: the day, and whether it is closed or cancelled.
- `stock_count_lines`: one item in one place of one count. An adjustment is a line too, over the one it corrects (`replaces_id`), with `reason`, `note` (only for `other`, up to 120 letters), `created_by` and `created_at`.
- `stock_count_amounts`: what was typed for a line. One row for each kind of closed package, and one for what is open or loose.
- `stock_valuations`: the unit costs of a closed count, one row for each moment they were stored (`kind`), with the day, the author, and when it was undone.

Rules that later code must know:

- **Not counted is not zero.** A line with no amount was not counted. "None left" is 0 loose, and it is `real` even when nobody knows the size of the package.
- **Only one of the fields typed:** the others count as none and stay empty in the table. A field typed and then emptied keeps its row, with no quantity.
- **Read the totals from the views**, never from the amounts. `stock_count_line_totals` is one item in one place, and `stock_count_item_totals` is the item in all of them. One size unknown, or one place not counted, leaves no total and `missing`: never a smaller number that looks right.
- **`base_quantity` is written only by a trigger**, with the packages of that moment (ADR 0012, rule 7). `amountInBase()` in `rules.ts` is the same rule, for the screen. A package corrected later changes nothing; `outdatedPackages()` finds it, and writing the quantity again calculates it again, on purpose. A size that was missing is filled once, when someone answers it.
- **Closing writes down what was not counted**, with empty lines, for every active item in each active place where it is kept, or with no place. Partial is a fact of that day: `not_counted` in `stock_count_summaries`, above zero. An item registered later does not change an old count.
- **A closed count** takes corrections, also in the empty lines, and answers that were still on a phone. It does not open again and does not lose lines.
- **A closed count is corrected with adjustments** (ADR 0012, rule 10). Each item and place has one chain: one first line (`stock_count_lines_first_key`) and one active line over each line (`stock_count_lines_next_key`). Read the end of the chain with `stock_count_line_at()`, and the totals with the views, which already do. `reason`: `counted_wrong`, `typed_wrong` and `other` are what a person says; `late` (nothing was counted) and `package` (the sizes of today) are written by `save_count_lines`.
- **What a closed count may not become** (`stock_count_lines_guard`, `stock_count_amounts_closed`): a sealed count (closed, and with its costs stored) takes no new first line and no change to a line; an adjustment goes only over the end of its chain, `late` only over a line with nothing counted, and only the newest one is undone. Its amounts are written in the transaction that made it, and never changed after; a missing package size answered later is the only exception.
- **An item that leaves a place** leaves the open count there too, and the undo brings back both. Closed counts stay as they were.
- **A counted item keeps its recipe unit** (`items_base_unit_locked_by_counts`).
- **A count that a later one started from stays** (`stock_counts_used`): no cancelling, bringing back or changing its day, and none goes to before one that is closed. The last one can always be cancelled, so a sequence is undone from the newest to the oldest.
- **A count left open** since before yesterday mixes two days. `isLeftOpen()` finds it, and the screen asks before going on.

## 5. Value

ADR 0012, rules 5, 6, 9 and 10. Migrations: `supabase/migrations/20261227000000_r24_stock_value.sql` and `20261228000000_stored_costs.sql`. Cases: sections 10 and 11 of [`docs/unit-cases.md`](../../docs/unit-cases.md).

| Function                    | One row for                                                    |
| --------------------------- | -------------------------------------------------------------- |
| `stock_count_calculation`   | One `jsonb`: what would be stored today, with the recipes      |
| `stock_count_cost_changes`  | What is different today from what is stored, and the new total |
| `stock_count_values`        | Each item of the count: quantity × unit cost, to the cent      |
| `stock_count_value_totals`  | Each group, and the total (`is_total`)                         |
| `stock_count_closing_value` | The total of the lines it closed with, at the costs of closing |

- **Only of a closed count.** An open or cancelled one gives no rows.
- **Stored when it closes, and no number changes by itself.** The browser asks for an update by inserting a row with the count alone: a trigger writes the costs, and inserting with nothing to change gives no row. Nobody has a grant to write a cost.
- **`stock_count_kept` is what counts now:** for each item, the newest entry that was not undone. Only the newest valuation can be undone, and never the closing.
- **Closing starts from the stored costs** of the counts before, when they are certain, so it reads only the invoices since then. With two years of data (200 ingredients, 103 counts, 30,000 invoice lines) it takes 0.2 s, and 0.8 s when every cost is an estimate since the first count.
- **An update keeps the stored recipe** of each preparation, at the new costs. With `item_id`, it takes today's recipe for that one alone.
- **A quantity that changes after closing** stores the cost of that item again at the end of the transaction. Back to the former quantity, the former costs come back too.
- **"When it closed: R$ …"** is `stock_count_closing_value`: the first lines, at the costs stored by the closing. It is shown under the value only when it is different, after a correction or an update (`closingPhrase()` in `value.ts`).
- **One lock per company** (`stock_counts_lock`) is taken first by closing, updating, undoing, cancelling, bringing back and changing the day: they touch different rows, and each one reads what the others store.
- **The count before:** `getPendingBefore()` says if the one this count starts from has an update to make. It is shown on the count, and asked before closing.
- **Why, and who has the answer.** `reason` is there when a value is `simulated` or `missing`, and `reason_item_id` is the item to open: for a sauce, it may be the milk two recipes below. With several reasons, it is the first one of `stock_value_reason` among the weakest; the next one shows up when it is answered.
- **Read the total from `stock_count_value_totals`,** never by adding up a list: the API cuts it at 1,000 rows.
- **`value` is empty when something in it has no value.** `known_value` is the sum of the rest, and is shown only in a sentence that says what is out of it.
- **An item with no group** that is worth something, or has no value, makes food and beverage at most `simulated`. The total of the stock has every group in it, so it does not change.
- **The count does not wait for it.** `askStockValue()` asks for the total, the list and what changed at the same time, and the page sends the count without waiting for any.
- **Each reason leads to its answer** (`pathOf()` and `whyPhrase()` in `value.ts`). A guessed size is never offered as a question: the count keeps the size it was saved with, so what ends that estimate is correcting the count line.
- **The rule is only here.** `modules/items/rules.ts` calculates recipes at the last purchase, and no average.

### What left the stock (#73)

Migration: `supabase/migrations/20261230000000_stock_usage.sql`. Cases: section 12 of [`docs/unit-cases.md`](../../docs/unit-cases.md).

| Function             | One row for                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------ |
| `stock_count_period` | Each item of the period that ends in a closed count: opening, bought, closing, used, value |
| `stock_count_usage`  | The same, with the period before it next to it                                             |

- **The period** goes from the closed count before this one, by day, to this one. The first count, an open one and a cancelled one have none. Invoices follow section 3: one on the day of a count came before it. The day of an invoice is the day the goods arrived (`stock_date`, #113), not its date.
- **used = opening + bought − closing**, in the base unit, with the counts as they are now (adjustments included) and the invoices of today. An invoice entered after closing counts at once.
- **The money is used × the cost stored by the closing count** (AGENTS.md, section 7). It changes only when that count is updated, so the screen shows the same notice as the count.
- **No number** when either side was not counted, an item had no line in one of the counts, or a size is not known: `used_quantity` is empty and `reason` says why (`not_counted`, `count_size`, `purchase_size`). `bought_quantity` is empty too when one of the purchases has a size that is not known, and 0 when nothing was bought.
- **A line in doubt counts**, and the result is `simulated` (`in_doubt`): the goods came in, and the number may be wrong.
- **A bought item with less used than nothing** (`more_than_bought`, `simulated`): an invoice is missing, or a count is wrong. **A preparation** is not bought and what was made is not written down, so its number is only how much its stock changed. Less than nothing is normal there, and its ingredients are already in their own lines.
- **Read every row in pages** or by item: the API cuts a list at 1,000 rows.

## 6. Saving

`save_count_lines` runs with the rights of the person (`security invoker`). It takes the answers of one place, each with the base unit it was typed in (`unit`) and the answer that was on the screen before (`seen`).

- **Two different answers for one line:** the second one is not saved and comes back as `changed`, with what is stored. The others are saved. The conflict is about the item in that place, not about each amount.
- **The recipe unit changed while the answer was on the phone:** it comes back as `unit`. 2,000 g never become 2,000 ml.
- **The same answer twice** changes nothing, so a lost reply can be sent again.
- **Counted with no place and then put in one:** while the count is open, the line moves, so the item does not add up twice. In a closed count, the adjustment goes over the line with no place, and nothing is moved. Sent with no place when the item already has one, or was already counted in one (archived since, or no longer its place), it comes back as `placed`, with those places and their answers.

- **In a closed count,** a new answer is an adjustment. Over nothing counted it is `late`, with no reason asked. Over an answer it needs a reason (`counted_wrong`, `typed_wrong`, or `other` with a note); without one it comes back as `reason`, with what is stored. `package` writes the same answer again with the sizes of today, only when one of them changed. Nobody is put in a place by a closed count.

**Locks.** It takes the lock per item of R7 for every item, in order and before any row, and then a share of the count. Closing holds the count: an answer is either in before the empty lines are written, or it finds them.

## 7. Screens

| Address              | What it is                                                             |
| -------------------- | ---------------------------------------------------------------------- |
| `estoque`            | The open count, the closed ones, and "Count stock"                     |
| `estoque/contar`     | Which day the stock is from. With a count open, it goes straight to it |
| `estoque/[countId]`  | The whole count, open or closed. Each question is a step (`?passo=`)   |
| `estoque/canceladas` | Cancelled counts, to bring one back                                    |

- **The whole count is one page** (`CountScreen`), with every place already loaded: walking between places and counting need no internet. Opening the page, creating a place and closing do.
- **The draft** (`storage.ts`) is on the phone, one per person, company and count, written at every answer. It is sent when a place is done, on the way back to the places and before closing. An answer leaves the phone only when the server says that it was saved.
- **What a place shows** comes from `groupsOf()` in `counting.ts`: what is saved, with the draft over it. It is the same list that closing writes down.
- **What it is worth** (`StockTotalCard`, and `?passo=valor` for each item) is only on a closed count. What has no value or is an estimate comes first, and an answer given in the count goes back to that list.
- **What changed after it closed** (`CostNotices`) comes above the value: first the count before, and then this one, with "Update the value". `?passo=receita-…` is a preparation whose recipe is another one now. `?passo=antes` comes before closing, when the count before has an update to make.
- **What was used from stock** (`UsageList`, `?passo=saiu`, and `UsageItem` for one item) is on a closed count that has another before it. `usage.ts` has the sentences, the order and the file. "Check" comes first: the bought items with more than there could be. Then the 20 that cost the most, and the search finds the others. Between periods of different lengths, it compares per day. Each number of the sum opens the place where it is corrected, and a correction made in this count comes back to it. The file for Excel has every item and is made on the phone, with no request: comma-separated, with a dot for decimals.
- **The food cost** (`modules/cmv`) is linked from the same place. What it finds missing in a count opens here with `&de=custo-<countId>`, and goes back there when it is saved. Answering none, for an item with no line in a closed count, is `answerNone()`. An item that the count before had and that was archived since can still be counted in this one.
- **The last count is only shown**, never filled in: one tap on "the same" would give counts that nobody counted.
- **Conflicts** are asked one at a time, and never over the answer being typed.
- **Correcting a closed count** asks "Why did it change?" over an answer (`Reason`, `?passo=motivo`), never over nothing counted. "Another reason" asks for a few words, with no names. It is saved at once, with "Undo" in the message. The line then says what it was at closing, when and by whom it changed, and why (`correctionPhrase()` in `text.ts`). An older correction is undone on the screen of that item, newest first. A package size of today in a closed count is one tap, also with undo.

## 8. In and out of this stage

In: places, counts by hand, closing, correcting, cancelling, the value of a closed count (R24), its unit costs stored at closing and adjustments with a reason (#70), and what left the stock between two counts (#73).
Out: food cost (R25), old counts (R26), halves of a package by eye.
