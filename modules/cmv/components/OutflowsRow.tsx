// The way to what left the stock without being sold, under the list of counts.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { OUTFLOWS } from "../text.ts";

export function OutflowsRow({ companyId }: { companyId: string }) {
  return (
    <Rows label="Not sold">
      <Row href={`/empresa/${companyId}/custo/lancamentos`}>
        <RowTitle
          title={OUTFLOWS}
          line="What left the stock and was not sold."
        />
      </Row>
    </Rows>
  );
}
