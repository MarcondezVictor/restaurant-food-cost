"use client";

// When a company screen fails to render. It says what to do in Portuguese
// and offers "Tentar de novo". It never shows error.message or the digest:
// they are for the server logs, not for the person (AGENTS.md 9.5), and a
// message from the database could carry data that is not for this screen.
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";

export default function CompanyError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <Screen title="Não deu para abrir esta tela">
      <p>
        Confira a internet e toque em “Tentar de novo”. Se continuar, volte para
        o início e abra a tela outra vez.
      </p>
      <Button onClick={reset}>Tentar de novo</Button>
      <TextLink href="/">Voltar para o início</TextLink>
    </Screen>
  );
}
