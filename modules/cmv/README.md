# Food cost

Owner: repository owner. Route: `/empresa/[companyId]/custo`. Registry id: `cmv.period`. No tab of its own: it opens from Estoque and from a closed count.

## 1. Goal

The owner sees what the food that became sales cost, between two closed counts, for food, for beverage and in total. What the staff ate, what was given away and what crossed between the kitchen and the bar is taken out, so nobody looks for waste that does not exist.

With the sales of the period typed, the same cost as a percentage of them: the food cost (#113). Closing the period, so the number stops moving, is the next part of #113.

## 2. Who uses it and what they do

| Role              | Actions                                                                                                     |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| `owner`, `admin`  | Read, enter what was not sold, take it out and bring it back, say that is all, type the sales and undo them |
| `manager`, `chef` | Read, with no screen yet                                                                                    |
| Anyone outside    | Nothing                                                                                                     |

Nobody deletes.

## 3. How it works

- **Consumed = opening stock + purchases − closing stock**, in money. The two stocks are worth what the counts show (`modules/inventory/README.md`, section 5).
- **Sold = consumed − staff meals − courtesies ± transfers** between the kitchen and the bar. A transfer changes food and beverage, and never the total.
- **The period** goes from the closed count before this one, by day, to this one. The first count, an open one and a cancelled one have none. An invoice that arrived, or an entry, on the day of a count came before it. An invoice is on the day the goods arrived (`stock_date`, #113), not on its date.
- **Nothing entered is not zero.** Until a person says that everything was entered, the sold is at most `simulated`.
- **Percentage = sold ÷ sales** (#113), for food, for beverage and for the total. The sales are typed by hand, so it is at best `informed`, and it takes the weaker status of the sold. No sales, a group with no sales of its own, sales of zero or a sold with no value: no percentage, never 0% and never Infinity.

## 4. Data

Migration: `supabase/migrations/20261231000000_food_cost.sql`. Cases: section 13 of [`docs/unit-cases.md`](../../docs/unit-cases.md).

- `stock_outflows`: what left the stock and was not sold. A `kind`, a day, and either a value at cost or an ingredient and how much of it left the stock, before cleaning. No names and no free text. The id comes from the phone, so the same entry sent twice is refused (23505) and counts once. An entry never changes: it is taken out (`removed_at`), and may come back.
- `stock_outflow_confirmations`: "That is all", or "There was nothing", for the period that ends in a count. A trigger writes the two days of the period, and the answer is worth only while they are the same: a count cancelled, or of another day, brings the question back. One active answer for each count.
- `food_cost_sales` (#113, migration `20270102000000_food_cost_sales.sql`, cases in section 14): the sales of the period that ends in a count, with no service charge and no cover charge. The total, from R$ 0.01 to R$ 100,000,000.00, and the food, from zero to the total, or empty when only the total was typed. Beverage is the rest. A trigger writes the two days, as for the answer. The screen sends the days it asked about, and they are refused when the period has other days now (a count closed inside it, cancelled, brought back or moved while the sales were typed): "The days changed while you were typing". A day not sent is not checked. A correction is a new row: the newest one not undone, typed for the days the period has now, counts, so undoing it brings back the one before. Undone stays undone.

| Function              | One row for                                                                                    |
| --------------------- | ---------------------------------------------------------------------------------------------- |
| `food_cost_period`    | Food, beverage, what has no group (only when there is something in it), and the total          |
| `food_cost_items`     | Each item: opening, bought, closing and consumed in money, with why when there is no value     |
| `food_cost_outflows`  | Each entry of the period, with its money, its group and if it is too much                      |
| `food_cost_crossings` | Each ingredient that goes in a preparation of the other group, and if the transfer was entered |
| `food_cost_purchases` | Each invoice line of the period                                                                |
| `food_cost_days`      | The two counts of the period                                                                   |
| `food_cost_result`    | Every row of `food_cost_period`, with the sales of the group, the percentage and its status    |

Rules that later code must know:

- **In money, and not the list of #73 added up.** For what is bought it is the same. What is made in the house may be worth more or less than before with nothing leaving the stock, and only the money sees it (13b). An invoice entered after closing also makes the two differ, until the costs of the count are updated.
- **A line in doubt is an estimate.** In an invoice that adds up, it is worth the money of the invoice: the mistake may be in the quantity. In one that does not, it is worth its quantity × the average cost of the period: the mistake may be in the price.
- **An ingredient that was entered** is worth its quantity × the average cost stored by the closing count, with the status of that cost. With no cost, neither the entry nor the sold has a value.
- **The group is always the one of the item today** (#71). A transfer goes from it to the other one. If the item is corrected to the group where it went, the transfer moves nothing.
- **What is made in the house keeps its own group.** The ingredient that crossed is a transfer: lemons (food) that became juice (beverage) are entered as "da cozinha para o bar" in the period the juice was made. Then the cost is on the bar when the juice is used.
- **When a transfer is missing** (`food_cost_crossings`): `is_certain` when some of the preparation was made for sure, because there is more of it, or of something made of it, than what was there could give. A preparation whose opening quantity is not known, like one registered in the week, is read as having had none (13w). If there was some and nobody counted it, the warning may ask too much, until that count is answered. Then food and beverage are `simulated` until the transfer is entered, and "That is all" does not end it. When it was only in the stock, nobody knows if some was made, and it is a reminder. A transfer of that ingredient in that direction answers, or one entered as a value.
- **Too much was entered:** a bought ingredient with more entered than what left the stock (`used_quantity` of #73), or a group with a sold below zero. The number is shown, and is `simulated`.
- **With an item of no value, `consumed_value` is empty.** `known_value` is the sum of the rest, for a sentence that says what is out of it. `in_opening` and `in_closing` say if the item has a line in each count: one registered after the opening count has none, and "There was none" is a late zero there (`save_count_lines`).
- **`opening_value` and `closing_value` are what the counts show,** so an item with no line in a count takes nothing from them.
- **`not_items_value`** is what was bought with only a description. It is right for napkins and wrong for food, so the screen says it.
- **Calculated when it is read.** A food cost that was reported and must not move is stored when the period is closed (#113, next part).
- **The screens read `food_cost_result`**, not `food_cost_period`: it is the same period once, with the sales.
- **Time:** 0.3 s with two years of invented data (200 items, 20 of them preparations, 103 counts, 30,000 invoice lines, 2,000 entries).

## 5. Screens

| Route under `custo` | What it does                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `[countId]`         | The sum of the period that ends in this count, and what is still to answer                 |
| `lancar`            | One entry, one question on each step, kept in the address. `?de=<countId>` goes back to it |
| `lancamentos`       | What was entered since the last closed count, to use during the week                       |
| `[countId]/vendas`  | The sales of the period: the total, "Split food and beverage?", and the food               |

- **What is missing comes with its tap.** An item with no line in one of the counts is asked about: "There was none" writes a late zero (`answerNone` of `inventory`), and "There was some" opens the count. Every correction opened from here (`?de=custo-<countId>`) comes back here, with its undo.
- **The question of the period** is one tap, with undo. A transfer missing for sure is asked apart, and one that nobody knows about is a reminder inside the question.
- **A group with no item in it is not shown:** a house with no beverage would always see it as missing.
- **The day of an entry** is today. Opened from a period that ended, it is the last day of it. A day of another period says that it counts there.
- **During the week an ingredient has no money:** the count that closes the period gives it the cost.
- **An entry taken out of a period already answered** says that the answer stays.
- **The sales** are typed for the days to add up in the POS: from the day after the opening count to the day of the closing count, as the invoices. Only the total: 3 taps and 1 number. Split: 4 taps and 2 numbers. A house with no beverage is not asked to split. Correcting opens the numbers of this period, never of another. Sales below the cost ask once: "The cost is more than the sales (112%)". Saving goes back to the period, with "Undo".
- **Food cost** (the percentage) is a card under "Cost of sales", for the total or the group picked. With only the total typed, food and beverage say "Split the sales to see it". A period with one group and items with no group is not asked to split, so there they say to answer food or beverage first.
- **On the home** (`getHomeCost`, #107): a line "Food cost 28.4%" under the money, a column "Food cost" in "By group" when the sales are split, and "Type the sales from 14 Dec to 20 Dec" as "To do now" while they are missing. Also the period of the last closed count, the question of the period and a transfer missing for sure as "To do now", and the five ingredients that left the stock with the most money. The ones with no value are not in that list, so a line under it says how many there are, with the tap to this screen. It reads the same four functions as `[countId]`, and only the names it shows.

## 6. Limits accepted

- **Made and used up between two counts leaves no trace:** `food_cost_crossings` does not see it.
- **An ingredient moved in one period and used in a preparation in the next** asks for the transfer again. It is entered when the preparation is made.
- **A recipe corrected in the week can ask for a transfer that did not happen,** and "That is all" does not end it. 5 kg of juice became 5 kg of syrup, and then the recipe changes from 1 kg to 2 kg of juice for each kg: the app concludes that 5 kg more of juice were made. Food and beverage stay `simulated`, and the total is right.
- **A preparation made of something that is "Something else"** (charcoal in smoked meat) carries that cost: the week it is made shows less, and the week it is used shows the same amount more. Nothing is lost.
- **Staff meals are what a person says.** Taking them from the POS and the recipes needs E3.
- **An ingredient that ran out before it was archived** is still asked about, once: "Was any left?".

## 7. In and out of this stage

In: the two tables, the calculation and the screens (#72).
In (#113): the sales typed for a period and the percentage.
Out: closing the period (#113, next part), sales from the POS (R21), waste with a reason (#75), actual against theoretical (#76).
