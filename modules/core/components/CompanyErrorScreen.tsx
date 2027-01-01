"use client";

// The screen shown when a company screen fails. It says what to do in
// Portuguese and offers "Try again". It takes only reset, never the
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
    <Screen title="This page did not open">
      <p>
        Check the internet and tap “Try again”. If it still fails, go back home
        and open the page again.
      </p>
      <TextLink href="/">Back to home</TextLink>
      <BottomBar>
        <Button onClick={reset}>Try again</Button>
      </BottomBar>
    </Screen>
  );
}
