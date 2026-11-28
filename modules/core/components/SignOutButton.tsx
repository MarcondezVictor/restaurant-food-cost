import { Button } from "@/components/ui/Button";
import { signOut } from "../actions.ts";

// A form with a server action: it also works before the page hydrates.
export function SignOutButton() {
  return (
    <form action={signOut}>
      <Button type="submit" variant="secondary" loadingLabel="Saindo…">
        Sair
      </Button>
    </form>
  );
}
