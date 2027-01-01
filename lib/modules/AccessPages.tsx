// The two friendly refusal pages of the module guard. They show no data of
// the company: not its name, not who belongs to it.
import { BottomBar } from "@/components/ui/BottomBar";
import { ButtonLink } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { ACCESS_MESSAGES } from "./access.ts";

export function NotMemberPage() {
  return (
    <Screen title="Company not found">
      <p>{ACCESS_MESSAGES["not-member"]}</p>
      <BottomBar>
        <ButtonLink href="/">Back to home</ButtonLink>
      </BottomBar>
    </Screen>
  );
}

export function WrongRolePage({ companyId }: { companyId: string }) {
  return (
    <Screen title="No access">
      <p>{ACCESS_MESSAGES["wrong-role"]}</p>
      <BottomBar>
        <ButtonLink href={`/empresa/${companyId}`}>Back to home</ButtonLink>
      </BottomBar>
    </Screen>
  );
}
