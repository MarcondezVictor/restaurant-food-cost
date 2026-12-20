// The two friendly refusal pages of the module guard. They show no data of
// the company: not its name, not who belongs to it.
import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { ACCESS_MESSAGES } from "./access.ts";

export function NotMemberPage() {
  return (
    <Screen title="Empresa não encontrada">
      <p>{ACCESS_MESSAGES["not-member"]}</p>
      <BottomBar>
        <ButtonLink href="/">Voltar para o início</ButtonLink>
      </BottomBar>
    </Screen>
  );
}

export function WrongRolePage({ companyId }: { companyId: string }) {
  return (
    <Screen title="Tela sem acesso">
      <p>{ACCESS_MESSAGES["wrong-role"]}</p>
      <BottomBar>
        <ButtonLink href={`/empresa/${companyId}`}>
          Voltar para o início
        </ButtonLink>
      </BottomBar>
    </Screen>
  );
}
