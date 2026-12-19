# Unit cases: preparations, portions and stock cost

Expected results for the rules in [ADR 0012](adr/0012-preparations-portions-and-stock-cost.md). The cost rules of E1 turn these rows into unit tests. Every number is invented for Restaurante X.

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
