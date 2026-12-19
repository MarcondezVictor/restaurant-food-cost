// What to do now about the items, on the home of who can change them: what is
// missing first, then one more item.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { namesLine } from "../text.ts";
import type { ListedItem } from "../types.ts";

export function ItemsToDo({
  companyId,
  items,
}: {
  companyId: string;
  items: readonly ListedItem[];
}) {
  const list = `/empresa/${companyId}/insumos`;
  const incomplete = items.filter((item) => item.missing.length > 0);
  const countItems = (count: number) =>
    count === 1 ? "1 insumo" : `${count} insumos`;

  return (
    <>
      <Rows label="O que fazer agora">
        {incomplete.length > 0 && (
          <Row
            href={`${list}?mostrar=falta`}
            end={<StatusBadge status="missing" />}
          >
            <RowTitle
              title={`Completar ${countItems(incomplete.length)}`}
              line={namesLine(incomplete.map((item) => item.name))}
            />
          </Row>
        )}
        <Row href={`${list}/novo`}>
          <RowTitle
            title="Cadastrar insumo"
            line="Comece pelos que você mais compra"
          />
        </Row>
      </Rows>
      <p className="text-muted">
        {items.length === 0
          ? "Nenhum insumo ainda."
          : `${countItems(items.length)} ${items.length === 1 ? "cadastrado" : "cadastrados"}.`}
      </p>
    </>
  );
}
