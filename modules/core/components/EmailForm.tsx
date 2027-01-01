"use client";

import { useActionState } from "react";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { sendCode } from "../actions.ts";
import { IDLE } from "../types.ts";

// A form with a server action: it also works before the page hydrates. The
// error goes under the field and says what to do.
export function EmailForm() {
  const [result, action] = useActionState(sendCode, IDLE);
  const error = result.status === "error" ? result : undefined;

  return (
    <form action={action} className="flex flex-1 flex-col gap-4">
      <Field
        // A new key after an error refills the field with what was typed.
        key={error?.fields?.email ?? ""}
        label="Your email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        required
        placeholder="name@restaurant.com"
        defaultValue={error?.fields?.email}
        error={error?.message}
      />
      <BottomBar>
        <Button type="submit" loadingLabel="Sending…">
          Send code
        </Button>
      </BottomBar>
    </form>
  );
}
