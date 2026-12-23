// The way to what left the stock without being sold, under the list of counts.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { OUTFLOWS } from "../text.ts";

export function OutflowsRow({ companyId }: { companyId: string }) {
  return (
    <Rows label="Sem ser vendido">
      <Row href={`/empresa/${companyId}/custo/lancamentos`}>
        <RowTitle
          title={OUTFLOWS}
          line="O que saiu do estoque e não foi vendido."
        />
      </Row>
    </Rows>
  );
}
