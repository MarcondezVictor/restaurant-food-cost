"use client";

// One name to type and "Salvar".
import { useActionState, useEffect, useEffectEvent, useState } from "react";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { StatusLine } from "@/components/ui/StatusLine";
import { TextLink } from "@/components/ui/TextLink";
import type { NameResult } from "../types.ts";
import { OFFLINE } from "./useChange.ts";

type Saved = Extract<NameResult, { status: "ok" }>;

export function NameForm({
  action,
  fields,
  label,
  hint,
  start = "",
  capitalize = "sentences",
  onSaved,
}: {
  action: (before: unknown, form: unknown) => Promise<NameResult>;
  // What goes along with the name.
  fields: Record<string, string>;
  label: string;
  hint?: string;
  start?: string;
  capitalize?: "sentences" | "characters";
  onSaved: (saved: Saved) => void;
}) {
  // Before the page hydrates, the form posts to the action by itself and
  // `posted` has the answer. After that, onSubmit sends it: the name stays in
  // the field, and no internet is a message, not a broken page.
  const [posted, post] = useActionState<NameResult, FormData>(action, {
    status: "idle",
  });
  const [sent, setSent] = useState<NameResult>();
  const [pending, setPending] = useState(false);
  const result = sent ?? posted;
  const error = result.status === "error" ? result : undefined;
  const [name, setName] = useState(error?.typed ?? start);

  const saved = useEffectEvent(onSaved);
  useEffect(() => {
    if (result.status === "ok") saved(result);
  }, [result]);

  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setSent(
      await action(null, form).catch((): NameResult => ({
        status: "error",
        message: OFFLINE,
        typed: name,
      })),
    );
    setPending(false);
  }

  return (
    <form
      noValidate
      action={post}
      onSubmit={send}
      className="flex flex-1 flex-col gap-4"
    >
      {Object.entries(fields).map(([field, value]) => (
        <input key={field} type="hidden" name={field} value={value} />
      ))}
      <Field
        label={label}
        hint={hint}
        name="name"
        autoComplete="off"
        autoCapitalize={capitalize}
        autoFocus
        value={name}
        onChange={setName}
        error={error?.message}
      />
      {error?.link && (
        <TextLink href={error.link.href}>{error.link.label}</TextLink>
      )}
      <BottomBar>
        {/* Before hydration; after it, `onSaved` shows a toast. */}
        {!sent && posted.status === "ok" && (
          <StatusLine tone="ok">{posted.message}</StatusLine>
        )}
        <Button type="submit" loading={pending || sent?.status === "ok"}>
          Salvar
        </Button>
      </BottomBar>
    </form>
  );
}
