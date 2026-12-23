// The count that is open, on the list of counts and on the home.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { openLine } from "../text.ts";
import type { ListedCount } from "../types.ts";

export function OpenCount({
  companyId,
  count,
  today,
  current = false,
}: {
  companyId: string;
  count: ListedCount;
  today: string;
  // Open beside the list of counts, on the computer.
  current?: boolean;
}) {
  return (
    <Rows label="Contagem aberta">
      <Row href={`/empresa/${companyId}/estoque/${count.id}`} current={current}>
        <RowTitle title="Contagem aberta" line={openLine(count, today)} />
      </Row>
    </Rows>
  );
}
