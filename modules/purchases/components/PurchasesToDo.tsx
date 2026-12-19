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
    <Rows label="Notas">
      {toCheck > 0 && (
        <Row href={`${path}?mostrar=conferir`} end={<ToCheck />}>
          <RowTitle
            title={`Conferir ${toCheck === 1 ? "1 nota" : `${toCheck} notas`}`}
            line="Algo não bateu ou ficou sem resposta"
          />
        </Row>
      )}
      <Row href={`${path}/lancar`}>
        <RowTitle title="Lançar nota" line="O que chegou hoje" />
      </Row>
    </Rows>
  );
}
