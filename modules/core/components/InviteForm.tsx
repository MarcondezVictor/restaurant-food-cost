"use client";

import { startTransition, useActionState, useState } from "react";
import { createInvite } from "../actions.ts";
import { keepTypedAfterInvite } from "../rules.ts";
import { IDLE, ROLE_LABELS, type MemberRole } from "../types.ts";
import { Button } from "@/components/ui/Button";
import { inputClass, Message } from "./ui.tsx";

// The fields are controlled and never remounted, so what the person types
// while an invite is still sending stays when its result arrives (#28,
// AGENTS.md 9.4). After a success, the fields are cleared only if they still
// hold the invite that was just sent.
export function InviteForm({
  companyId,
  roles,
}: {
  companyId: string;
  roles: MemberRole[];
}) {
  const [result, action, pending] = useActionState(createInvite, IDLE);
  const startRole: MemberRole = roles.includes("chef") ? "chef" : roles[0];
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<MemberRole>(startRole);
  // What was sent with the last submit, to compare when its result arrives.
  const [sent, setSent] = useState("");
  const [seenResult, setSeenResult] = useState(result);

  // A new result: adjust the fields during render (no effect, no remount).
  if (result !== seenResult) {
    setSeenResult(result);
    if (result.status === "ok" && !keepTypedAfterInvite(sent, email)) {
      setEmail("");
      setRole(startRole);
    }
  }

  // Both `action` and `onSubmit` are on the form, on purpose:
  // - Without JavaScript (before hydration on a slow connection), `action`
  //   keeps the progressive POST to the server action. Without it, the form
  //   would fall back to a native GET with the e-mail in the URL and create
  //   nothing.
  // - With JavaScript, `onSubmit` calls preventDefault, so React does not run
  //   the form action, and sends the same data in a transition. A form action
  //   that succeeds makes React reset the form to its HTML defaults, which
  //   unchecked the role picked while the previous invite was sending (found
  //   by the E2E, #28); a transition does not reset anything.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSent(email);
    startTransition(() => action(data));
  }

  return (
    <form action={action} onSubmit={submit} className="flex flex-col gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <label className="flex flex-col gap-2">
        <span>E-mail da pessoa</span>
        <input
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          required
          placeholder="nome@restaurante.com.br"
          className={inputClass}
        />
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2">Papel na equipe</legend>
        <div className="grid grid-cols-2 gap-2">
          {roles.map((option) => (
            <label
              key={option}
              className="flex min-h-tap items-center gap-2 rounded-control border border-border px-3 has-[:checked]:border-accent"
            >
              <input
                type="radio"
                name="role"
                value={option}
                checked={role === option}
                onChange={() => setRole(option)}
                className="size-5 accent-accent"
              />
              <span>{ROLE_LABELS[option]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Message result={result} />
      {/* useFormStatus does not see a transition, so the sending state comes
          from useActionState; Button's tap gate covers the moment between
          the first tap and the re-render (one tap, one request). */}
      <Button type="submit" loading={pending} loadingLabel="Salvando…">
        Criar convite
      </Button>
    </form>
  );
}
