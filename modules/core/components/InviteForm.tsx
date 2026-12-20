"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { ChoiceList } from "@/components/ui/ChoiceList";
import { Field } from "@/components/ui/Field";
import { StatusLine } from "@/components/ui/StatusLine";
import { createInvite } from "../actions.ts";
import { keepTypedAfterInvite } from "../rules.ts";
import { IDLE, ROLE_LABELS, type MemberRole } from "../types.ts";

// The fields are controlled and never remounted, so what the person types
// while an invite is still sending stays when its result arrives (#28,
// AGENTS.md 9.4). After a success, the fields are cleared only if they still
// hold the invite that was just sent.
//
// The button is at the bottom of the screen, after the pending invites
// (`children`), so it names the form it sends.
export function InviteForm({
  companyId,
  roles,
  children,
}: {
  companyId: string;
  roles: MemberRole[];
  children: React.ReactNode;
}) {
  const [result, action, pending] = useActionState(createInvite, IDLE);
  const form = useId();
  const answer = useRef<HTMLDivElement>(null);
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

  // On a small screen the result could be behind the button.
  useEffect(() => {
    if (result.status !== "idle")
      answer.current?.scrollIntoView({ block: "nearest" });
  }, [result]);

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

  // Errors go under the field they are about; the rest under the button.
  const error = result.status === "error" ? result : undefined;
  const errorFor = (field: string) =>
    error?.field === field ? error.message : undefined;

  return (
    <>
      <form
        id={form}
        action={action}
        onSubmit={submit}
        className="flex flex-col gap-4"
      >
        <input type="hidden" name="companyId" value={companyId} />
        <Field
          label="E-mail da pessoa"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          required
          placeholder="nome@restaurante.com.br"
          value={email}
          onChange={setEmail}
          error={errorFor("email")}
        />
        <ChoiceList
          label="Papel na equipe"
          name="role"
          options={roles.map((option) => ({
            value: option,
            label: ROLE_LABELS[option],
          }))}
          value={role}
          onChange={(value) => setRole(value as MemberRole)}
          error={errorFor("role")}
        />
        <div ref={answer} className="empty:hidden">
          {result.status === "ok" && (
            <StatusLine tone="ok">{result.message}</StatusLine>
          )}
          {error && !error.field && (
            <StatusLine tone="danger">{error.message}</StatusLine>
          )}
        </div>
      </form>
      {children}
      <BottomBar>
        {/* useFormStatus does not see a transition, so the sending state comes
          from useActionState; Button's tap gate covers the moment between
          the first tap and the re-render (one tap, one request). */}
        <Button
          type="submit"
          form={form}
          loading={pending}
          loadingLabel="Criando convite…"
        >
          Criar convite
        </Button>
      </BottomBar>
    </>
  );
}
