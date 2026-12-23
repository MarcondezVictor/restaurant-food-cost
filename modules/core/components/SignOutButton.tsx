import { Button } from "@/components/ui/Button";
import { signOut } from "../actions.ts";

// At the end of the screen: it is used now and then. A form with a server action: it also works before the page hydrates.
// `phoneOnly`: inside a company, where the computer has it in the side menu.
export function SignOutButton({ phoneOnly = false }: { phoneOnly?: boolean }) {
  return (
    <form
      action={signOut}
      className={`mt-auto self-center${phoneOnly ? " lg:hidden" : ""}`}
    >
      <Button type="submit" variant="link" loadingLabel="Saindo…">
        Sair da conta
      </Button>
    </form>
  );
}
