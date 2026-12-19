// Who sells an item, for the screen of the item. The page puts the two
// modules together: items does not know about suppliers.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import type { Seller } from "../types.ts";

export function Sellers({
  listPath,
  sellers,
}: {
  listPath: string;
  sellers: Seller[];
}) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-subtitle font-semibold">Quem vende</h2>
      {sellers.length === 0 ? (
        <p className="text-muted">
          Ninguém ainda. Para colocar, abra o fornecedor em Compras.
        </p>
      ) : (
        <Rows label="Quem vende">
          {sellers.map((one) => (
            <Row
              key={one.productId}
              href={`${listPath}/${one.supplierId}/${one.productId}`}
            >
              <RowTitle title={one.supplierName} line={one.wayLabel} />
            </Row>
          ))}
        </Rows>
      )}
    </section>
  );
}
