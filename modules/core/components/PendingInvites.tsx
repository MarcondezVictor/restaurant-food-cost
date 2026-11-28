"use client";

// Pending invites. Cancelling is one tap, with no confirmation, because the
// toast offers "Desfazer" (AGENTS.md 9.3 and 9.4; a Dialog is only for what
// has no undo). The undo sends only the two ids; the server rebuilds the
// invite from the cancelled row (#28).
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { restoreInvite, revokeInvite } from "../actions.ts";
import {
  CANCEL_OFFLINE_MESSAGE,
  formatDateTime,
  RESTORE_OFFLINE_MESSAGE,
} from "../rules.ts";
import { ROLE_LABELS, type PendingInvite } from "../types.ts";
import { secondaryButtonClass } from "./ui.tsx";

export function PendingInvites({
  companyId,
  invites,
}: {
  companyId: string;
  invites: (PendingInvite & { shareHref: string })[];
}) {
  const toast = useToast();

  async function undo(inviteId: string) {
    let result;
    try {
      result = await restoreInvite({ companyId, inviteId });
    } catch {
      // The call failed on the way: the server may or may not have it.
      toast({ tone: "danger", message: RESTORE_OFFLINE_MESSAGE });
      return;
    }
    toast(
      result.status === "ok"
        ? { message: result.message }
        : { tone: "danger", message: result.message },
    );
  }

  async function cancel(inviteId: string) {
    let result;
    try {
      result = await revokeInvite({ companyId, inviteId });
    } catch {
      toast({ tone: "danger", message: CANCEL_OFFLINE_MESSAGE });
      return;
    }
    if (result.status === "ok") {
      toast({
        message: result.message,
        undo: () => void undo(result.inviteId),
      });
    } else {
      toast({ tone: "danger", message: result.message });
    }
  }

  if (invites.length === 0) {
    return <p className="text-muted">Nenhum convite esperando resposta.</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {invites.map((invite) => (
        <li
          key={invite.id}
          className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
        >
          <div>
            <p className="font-semibold break-all">{invite.email}</p>
            <p className="text-muted">
              {ROLE_LABELS[invite.role]} · vale até{" "}
              {formatDateTime(invite.expiresAt)}
            </p>
          </div>
          <a
            href={invite.shareHref}
            target="_blank"
            rel="noreferrer"
            className={secondaryButtonClass}
          >
            Mandar link pelo WhatsApp
          </a>
          <Button
            variant="secondary"
            loadingLabel="Cancelando…"
            onClick={() => cancel(invite.id)}
          >
            Cancelar convite
          </Button>
        </li>
      ))}
    </ul>
  );
}
