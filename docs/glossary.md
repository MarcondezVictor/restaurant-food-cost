# Glossary

The words the screens use, always the same ones. The interface is English only. Short English: a label, a number, and a comparison when it helps. A long sentence is shortened, not translated word for word.

## Terms

| Portuguese (kitchen)         | English               | Note                                                            |
| ---------------------------- | --------------------- | --------------------------------------------------------------- |
| nota (fiscal)                | invoice               |                                                                 |
| insumo                       | ingredient            | What is bought or made, and counted                             |
| preparo                      | prep                  | Made in the house and used in other recipes                     |
| receita                      | recipe                |                                                                 |
| contagem                     | stock count           | "count" when the context is clear                               |
| estoque                      | stock                 |                                                                 |
| valor do estoque             | stock value           |                                                                 |
| CMV                          | food cost             | The percentage: "Food cost 28.4%"                               |
| custo da comida, virou venda | cost of sales         | The money: opening stock + purchases − closing stock, ± entries |
| venda, vendas                | sales                 |                                                                 |
| fornecedor                   | supplier              |                                                                 |
| compras                      | purchases             |                                                                 |
| cardápio                     | menu                  |                                                                 |
| embalagem                    | package               | Box, tray, bag                                                  |
| perda                        | loss                  |                                                                 |
| rendimento                   | yield                 |                                                                 |
| custo médio                  | average cost          |                                                                 |
| última compra                | last price            |                                                                 |
| comida, bebida               | food, beverage        |                                                                 |
| comida da equipe             | staff meals           |                                                                 |
| cortesia                     | comp                  |                                                                 |
| troca entre cozinha e bar    | transfer              | "kitchen to bar", "bar to kitchen"                              |
| período                      | period                | Between two closed stock counts                                 |
| dono, administrador          | owner, admin          |                                                                 |
| gerente, chef                | manager, chef         |                                                                 |
| equipe, convite              | team, invite          |                                                                 |
| lançar                       | add                   | "Add invoice", "Add staff meal"                                 |
| arquivar, cancelar, desfazer | archive, cancel, undo |                                                                 |

## Data status

| Value       | Badge     |
| ----------- | --------- |
| `real`      | Real      |
| `informed`  | Entered   |
| `simulated` | Estimated |
| `missing`   | Missing   |

## Formats

- **Money:** the Brazilian real, in English format: `R$ 1,234.50`. Stored with 6 decimals, shown with 2.
- **Dates:** `31 Dec 2026`; without the year when it is the current one: `31 Dec`. Time in 24 hours: `31 Dec, 14:30`.
- **Numbers:** `1,234.5`.
- **Typed numbers:** the dot is the decimal point, and a comma only separates thousands (`1,234.50`). A comma that is not a thousands separator (`2,5`) is refused, never read as another number. Tested in each module that reads a typed number.
