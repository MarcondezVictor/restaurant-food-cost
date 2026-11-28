"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { StatusLine } from "@/components/ui/StatusLine";
import { sendCode, verifyCode } from "../actions.ts";
import { IDLE } from "../types.ts";

// Two forms with server actions: both work before the page hydrates. A wrong
// code shows its message under the field; asking for another code shows the
// answer under its own button.
export function CodeForm({ email }: { email: string }) {
  const [result, action] = useActionState(verifyCode, IDLE);
  const [resendResult, resend] = useActionState(sendCode, IDLE);

  return (
    <div className="flex flex-col gap-6">
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="email" value={email} />
        <Field
          label="Código de 6 números"
          name="code"
          display="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={7}
          required
          autoFocus
          placeholder="123456"
          error={result.status === "error" ? result.message : undefined}
        />
        <Button type="submit" loadingLabel="Conferindo…">
          Entrar
        </Button>
      </form>

      <form action={resend} className="flex flex-col gap-2">
        <input type="hidden" name="email" value={email} />
        <Button type="submit" variant="secondary" loadingLabel="Mandando…">
          Mandar outro código
        </Button>
        {resendResult.status === "error" && (
          <StatusLine tone="danger">{resendResult.message}</StatusLine>
        )}
      </form>
    </div>
  );
}
