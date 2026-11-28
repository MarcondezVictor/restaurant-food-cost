// Pure rules for the core module. No I/O; unit tested in tests/core-rules.test.mjs.
import { MEMBER_ROLES, ROLE_LABELS, type MemberRole } from "./types.ts";

type Check<T> = { ok: true; value: T } | { ok: false; message: string };

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function checkEmail(raw: unknown): Check<string> {
  if (typeof raw !== "string" || raw.trim() === "") {
    return {
      ok: false,
      message: "Digite o e-mail, por exemplo nome@restaurante.com.br.",
    };
  }
  const email = normalizeEmail(raw);
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return {
      ok: false,
      message:
        "Esse e-mail parece incompleto. Confira se tem @ e o final, como nome@restaurante.com.br.",
    };
  }
  return { ok: true, value: email };
}

export function checkCode(raw: unknown): Check<string> {
  const code = typeof raw === "string" ? raw.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(code)) {
    return {
      ok: false,
      message: "O código tem 6 números. Confira o e-mail e digite de novo.",
    };
  }
  return { ok: true, value: code };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(raw: unknown): raw is string {
  return typeof raw === "string" && UUID_PATTERN.test(raw);
}

export function isMemberRole(raw: unknown): raw is MemberRole {
  return (
    typeof raw === "string" && (MEMBER_ROLES as readonly string[]).includes(raw)
  );
}

// Roles a member can hand out. Only an owner invites an owner; manager and
// chef do not invite. Mirrors the invites insert policy.
export function rolesInviterCanGrant(inviter: MemberRole): MemberRole[] {
  if (inviter === "owner") return ["owner", "admin", "manager", "chef"];
  if (inviter === "admin") return ["admin", "manager", "chef"];
  return [];
}

export function canInvite(role: MemberRole): boolean {
  return rolesInviterCanGrant(role).length > 0;
}

export function youAre(role: MemberRole): string {
  return `você é ${ROLE_LABELS[role]}`;
}

export function alreadyMemberMessage(role: MemberRole): string {
  return `Esse e-mail já faz parte da equipe como ${ROLE_LABELS[role]}. O convite não muda o papel.`;
}

export const PENDING_INVITE_MESSAGE =
  "Já existe um convite pendente para esse e-mail. Cancele o antigo na lista abaixo para mandar outro.";

// Turns a database error from the invite insert into a message that says what
// to do. `code` and `message` come from PostgREST; `details` carries the
// current role when the e-mail is already a member.
export function inviteErrorMessage(error: {
  code?: string;
  message?: string;
  details?: string | null;
}): string {
  if (error.code === "23505") {
    if (error.message?.includes("already a member")) {
      return isMemberRole(error.details)
        ? alreadyMemberMessage(error.details)
        : "Esse e-mail já faz parte da equipe. O convite não muda o papel.";
    }
    return PENDING_INVITE_MESSAGE;
  }
  if (error.code === "42501") {
    return "Você não pode mandar esse convite. Só o dono convida outro dono; gerente e chef não convidam.";
  }
  return "Não deu para salvar o convite agora. Confira a internet e tente de novo.";
}

// After an invite is created, keep what is in the form when the person
// already started typing the next one while the first was sending (#28).
// Clear it only if the field still holds the e-mail that was sent.
export function keepTypedAfterInvite(sent: string, current: string): boolean {
  return normalizeEmail(current) !== normalizeEmail(sent);
}

// ---------------------------------------------------------------------------
// Cancelling an invite and its undo (#28)
// ---------------------------------------------------------------------------

export type InviteRef = { companyId: string; inviteId: string };

export const INVITE_NOT_FOUND =
  "Convite não encontrado. Atualize a tela e tente de novo.";

// The argument of the cancel and undo actions, validated from scratch. Only
// the two ids are read; anything else the client sends is ignored.
export function checkInviteRef(raw: unknown): Check<InviteRef> {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: INVITE_NOT_FOUND };
  }
  const { companyId, inviteId } = raw as Record<string, unknown>;
  if (!isUuid(companyId) || !isUuid(inviteId)) {
    return { ok: false, message: INVITE_NOT_FOUND };
  }
  return { ok: true, value: { companyId, inviteId } };
}

export function cancelledMessage(email: string): string {
  return `Convite para ${email} cancelado.`;
}

export const CANNOT_CANCEL_MESSAGE =
  "Esse convite não pode mais ser cancelado: já foi aceito, já foi cancelado, ou é de dono e só o dono cancela.";

// When the call itself fails on the way (no internet): the action never
// answered, so the screen says what to check (AGENTS.md 9.5).
export const CANCEL_OFFLINE_MESSAGE =
  "Não deu para cancelar agora. Confira a internet e tente de novo.";
export const RESTORE_OFFLINE_MESSAGE =
  "Não deu para desfazer agora. Confira a internet e veja se o convite voltou para a lista.";

export const RESTORED_MESSAGE = "Convite de volta.";
export const RESTORE_PENDING_MESSAGE =
  "Esse e-mail já tem um convite pendente. Não precisa desfazer.";
export const RESTORE_MEMBER_MESSAGE = "Essa pessoa já entrou na empresa.";
export const RESTORE_OWNER_MESSAGE =
  "Só o dono pode trazer de volta um convite de dono.";
export const RESTORE_NOT_CANCELLED_MESSAGE =
  "Esse convite não foi cancelado. Não precisa desfazer.";

// The cancelled invite as read through RLS (null when the caller cannot see
// it or it does not exist).
export type CancelledInviteRow = {
  role: string;
  revoked_at: string | null;
  accepted_at: string | null;
};

// Why an undo cannot happen, or null when it can. The database decides again
// on insert (policy and trigger); this only words the answer.
export function restoreRefusal(
  row: CancelledInviteRow | null,
  callerRole: MemberRole,
): string | null {
  if (!row || !isMemberRole(row.role)) return INVITE_NOT_FOUND;
  if (row.accepted_at !== null) return RESTORE_MEMBER_MESSAGE;
  if (row.revoked_at === null) return RESTORE_NOT_CANCELLED_MESSAGE;
  if (!rolesInviterCanGrant(callerRole).includes(row.role)) {
    return RESTORE_OWNER_MESSAGE;
  }
  return null;
}

// Turns a database error from the undo insert into a message that says what
// to do. Same trigger and policy as a new invite (inviteErrorMessage).
export function restoreErrorMessage(error: {
  code?: string;
  message?: string;
}): string {
  if (error.code === "23505") {
    return error.message?.includes("already a member")
      ? RESTORE_MEMBER_MESSAGE
      : RESTORE_PENDING_MESSAGE;
  }
  if (error.code === "42501") return RESTORE_OWNER_MESSAGE;
  return "Não deu para trazer o convite de volta agora. Confira a internet e tente de novo.";
}

// "28/11 às 14:05", in São Paulo time.
export function formatDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get("day")}/${get("month")} às ${get("hour")}:${get("minute")}`;
}

export function inviteShareText(params: {
  companyName: string;
  email: string;
  signInUrl: string;
}): string {
  return (
    `Você foi convidado para a equipe do ${params.companyName} no app de custo da comida. ` +
    `Entre com o e-mail ${params.email} neste link: ${params.signInUrl}`
  );
}
