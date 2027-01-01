# Unit cases: bought items, preparations, portions and stock cost

Expected results for the rules in [ADR 0012](adr/0012-preparations-portions-and-stock-cost.md). Each row is a unit test with the same number in [`tests/items-rules.test.mjs`](../tests/items-rules.test.mjs); 5a to 5c and section 7 are in [`tests/purchases-rules.test.mjs`](../tests/purchases-rules.test.mjs) and [`tests/purchases-checks.test.mjs`](../tests/purchases-checks.test.mjs), 5d, 5e and section 8 are in [`tests/inventory-rules.test.mjs`](../tests/inventory-rules.test.mjs), and section 9 is in [`tests/recipes-rules.test.mjs`](../tests/recipes-rules.test.mjs). What is worth something in the stock (section 4, 6h to 6l, 9e, 9i and section 10) is calculated by the database and runs in [`r24_stock_value.test.sql`](../supabase/tests/r24_stock_value.test.sql), what a closed count keeps (section 11) in [`stored_costs.test.sql`](../supabase/tests/stored_costs.test.sql), what left the stock (section 12) in [`stock_usage.test.sql`](../supabase/tests/stock_usage.test.sql), and the food cost (section 13) in [`food_cost.test.sql`](../supabase/tests/food_cost.test.sql). What the database calculates by itself (quantity of a line in base units) runs the same cases in [`r13_purchases.test.sql`](../supabase/tests/r13_purchases.test.sql) and [`r23_stock_counts.test.sql`](../supabase/tests/r23_stock_counts.test.sql). Every number is invented for Restaurant X.

## Inputs

Last net prices, all `real`:

| Item     | Base unit | Last price   | Loss             |
| -------- | --------- | ------------ | ---------------- |
| Milk     | `ml`      | R$ 4.50/L    | none             |
| Butter   | `g`       | R$ 42.00/kg  | none             |
| Flour    | `g`       | R$ 6.00/kg   | none             |
| Cheese   | `g`       | R$ 54.00/kg  | none             |
| Mushroom | `g`       | R$ 36.00/kg  | 10% (`informed`) |
| Egg      | `un`      | R$ 0.80 each | none             |
| Sugar    | `g`       | R$ 5.60/kg   | none             |

Package sizes are `real` unless the case says otherwise. Costs are calculated in full and rounded only to be shown.

## 1. Preparation inside a preparation

| Case               | Input                                                                  | Calculation                | Expected                                 |
| ------------------ | ---------------------------------------------------------------------- | -------------------------- | ---------------------------------------- |
| 1a. White sauce    | 8 L milk, 600 g butter, 600 g flour; yields 7,200 g (`informed`)       | 36.00 + 25.20 + 3.60       | batch R$ 64.80; R$ 9.00/kg; `informed`   |
| 1b. Cheese sauce   | 3,000 g white sauce, 500 g cheese; yields 3,000 g (`simulated`)        | 27.00 + 27.00              | batch R$ 54.00; R$ 18.00/kg; `simulated` |
| 1c. Mushroom sauce | 2,000 g white sauce, 800 g clean mushroom; yields 2,500 g (`informed`) | 18.00 + 0.8 × 36.00 ÷ 0.90 | batch R$ 50.00; R$ 20.00/kg; `informed`  |
| 1d. Cycle          | white sauce made with cheese sauce, which is made with white sauce     | —                          | refused                                  |

## 2. Batch with yield

| Case                                                 | Input                                                        | Calculation         | Expected                                         |
| ---------------------------------------------------- | ------------------------------------------------------------ | ------------------- | ------------------------------------------------ |
| 2a. Pudding                                          | 12 eggs, 4 L milk, 1,500 g sugar; yields 24 un (`informed`)  | 9.60 + 18.00 + 8.40 | batch R$ 36.00; R$ 1.50 each; `informed`         |
| 2b. Pudding, 4% lost after it is ready (`simulated`) | 2a                                                           | 1.50 ÷ 0.96         | R$ 1.5625 each, shown R$ 1.56; `simulated`       |
| 2c. Pudding, yield unknown                           | 2a without yield                                             | —                   | no cost; `missing`                               |
| 2d. White sauce, yield in portions                   | 1a, yielding 120 portions (`informed`) of 60 g (`simulated`) | 120 × 60 = 7,200 g  | 7,200 g; batch R$ 64.80; R$ 9.00/kg; `simulated` |

## 3. Sold by portion, weight or unit

| Case                      | Input                                             | Calculation   | Expected             |
| ------------------------- | ------------------------------------------------- | ------------- | -------------------- |
| 3a. By portion            | 1 ladle of 60 g (`informed`) of cheese sauce (1b) | 0.060 × 18.00 | R$ 1.08; `simulated` |
| 3b. By weight             | 350 g of mushroom sauce (1c)                      | 0.350 × 20.00 | R$ 7.00; `informed`  |
| 3c. By unit               | 1 pudding (2b)                                    | 1 × 1.5625    | R$ 1.56; `simulated` |
| 3d. Portion never weighed | 1 ladle with size `missing`                       | —             | no cost; `missing`   |

## 4. Counting a preparation

Milk was bought twice: 60 L at R$ 4.10 and 20 L at R$ 4.50, so its weighted average is R$ 4.20/L and its last price is R$ 4.50/L. For the other items, the average equals the last price.

| Case                                   | Input                                         | Calculation                                         | Expected                                |
| -------------------------------------- | --------------------------------------------- | --------------------------------------------------- | --------------------------------------- |
| 4a. Count in two packages              | 2 tubs of 4,000 g + 500 g of white sauce (1a) | batch 33.60 + 25.20 + 3.60 = 62.40; × 8,500 ÷ 7,200 | R$ 73.67; `informed`                    |
| 4b. Yield unknown                      | 4a without yield                              | —                                                   | no value; `missing`                     |
| 4c. Preparation inside a preparation   | 3,000 g of cheese sauce (1b)                  | 62.40 × 3,000 ÷ 7,200 = 26.00; + 27.00              | R$ 53.00; `simulated`                   |
| 4d. Preparation with a loss of its own | 1 pudding (2b), milk at R$ 4.50/L only        | 36.00 ÷ 24                                          | R$ 1.50 each, not R$ 1.5625; `informed` |

At last prices, 4a would give R$ 76.50 and 4c R$ 54.00, so both tests prove which cost was used. In 4d the 4% loss is not used, so its `simulated` status does not reach the result.

## 5. Correcting a package size

In 5a to 5d, eggs arrive in a box registered as 12 un. After the first purchase, the box is corrected to 10 un.

| Case                           | Input                                                                                                 | Calculation | Expected                                         |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------------------ |
| 5a. Purchase before the change | 2 boxes at R$ 9.60                                                                                    | 19.20 ÷ 24  | stored 24 un; R$ 0.80 each                       |
| 5b. Same line after the change | 5a, read again                                                                                        | 19.20 ÷ 24  | still 24 un; R$ 0.80 each, not 20 un and R$ 0.96 |
| 5c. Purchase after the change  | 2 boxes at R$ 9.60                                                                                    | 19.20 ÷ 20  | stored 20 un; R$ 0.96 each                       |
| 5d. Count before the change    | 3 boxes, read again after the change                                                                  | 3 × 12      | still 36 un                                      |
| 5e. Status kept on the line    | 10 ladles of white sauce counted with a ladle of 60 g (`simulated`), later corrected to 70 g (`real`) | 10 × 60     | still 600 g, still `simulated`                   |
| 5f. Size unknown               | 1 box bought with size `missing`                                                                      | —           | no quantity in base units; `missing`             |

## 6. Bought items

The last price is the weighted average of the purchases on the last date. The average here has no count before it, so it uses every purchase (section 10 has the rest), and one of them with no price or no quantity makes it `missing`. Free goods (price 0) lower the average and are skipped as last price.

| Case                               | Input                                                                                  | Calculation                                                 | Expected                                                   |
| ---------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------- |
| 6a. Simple package                 | 1 bag of 5,000 g of flour at R$ 30.00                                                  | 30.00 ÷ 5                                                   | R$ 6.00/kg; `real`                                         |
| 6b. Nested package                 | 1 box = 12 trays of 30 eggs, at R$ 288.00                                              | 12 × 30 = 360; 288.00 ÷ 360                                 | 360 un; R$ 0.80 each; `real`                               |
| 6c. Bought by weight, used by unit | 6 kg of burger patties at R$ 40.00/kg; one weighs 150 g (`informed`)                   | 6,000 ÷ 150 = 40; 240.00 ÷ 40                               | 40 un; R$ 6.00 each; `informed`                            |
| 6d. Loss                           | 250 g of clean mushroom                                                                | 36.00 ÷ 0.90 = 40.00; × 0.250                               | R$ 40.00/kg; R$ 10.00; `informed`                          |
| 6e. Small can, used whole          | Pack of 6 cans of 350 ml at R$ 21.00; a drink uses 200 ml and the rest is thrown away  | the recipe takes 1 un: 21.00 ÷ 6                            | R$ 3.50, not R$ 2.00; `real`                               |
| 6f. Division that does not end     | 3 packages for R$ 10.00                                                                | 10.00 ÷ 3; × 3                                              | shown R$ 3.33 each; the 3 together R$ 10.00; `real`        |
| 6g. Two purchases on the last date | Milk: 10 L at R$ 4.40 and 30 L at R$ 4.80 on the same day, and an older one at R$ 4.10 | (44.00 + 144.00) ÷ 40                                       | last price R$ 4.70/L; `real`                               |
| 6h. Purchase not known             | The milk of section 4, and an older purchase with no price or of unknown size          | —                                                           | average: no value, `missing`; last price R$ 4.50/L, `real` |
| 6i. Never purchased                | An item with no purchase                                                               | —                                                           | no cost; `missing`                                         |
| 6j. Free goods                     | 360 eggs for R$ 288.00, then 60 free                                                   | 288.00 ÷ 420                                                | average R$ 0.69 each; last price R$ 0.80; `real`           |
| 6k. Count with a loss inside       | 2,500 g of mushroom sauce (1c), milk as in section 4                                   | 62.40 × 2,000 ÷ 7,200 = 17.33; + 0.8 × 36.00 ÷ 0.90 = 32.00 | R$ 49.33, not R$ 46.13; `informed`                         |
| 6l. Only free goods                | 60 eggs, free, and no other purchase                                                   | —                                                           | last price: no value, `missing`; average R$ 0.00, `real`   |

In 6k only the loss of the counted item is ignored (rule 6). The loss of the mushroom inside it stays.

## 7. Purchase invoices

The net value of a line is its value minus its discount. An invoice adds up when lines + freight + charges − discount is the total, to the cent. Then each line also takes its part of freight + charges − discount, in proportion to its net value, and that is what it cost. The cents left over by the rounding go to the largest line. While an invoice does not add up, nothing is shared. The checks (7f to 7j) compare net values.

Eggs come in a box of 360 un, last paid R$ 288.00 a box. The usual quantity is the median of the last 8 invoices.

| Case                              | Input                                                                | Calculation                      | Expected                                                                           |
| --------------------------------- | -------------------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------- |
| 7a. Net price                     | 2 boxes, R$ 576.00, line discount of R$ 14.40                        | 561.60 ÷ 720                     | R$ 0.78 each; `real`                                                               |
| 7b. Discount on the whole invoice | 2 boxes, R$ 576.00, and R$ 57.60 off the invoice                     | (576.00 − 57.60) ÷ 720           | R$ 0.72 each, not R$ 0.80; the invoice adds up to R$ 518.40                        |
| 7c. Freight and charges           | 2 boxes, R$ 576.00, freight R$ 20.00, charges R$ 12.00               | 608.00 ÷ 720                     | adds up to R$ 608.00; R$ 0.84 each, not R$ 0.80                                    |
| 7d. Invoice not checked           | 7a, saved "to check"                                                 | 561.60 ÷ 720                     | R$ 0.78 each; `informed`                                                           |
| 7e. One cent off                  | lines R$ 576.00, total R$ 576.01                                     | 576.00 − 576.01                  | R$ 0.01 missing; not checked                                                       |
| 7f. Price jump                    | a box at R$ 331.20, and one at R$ 331.21                             | 331.20 ÷ 288.00 = 1.15           | the first is fine, the second is asked about; the same for R$ 244.80 and R$ 244.79 |
| 7g. Price from another supplier   | eggs last paid R$ 0.80 each in a tray, now a box of 360 at R$ 360.00 | 360.00 ÷ 360 = 1.00; 1.00 ÷ 0.80 | 25% more per unit                                                                  |
| 7h. Free goods                    | 1 box free, next to 2 paid                                           | —                                | no price question; counts in the quantity                                          |
| 7i. Usual quantity                | earlier invoices of 2, 2, 3 and 2 boxes                              | median 2                         | 6 is fine, 7 is asked about; with 3 earlier invoices nothing is asked              |
| 7j. Little came                   | usual 6 boxes                                                        | 6 ÷ 3 = 2                        | 2 is fine, 1 is asked about                                                        |

7k to 7n are calculated by the database and run in [`purchase_line_costs.test.sql`](../supabase/tests/purchase_line_costs.test.sql), with the prices of 7b and 7c.

**7k. Freight, ST and a discount.** Freight R$ 30.00, charges R$ 24.00 and discount R$ 18.00: R$ 36.00 to share over lines of R$ 720.00.

| Line                   | Net       | Part     | Cost      | Per base unit             |
| ---------------------- | --------- | -------- | --------- | ------------------------- |
| Eggs, 2 boxes of 360   | R$ 576.00 | R$ 28.80 | R$ 604.80 | R$ 0.84 each, not R$ 0.80 |
| Milk, 2 packs of 12 L  | R$ 108.00 | R$ 5.40  | R$ 113.40 | R$ 4.725/L, not R$ 4.50   |
| Detergent, not an item | R$ 36.00  | R$ 1.80  | R$ 37.80  | —                         |
| Total                  | R$ 720.00 | R$ 36.00 | R$ 756.00 |                           |

| Case                                | Input                                                                         | Calculation    | Expected                                                                         |
| ----------------------------------- | ----------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------- |
| 7l. Rounding                        | 3 lines of R$ 100.00 and freight of R$ 10.00                                  | 10.00 ÷ 3      | R$ 3.34, R$ 3.33 and R$ 3.33                                                     |
| 7m. Freight or discount typed wrong | 7k with freight of R$ 3,000.00, or a discount of R$ 700.00 or R$ 1,800.00     | not R$ 756.00  | nothing shared: eggs at R$ 0.80, `informed`; corrected, R$ 0.84 and `real`       |
| 7n. Free goods                      | 2 boxes at R$ 576.00, 1 box free, freight of R$ 20.00; then only the free box | 20.00 and 0.00 | the free box takes nothing; with everything free, the freight goes into no price |

## 8. Stock counts

One item in one place may be there in several packages: each kind of closed package and what is loose are kept apart, and the total is in base units.

Eggs come in trays of 30 (`simulated`) and boxes of 12 trays. Yoghurt comes in boxes of 20 and of 24. Olive oil comes in a bottle with size `missing` and a can of 500 ml.

| Case                        | Input                                        | Calculation  | Expected                                                        |
| --------------------------- | -------------------------------------------- | ------------ | --------------------------------------------------------------- |
| 8a. Box, tray and loose     | 1 box, 3 trays and 4 eggs                    | 360 + 90 + 4 | 454 un; `simulated`                                             |
| 8b. Two sizes of box        | 2 boxes of 20 and 1 of 24                    | 40 + 24      | 64 un; `real`                                                   |
| 8c. One size unknown        | 2 bottles and 3 cans of olive oil            | —            | no quantity, not 1,500 ml; `missing`                            |
| 8d. None                    | 0 bottles, or "Acabou"                       | 0            | 0 ml; `real`, even with the size unknown                        |
| 8e. Not counted             | nothing typed                                | —            | not counted, never 0                                            |
| 8f. One place not counted   | 8 eggs in the cold room, the bar not counted | —            | no total, not 8 un; `missing`                                   |
| 8g. Package corrected later | 8a, and then the box is corrected to 10      | 360 + 90 + 4 | still 454 un; the screen says that a box was 360 and now is 300 |

## 9. Portions and yield

A piece of meat costs R$ 40.00/kg and arrives with a weight that varies. It is trimmed and cut into portions: 10 kg of the piece, weighed before cleaning, yield 32 portions (`informed`).

| Case                              | Input                                                                           | Calculation                   | Expected                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------- |
| 9a. No loss on the piece          | —                                                                               | 400.00 ÷ 32                   | R$ 12.50 each; `informed`                                                           |
| 9b. Loss on the piece             | 20% of loss registered on the piece                                             | 400.00 ÷ 32                   | R$ 12.50, not R$ 15.63: the trimming is already in the 32                           |
| 9c. Loss of the piece unknown     | loss `missing`                                                                  | 400.00 ÷ 32                   | R$ 12.50; `informed`, not `missing`                                                 |
| 9d. The same piece, already clean | 500 g clean in a stew, with the loss of 9b                                      | 0.5 × 40.00 ÷ 0.80            | R$ 25.00                                                                            |
| 9e. Before and after cutting      | 10 kg on the shelf, then the 32 portions                                        | 10 × 40.00; 32 × 12.50        | R$ 400.00 both times                                                                |
| 9f. Thrown away once ready        | 5% of the portions                                                              | 12.50 ÷ 0.95                  | R$ 13.16 in a dish; R$ 12.50 on the shelf                                           |
| 9g. Portion kept by weight        | the 10 kg yield 8 kg clean                                                      | 400.00 ÷ 8                    | R$ 50.00/kg                                                                         |
| 9h. Ladle corrected               | 2d, and then the ladle is weighed: 70 g (`real`)                                | 120 × 70 = 8,400; 64.80 ÷ 8.4 | R$ 7.71/kg; `informed`                                                              |
| 9i. Mince that is counted         | 1.5 kg of the 10 kg became mince: the portions take 8.5 kg and the mince 1.5 kg | 340.00 ÷ 32; 60.00 ÷ 1.5      | R$ 10.625 a portion and R$ 40.00/kg of mince; R$ 400.00 on the shelf, not R$ 460.00 |

## 10. Value of the stock

The average of a count is (what was there at the last count × its cost + the purchases since then) ÷ everything. "What was there" is the last closed count, before this one, where the quantity of that item is known. These are the costs that a count stores. What is entered after it closed, as in 10g, reaches it through the update (section 11).

Milk: 100 L bought at R$ 4.00 in September. The count of October 31 finds 20 L and the one of November 30 finds 10 L. In November, 30 L are bought at R$ 5.00. Each case changes something in this.

| Case                                     | Input                                                                                             | Calculation                               | Expected                                                                                                        |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 10a. Two counts                          | —                                                                                                 | (20 × 4.00 + 30 × 5.00) ÷ 50; × 10        | R$ 4.60/L; R$ 46.00; `real`                                                                                     |
| 10b. Money and litres agree              | 10a                                                                                               | 80.00 + 150.00 − 46.00; 40 × 4.60         | R$ 184.00 both times                                                                                            |
| 10c. Not counted last time               | a count on November 15 where the milk was not counted                                             | as 10a                                    | R$ 4.60/L                                                                                                       |
| 10d. No purchase in the period           | no purchase in November                                                                           | 10 × 4.00                                 | R$ 4.00/L; R$ 40.00                                                                                             |
| 10e. Nothing left last time              | 0 L on October 31                                                                                 | 150.00 ÷ 30                               | R$ 5.00/L                                                                                                       |
| 10f. No invoice until the day            | no purchase in September                                                                          | 20 × 5.00                                 | October: R$ 5.00/L, R$ 100.00, `simulated`; November too                                                        |
| 10g. An older invoice is entered         | 10f, and then 20 L at R$ 4.00 in September                                                        | as 10a                                    | October R$ 80.00 and November R$ 46.00, both `real`                                                             |
| 10h. Never purchased                     | no purchase at all                                                                                | —                                         | no value; `missing`                                                                                             |
| 10i. "Acabou", never purchased           | 0 L                                                                                               | 0                                         | R$ 0.00; `real`                                                                                                 |
| 10j. Line in doubt                       | 30 L more, in a line with a question nobody answered                                              | left out                                  | R$ 4.60/L; `simulated`. As the only purchase: `missing`                                                         |
| 10k. Preparation                         | 8.5 kg of white sauce (1a) in November                                                            | 36.80 + 25.20 + 3.60 = 65.60; ÷ 7.2 × 8.5 | R$ 77.44; `informed`                                                                                            |
| 10l. Purchase on the day of the count    | the 30 L bought on November 30                                                                    | as 10a                                    | R$ 4.60/L; a purchase on December 1 is not in it                                                                |
| 10m. Discount that leaves a line at zero | 100 L at R$ 4.00, and then 10 L that cost R$ 0.00 after a discount                                | 400.00 ÷ 110                              | last price still R$ 4.00/L; average R$ 3.64/L                                                                   |
| 10n. More than there could be            | 1 L (or 0 L) on October 31, no purchase, and 30 L on November 30                                  | 30 × 4.00                                 | R$ 120.00, `simulated`, and so is the next count                                                                |
| 10o. First later price                   | 10f, with 6 L free and a line in doubt before the 30 L; then 10 L more at R$ 7.00 on the same day | 150.00 ÷ 30; (150.00 + 70.00) ÷ 40        | R$ 5.00/L, not R$ 0.00; then R$ 5.50/L; `simulated`                                                             |
| 10p. An ingredient that ran out          | 0 L on both days and no purchase, with sauce made of that milk in the freezer                     | the last known cost                       | the sauce at R$ 4.00/L of milk, `informed` and not `simulated`                                                  |
| 10q. More than was bought, first count   | 10 L bought at R$ 4.00 in September, and 100 L on October 31                                      | 100 × 4.00                                | R$ 400.00, `simulated` and not `real`                                                                           |
| 10r. Free goods and no invoice           | 6 L free in September and nothing else, and 20 L on October 31                                    | 20 × 5.00; 10 × 5.00                      | October R$ 100.00, not R$ 0.00, and November R$ 50.00, both `simulated`; `missing` with no purchase in November |

**The day the goods arrived (#113).** A purchase is on the day it arrived, and on the invoice date when it came that day. That day decides the count it belongs to, in the average cost, in the usage (#73) and in the food cost (#72). Beef: 2 kg at R$ 40.00 on December 1, and counts on December 20 (2 kg), December 29 (3 kg) and January 5 (4 kg). Tests: `supabase/tests/purchase_arrival.test.sql`.

| Case                         | Input                                                                                              | Calculation                        | Expected                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------- | -------------------------------------------------------------------------------------------- |
| 10x. Arrived after the count | invoice of December 28, 10 kg for R$ 500.00, arrived on December 30                                | (3 × 54.29 + 500.00) ÷ 13          | in the period that ends on January 5, not on December 29; R$ 50.99/kg on January 5           |
| 10y. Arrived before the date | invoice of December 30, 5 kg for R$ 300.00, arrived on December 28                                 | (2 × 40.00 + 300.00) ÷ 7           | in the period that ends on December 29; R$ 54.29/kg                                          |
| 10z. Arrival cleared later   | 10x and 10y, and the arrival of 10x cleared after December 29 closed: its price is not the average | (2 × 40.00 + 300.00 + 500.00) ÷ 17 | the count of December 29 says that the cost of 1 item changed; after the update, R$ 51.76/kg |

## 11. What a closed count keeps

After closing, no number changes by itself. "Update" is the one tap that stores the costs of today, and its undo brings the former ones back.

The milk of 10a again, with the 30 L at R$ 5.00 entered only after the count of November 30 closed. 8.5 kg of white sauce (1a) are counted too.

| Case                                  | Input                                                                                                      | Expected                                                                                                                                       |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 11a. Late invoice                     | —                                                                                                          | stays R$ 40.00, and the count says that it changed; R$ 46.00 after the update; R$ 40.00 after the undo                                         |
| 11b. Recipe edited after closing      | made only of milk                                                                                          | the sauce keeps its value, and it is not in the update; it is stored only on its own                                                           |
| 11c. First count with no invoice      | an older invoice entered later                                                                             | `missing`, then `real` after the update                                                                                                        |
| 11d. The next count closes            | 11c, not updated                                                                                           | it already uses the older invoice                                                                                                              |
| 11e. The next count closes            | 11a, not updated; 20 L at R$ 6.00 in December, and 15 L on December 31                                     | it starts from 10 L at R$ 4.00: R$ 80.00                                                                                                       |
| 11f. Typed 13, were 3                 | soft drink in boxes of 12, 156 units bought for R$ 780.00, and 13 boxes counted; 3 boxes, "Digitei errado" | R$ 780.00 → R$ 180.00, with no update; the line with 13 stays, and "Quando fechou: R$ 780,00"                                                  |
| 11g. Corrected again, and undone      | 11f, then 4 boxes, "Outro motivo" with a few words                                                         | R$ 240.00, then R$ 180.00 after the undo; only the newest correction can be undone                                                             |
| 11h. Not counted, answered later      | water left out of the count, then 2 boxes                                                                  | it comes in with no reason asked, and the count has one missing less                                                                           |
| 11i. A package corrected later        | 11f, the box was 10 and not 12                                                                             | stays R$ 180.00 until the tap; then R$ 150.00, as one more correction, with its undo                                                           |
| 11j. An invoice is cancelled          | after closing                                                                                              | stays; the cost without it after the update                                                                                                    |
| 11k. The sauce goes with the milk     | 11a                                                                                                        | R$ 71.78 → R$ 77.44, also when its recipe was edited in between                                                                                |
| 11l. A quantity after closing         | 10 L bought, and 100 L answered later; 6 L free, and 20 L answered later; 3 L corrected to 13 L, of 5      | R$ 400.00, R$ 100.00 and R$ 52.00, all `simulated` at once, without the update; back to 3 L, `real` again                                      |
| 11l. An item registered after closing | not counted, and then 5 L answered                                                                         | in the list with no value, and then R$ 20.00                                                                                                   |
| 11m. The count before                 | 11e                                                                                                        | December says that November changed. November updated, December says that its own cost did: R$ 83.00                                           |
| 11n. Only the status                  | 13 L on October 31 and 10 L on November 30, nothing bought; October corrected to 3 L                       | the cost is still R$ 4.00, and November says that it changed: it is `simulated` now                                                            |
| 11o. Cancelling, and another day      | November closed after October                                                                              | October stays, on its day, and November does not go to before it. An old count entered late can go, until the later one is updated and uses it |

11f to 11i are corrections: each one is a new line over the one it corrects, with a reason, and the line of the closing stays. Food cost and the next count read the newest line.

## 12. What left the stock

For each item, between a closed count and the closed count before it: opening + purchases − closing, in the base unit. The money is that quantity × the average cost stored by the closing count. An invoice that arrived on the day of a count belongs to that count (10x). Calculated by the database in [`stock_usage.test.sql`](../supabase/tests/stock_usage.test.sql).

Picanha, weekly counts. 10 kg at R$ 58.00 on November 1. 30 kg at R$ 62.00 bought on November 8, and 5 kg counted that day: R$ 61.00/kg. 20 kg at R$ 70.00 on November 10 and 20 kg more on November 15, and 3 kg counted that day: R$ 69.00/kg. 10 kg more on November 16.

| Case                                  | Input                                                              | Calculation                                                | Expected                                                                                                  |
| ------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 12a. The example                      | —                                                                  | 5 + 40 − 3; × 69.00. The week before: 10 + 30 − 5; × 61.00 | 42 kg, R$ 2,898.00; before, 35 kg, R$ 2,135.00; both `real`. The same money as 305.00 + 2,800.00 − 207.00 |
| 12b. Purchase on the day of a count   | the invoices of November 8, 15 and 16                              | —                                                          | November 8 and 15 are in the period that ends that day; November 16 is in none of these                   |
| 12c. Not counted in the opening count | garlic left out of the count of November 8, or registered after it | —                                                          | no number, `missing`, "Not counted"                                                                       |
| 12d. Preparation                      | 4 kg of sauce, then 6 kg                                           | 4 − 6                                                      | −2 kg, at the cost of its recipe, `informed`. More sauce is normal: no warning                            |
| 12e. More than could be there         | soft drink: 24 un, nothing bought, 30 un                           | 24 − 30                                                    | −6 un, `simulated`, more than bought                                                                      |
| 12f. Line in doubt                    | rice: 5 kg, 10 kg in a line with a question nobody answered, 7 kg  | 5 + 10 − 7                                                 | 8 kg, `simulated`, in doubt                                                                               |
| 12g. Invoice entered after closing    | 10 kg at R$ 70.00 on November 12                                   | 5 + 50 − 3; × 69.00; after the update, × 3,805.00 ÷ 55     | 52 kg, R$ 3,588.00 at once; R$ 3,597.45 after the update                                                  |
| 12h. A corrected count                | 3 kg corrected to 4 kg on November 15                              | 5 + 40 − 4                                                 | 41 kg, R$ 2,829.00                                                                                        |
| 12i. Periods of different length      | counts 7 and 10 days apart                                         | —                                                          | each period with its days, and the screen compares per day (`tests/inventory-usage.test.mjs`)             |
| 12j. Cancelled invoice                | the one of November 10                                             | 5 + 20 − 3                                                 | it is left out                                                                                            |

A package of unknown size, counted or bought, leaves no number either. The first count has no period, and an open or cancelled count has none.

## 13. Food cost consumed and sold

In money, between a closed count and the closed count before it. Consumed = opening stock + purchases − closing stock. Sold = consumed − staff meals − courtesies ± what crossed between the kitchen and the bar. Calculated by the database in [`food_cost.test.sql`](../supabase/tests/food_cost.test.sql).

**13a. The example.** Counts of November 1 and 8, and somebody said that everything was entered.

|                | Food        | Beverage    | Total       |
| -------------- | ----------- | ----------- | ----------- |
| Opening stock  | R$ 4,000.00 | R$ 2,000.00 | R$ 6,000.00 |
| Purchases      | R$ 2,600.00 | R$ 900.00   | R$ 3,500.00 |
| Closing stock  | R$ 3,600.00 | R$ 1,900.00 | R$ 5,500.00 |
| Consumed       | R$ 3,000.00 | R$ 1,000.00 | R$ 4,000.00 |
| Staff meals    | R$ 300.00   | —           | R$ 300.00   |
| Courtesies     | R$ 100.00   | R$ 50.00    | R$ 150.00   |
| Kitchen to bar | −R$ 80.00   | +R$ 80.00   | R$ 0.00     |
| Sold           | R$ 2,520.00 | R$ 1,030.00 | R$ 3,550.00 |

Picanha in 13e and 13f: 5 kg at R$ 60.00, one invoice line in doubt, and 3 kg at the end. Lemon in 13h, 13i and 13l: 20 kg at R$ 5.00 (food) become 20 kg of juice (beverage) in week 1, and the juice is used in week 2.

| Case                                        | Input                                                                                                | Calculation                                              | Expected                                                                                                               |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 13b. Preparation that is worth more         | 10 L of milk and 20 kg of sauce on both days, milk at R$ 4.00 and then 50 L at R$ 6.00               | 120.00 + 300.00 − 170.00                                 | R$ 250.00: milk R$ 283.33 and sauce −R$ 33.33. The list of section 12 adds up to R$ 283.33                             |
| 13c. Invoice entered after closing          | 12g                                                                                                  | 305.00 + 3,500.00 − 207.00; after the update, − 207.55   | R$ 3,598.00; R$ 3,597.45                                                                                               |
| 13d. The day of a count                     | invoices and staff meals on the day of a count, and on the day after                                 | —                                                        | the first ones in the period that ends that day, the others in the next                                                |
| 13e. In doubt, the quantity is wrong        | 20 kg for R$ 1,200.00, typed as 200 kg, in an invoice that adds up                                   | 300.00 + 1,200.00 − 180.00                               | R$ 1,320.00, `simulated`, and not R$ 12,120.00                                                                         |
| 13f. In doubt, the price went up            | 20 kg for R$ 1,560.00, in an invoice that adds up                                                    | 300.00 + 1,560.00 − 180.00                               | R$ 1,680.00, `simulated`                                                                                               |
| 13g. In doubt, the price is wrong           | 10 kg of rice at R$ 5.00, 10 kg for R$ 50.00 typed as R$ 500.00, 5 kg at the end                     | 50.00 + 10 × 5.00 − 25.00                                | R$ 75.00, `simulated`: the invoice does not add up                                                                     |
| 13h. Made with something of the other group | week 1, with nothing entered; then 20 kg of lemon to the bar                                         | 100.00 and −100.00; 100.00 − 100.00 and −100.00 + 100.00 | food and beverage `simulated`, and the total right; then R$ 0.00 and R$ 0.00                                           |
| 13i. Made before, and used                  | week 2, with nothing entered                                                                         | 0.00 and 100.00                                          | food R$ 0.00 and beverage R$ 100.00: only a reminder, ended by the answer of the week                                  |
| 13j. A preparation inside another           | 6 kg of syrup (beverage) from 2 kg of juice (beverage) of lemon, and no juice at the end             | 2 kg of juice − what there was                           | with 0 or 1 kg of juice at the start, lemon crossed for sure; with 2 kg, only a reminder                               |
| 13k. Nothing entered                        | 13a with nothing entered, before and after "There was nothing"                                       | 4,000.00                                                 | `simulated`, and then `real`. Undone, `simulated` again                                                                |
| 13l. Another transfer                       | 13h with 1 kg of mint to the bar; with a value to the kitchen; with a value to the bar               | —                                                        | only the last one answers for the lemon                                                                                |
| 13m. The period changes after the answer    | "There was nothing" for November 8 to 15, and the count of November 8 is cancelled                   | —                                                        | November 1 to 15 is `simulated`, and the question comes back. Also when the count changes its day                      |
| 13n. Registered after the opening count     | garlic registered on November 9, R$ 40.00 bought, R$ 20.00 left; then "There was none" on November 8 | 0.00 + 40.00 − 20.00                                     | no value and no total; then R$ 20.00, and the total is back                                                            |
| 13o. More entered than what left            | 20 kg of lemon left the stock, and 120 kg typed in place of 12; or 12 kg and 9 kg                    | 120 > 20; 21 > 20                                        | `simulated`; with exactly 20 kg, nothing to check                                                                      |
| 13p. An ingredient and how much             | 12 kg of lemon at R$ 5.00 to the staff; 1 kg of salt that nobody bought                              | 12 × 5.00                                                | R$ 60.00, with the status of the cost; the salt leaves no sold, and as a transfer the total stays                      |
| 13q. More entered than the consumed         | R$ 1,600.00 consumed, and staff meals of R$ 1,600.01                                                 | 1,600.00 − 1,600.01                                      | −R$ 0.01, `simulated`                                                                                                  |
| 13r. The group was corrected                | rice to the bar, and then the rice becomes beverage                                                  | —                                                        | the transfer moves nothing                                                                                             |
| 13s. No group, and "Outra coisa"            | the rice of 13a with no group; then as "Outra coisa"                                                 | —                                                        | a line of its own, and beverage and total `simulated`; then out of everything                                          |
| 13t. Bought with only a description         | loose seasoning of R$ 80.00, in an invoice of R$ 200.00 with R$ 10.00 of freight                     | 80.00 + 10.00 × 80 ÷ 200                                 | out of the consumed, and said: R$ 84.00                                                                                |
| 13u. Three periods in a row                 | milk, sauce, lemon and juice, with prices that change                                                | first stock + purchases − last stock                     | the same money as the three consumed                                                                                   |
| 13v. Beverage in the kitchen                | 5 kg of sauce made with wine, tomato and charcoal                                                    | —                                                        | asks for the wine to the kitchen, and not for the tomato (food) nor the charcoal ("Outra coisa")                       |
| 13w. A preparation registered in the week   | 13h, with the juice registered after the opening count; then "There was none" for it                 | 20 kg − 0                                                | lemon crossed for sure, and food `simulated`, before and after the answer; with the lemon entered, R$ 0.00 and R$ 0.00 |

## 14. Food cost as a percentage of the sales

Percentage = sold ÷ sales, for food, for beverage and for the total. The sales are typed for a period, with no service charge and no cover charge: the total, and the food when they are split. Beverage is the rest. Calculated by the database in [`food_cost_sales.test.sql`](../supabase/tests/food_cost_sales.test.sql).

Sold R$ 24,000.00 of food and R$ 4,000.00 of beverage, both `real`, in every case but 14b and 14g.

| Case                             | Input                                                               | Calculation                     | Expected                                                                                    |
| -------------------------------- | ------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------- |
| 14a. Only the total              | sales R$ 100,000.00                                                 | 28,000.00 ÷ 100,000.00          | 28.0%, `informed`: a number typed by hand is never `real`                                   |
| 14b. The sold is an estimate     | 14e, and nobody said that everything was entered                    | —                               | 28.0%, 30.0% and 20.0%, `simulated`                                                         |
| 14c. No sales                    | nothing typed                                                       | —                               | `missing`, never 0%                                                                         |
| 14d. Food and beverage, no split | 14a                                                                 | —                               | the total has 28.0%; food and beverage have their money and no percentage                   |
| 14e. Split                       | food R$ 80,000.00, so beverage R$ 20,000.00                         | 24,000 ÷ 80,000; 4,000 ÷ 20,000 | 30.0%, 20.0%, total 28.0%                                                                   |
| 14f. Corrected, then undone      | 14e, then only the total, R$ 112,000.00; then the correction undone | 28,000.00 ÷ 112,000.00          | 25.0%; then 28.0%, 30.0% and 20.0% again                                                    |
| 14g. The period changes          | sales of November 8 to 15, and the count of November 8 is cancelled | —                               | the sales no longer count, and the period asks again; with the count back, they count again |
| 14k. Sales below the cost        | sales R$ 25,000.00                                                  | 28,000.00 ÷ 25,000.00           | 112.0%, after "Está certo" on the screen                                                    |
| 14l. No sales in a group         | food = total = R$ 100,000.00                                        | —                               | the total is 28.0% and food 24.0%; beverage has no percentage, never Infinity               |
