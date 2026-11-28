export const MEMBER_ROLES = ["owner", "admin", "manager", "chef"] as const;

export type MemberRole = (typeof MEMBER_ROLES)[number];

// What the user reads. Kitchen language, lower case to fit "você é dono".
export const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "dono",
  admin: "administrador",
  manager: "gerente",
  chef: "chef",
};

export type Membership = {
  companyId: string;
  companyName: string;
  role: MemberRole;
};

export type PendingInvite = {
  id: string;
  email: string;
  role: MemberRole;
  expiresAt: string;
};

// What every server action returns to the screen.
export type ActionResult =
  | { status: "idle" }
  | { status: "ok"; message: string }
  // fields: what the user typed, so the form comes back filled after an error.
  | {
      status: "error";
      message: string;
      fields?: Record<string, string>;
      // The form field the message belongs to, shown under it. Without it,
      // the message goes in the status line under the button.
      field?: string;
    };

export const IDLE: ActionResult = { status: "idle" };

// Cancelling an invite returns what the undo needs: the id of the cancelled
// row. The e-mail is for the toast only; the undo never sends it back.
export type CancelInviteResult =
  | { status: "ok"; message: string; inviteId: string; email: string }
  | { status: "error"; message: string };
