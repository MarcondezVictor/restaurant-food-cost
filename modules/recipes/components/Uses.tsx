// The preparations that take an item, on the screen of the item. Nothing is
// shown when there is none.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import type { RecipeUse } from "../types.ts";

export function Uses({
  listPath,
  uses,
}: {
  listPath: string;
  uses: RecipeUse[];
}) {
  if (uses.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-subtitle font-semibold">Goes into</h2>
      <Rows label="Goes into">
        {uses.map((one) => (
          <Row key={one.itemId} href={`${listPath}/${one.itemId}`}>
            <RowTitle
              title={one.name}
              line={one.archived ? `${one.quantity} · Archived` : one.quantity}
            />
          </Row>
        ))}
      </Rows>
    </section>
  );
}
