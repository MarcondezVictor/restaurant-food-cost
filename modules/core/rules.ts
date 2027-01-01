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
      message: "Type the email, for example name@restaurant.com.",
    };
  }
  const email = normalizeEmail(raw);
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return {
      ok: false,
      message:
        "This email looks incomplete. Check it has an @ and an ending, like name@restaurant.com.",
    };
  }
  return { ok: true, value: email };
}

export function checkCode(raw: unknown): Check<string> {
  const code = typeof raw === "string" ? raw.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(code)) {
    return {
      ok: false,
      message: "The code has 6 digits. Check the email and type it again.",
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
  const label = ROLE_LABELS[role];
  return `you are ${/^[aeiou]/.test(label) ? "an" : "a"} ${label}`;
}

export function alreadyMemberMessage(role: MemberRole): string {
  return `This email is already on the team as ${ROLE_LABELS[role]}. An invite does not change the role.`;
}

export const PENDING_INVITE_MESSAGE =
  "This email already has an open invite. Cancel it in the list below to send a new one.";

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
        : "This email is already on the team. An invite does not change the role.";
    }
    return PENDING_INVITE_MESSAGE;
  }
  if (error.code === "42501") {
    return "You cannot send this invite. Only an owner invites an owner; managers and chefs do not invite.";
  }
  return "The invite was not saved. Check the internet and try again.";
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
  "Invite not found. Refresh the page and try again.";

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
  return `Invite for ${email} cancelled.`;
}

export const CANNOT_CANCEL_MESSAGE =
  "This invite can no longer be cancelled: it was accepted, already cancelled, or it is for an owner and only an owner cancels it.";

// When the call itself fails on the way (no internet): the action never
// answered, so the screen says what to check (AGENTS.md 9.5).
export const CANCEL_OFFLINE_MESSAGE =
  "Could not cancel. Check the internet and try again.";
export const RESTORE_OFFLINE_MESSAGE =
  "Could not undo. Check the internet and see if the invite is back in the list.";

export const RESTORED_MESSAGE = "Invite is back.";
export const RESTORE_PENDING_MESSAGE =
  "This email already has an open invite. No need to undo.";
export const RESTORE_MEMBER_MESSAGE = "This person has already joined.";
export const RESTORE_OWNER_MESSAGE =
  "Only an owner can bring back an owner invite.";
export const RESTORE_NOT_CANCELLED_MESSAGE =
  "This invite was not cancelled. No need to undo.";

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
  return "Could not bring the invite back. Check the internet and try again.";
}

// Three letters, always ("Sep", never "Sept").
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

// "28 Nov, 14:05", in São Paulo time (docs/glossary.md).
export function formatDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  const month = MONTHS[Number(get("month")) - 1];
  return `${get("day")} ${month}, ${get("hour")}:${get("minute")}`;
}

export function inviteShareText(params: {
  companyName: string;
  email: string;
  signInUrl: string;
}): string {
  return (
    `You are invited to the ${params.companyName} team on the food cost app. ` +
    `Sign in with the email ${params.email} at this link: ${params.signInUrl}`
  );
}
