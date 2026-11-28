"use client";

import { useActionState, useState } from "react";
import { createInvite } from "../actions.ts";
import { keepTypedAfterInvite } from "../rules.ts";
import { IDLE, ROLE_LABELS, type MemberRole } from "../types.ts";
import { buttonClass, inputClass, Message } from "./ui.tsx";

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

  return (
    <form
      action={action}
      onSubmit={() => setSent(email)}
      className="flex flex-col gap-4"
    >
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
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Salvando…" : "Criar convite"}
      </button>
    </form>
  );
}
