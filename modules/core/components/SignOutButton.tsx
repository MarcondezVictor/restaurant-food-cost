import { Button } from "@/components/ui/Button";
import { signOut } from "../actions.ts";

// At the end of the screen: it is used now and then. A form with a server action: it also works before the page hydrates.
export function SignOutButton() {
  return (
    <form action={signOut} className="mt-auto self-center">
      <Button type="submit" variant="link" loadingLabel="Saindo…">
        Sair da conta
      </Button>
    </form>
  );
}
