// What to do now about the invoices, on the home of who can change them.
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { ToCheck } from "./ToCheck.tsx";

export function PurchasesToDo({
  companyId,
  toCheck,
}: {
  companyId: string;
  toCheck: number;
}) {
  const path = `/empresa/${companyId}/compras`;
  return (
    <Rows label="Invoices">
      {toCheck > 0 && (
        <Row href={`${path}?mostrar=conferir`} end={<ToCheck />}>
          <RowTitle
            title={`Check ${toCheck === 1 ? "1 invoice" : `${toCheck} invoices`}`}
            line="Something did not add up or has no answer"
          />
        </Row>
      )}
      <Row href={`${path}/lancar`}>
        <RowTitle title="Add invoice" line="What came today" />
      </Row>
    </Rows>
  );
}
