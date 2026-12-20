"use client";

// The screen shown when a company screen fails. It says what to do in
// Portuguese and offers "Tentar de novo". It takes only reset, never the
// error: error.message and the digest are for the server logs, not for the
// person (AGENTS.md 9.5), and a message from the database could carry data
// that is not for this screen. Used by app/empresa/error.tsx and
// app/empresa/[companyId]/error.tsx.
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { TextLink } from "@/components/ui/TextLink";

export function CompanyErrorScreen({ reset }: { reset: () => void }) {
  return (
    <Screen title="Não deu para abrir esta tela">
      <p>
        Confira a internet e toque em “Tentar de novo”. Se continuar, volte para
        o início e abra a tela outra vez.
      </p>
      <TextLink href="/">Voltar para o início</TextLink>
      <BottomBar>
        <Button onClick={reset}>Tentar de novo</Button>
      </BottomBar>
    </Screen>
  );
}
