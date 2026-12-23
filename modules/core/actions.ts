"use server";

// Server actions of the core module, in the AGENTS.md section 8 order:
// validate input, check session and role, write and confirm, revalidate,
// return a message in Portuguese.
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  MENU_COOKIE,
  MENU_COOKIE_OPTIONS,
  menuValue,
} from "@/components/ui/rules";
import { requireUser, SIGN_IN_PATH } from "@/lib/auth";
import { checkModule } from "@/lib/modules/guard";
import { createClient } from "@/lib/supabase/server";
import {
  alreadyMemberMessage,
  cancelledMessage,
  CANNOT_CANCEL_MESSAGE,
  checkCode,
  checkEmail,
  checkInviteRef,
  INVITE_NOT_FOUND,
  inviteErrorMessage,
  isMemberRole,
  isUuid,
  restoreErrorMessage,
  restoreRefusal,
  RESTORED_MESSAGE,
  rolesInviterCanGrant,
} from "./rules.ts";
import {
  ROLE_LABELS,
  type ActionResult,
  type CancelInviteResult,
} from "./types.ts";

const CODE_PATH = "/entrar/codigo";

// ---------------------------------------------------------------------------
// Sign-in (no session yet, so no role check)
// ---------------------------------------------------------------------------

export async function sendCode(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const typedEmail = String(formData.get("email") ?? "");
  const fields = { email: typedEmail };
  const email = checkEmail(typedEmail);
  if (!email.ok) return { status: "error", message: email.message, fields };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.value,
    options: { shouldCreateUser: true },
  });

  if (error) {
    if (error.status === 429) {
      return {
        status: "error",
        message:
          "Você pediu códigos demais em pouco tempo. Espere 1 minuto e peça de novo.",
        fields,
      };
    }
    return {
      status: "error",
      message:
        "Não deu para mandar o código agora. Confira a internet e tente de novo.",
      fields,
    };
  }

  redirect(`${CODE_PATH}?email=${encodeURIComponent(email.value)}`);
}

export async function verifyCode(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const email = checkEmail(formData.get("email"));
  if (!email.ok) return { status: "error", message: email.message };
  const code = checkCode(formData.get("code"));
  if (!code.ok) return { status: "error", message: code.message };

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email: email.value,
    token: code.value,
    type: "email",
  });

  if (error) {
    return {
      status: "error",
      message:
        "Código errado ou vencido. Use o código do último e-mail ou toque em “Mandar outro código”.",
    };
  }

  // Pending invites for this e-mail become memberships. If this fails, the
  // home tries again; the user still gets in.
  await acceptPendingInvites();

  redirect("/");
}

// Turns the signed-in user's pending invites into memberships. Returns how
// many were accepted (0 on failure: the caller just shows what exists).
export async function acceptPendingInvites(): Promise<number> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_my_invites");
  if (error || typeof data !== "number") return 0;
  return data;
}

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect(SIGN_IN_PATH);
}

// The side menu on the computer, collapsed or open (components/ui/SideMenu.tsx).
// Only a cookie of this browser, no data: the page answers by drawing the
// menu again. This path runs when the button is pressed before the page
// hydrates; after, the page writes the same cookie itself.
export async function setMenuCollapsed(formData: FormData): Promise<void> {
  const value = formData.get("collapsed");
  if (value !== "true" && value !== "false") return;
  await requireUser();
  (await cookies()).set(
    MENU_COOKIE,
    menuValue(value === "true"),
    MENU_COOKIE_OPTIONS,
  );
}

// ---------------------------------------------------------------------------
// Invites
// ---------------------------------------------------------------------------

export async function createInvite(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const companyId = formData.get("companyId");
  const role = formData.get("role");
  const typedEmail = String(formData.get("email") ?? "");
  const fields = { email: typedEmail, role: String(role ?? "") };
  const fail = (message: string, field?: "email" | "role"): ActionResult => ({
    status: "error",
    message,
    fields,
    field,
  });
  const email = checkEmail(typedEmail);
  if (!isUuid(companyId)) {
    return fail(
      "Empresa não encontrada. Volte à tela inicial e tente de novo.",
    );
  }
  if (!email.ok) return fail(email.message, "email");
  if (!isMemberRole(role)) {
    return fail("Escolha o papel da pessoa na lista.", "role");
  }

  const access = await checkModule("core.invites", companyId);
  if (!access.ok) return fail(access.result.message);

  // Who may grant which role stays a core rule (only an owner invites an owner).
  if (!rolesInviterCanGrant(access.membership.role).includes(role)) {
    return fail("Só o dono convida outro dono. Escolha outro papel.", "role");
  }

  const supabase = await createClient();

  // Ask first only to word the message; the database refuses it anyway.
  const { data: currentRole } = await supabase.rpc("member_role_for_email", {
    company_id: companyId,
    email: email.value,
  });
  if (isMemberRole(currentRole)) {
    return fail(alreadyMemberMessage(currentRole), "email");
  }

  const { data, error } = await supabase
    .from("invites")
    .insert({ company_id: companyId, email: email.value, role })
    .select("id");

  if (error) {
    // Pending or already a member: about the e-mail. Anything else: general.
    return fail(
      inviteErrorMessage(error),
      error.code === "23505" ? "email" : undefined,
    );
  }
  if (!data || data.length !== 1) {
    return fail(
      "O convite não foi salvo. Atualize a tela e confira a lista antes de tentar de novo.",
    );
  }

  revalidatePath(`/empresa/${companyId}/convites`);
  return {
    status: "ok",
    message: `Convite criado: ${email.value} como ${ROLE_LABELS[role]}. Agora mande o link de entrada para essa pessoa.`,
  };
}

// Cancels a pending invite ("revoke" in the database). Called from the
// screen with { companyId, inviteId }; the argument is unknown and validated
// from scratch. Returns the id of the cancelled row, which the undo needs.
export async function revokeInvite(
  input: unknown,
): Promise<CancelInviteResult> {
  const ref = checkInviteRef(input);
  if (!ref.ok) return { status: "error", message: ref.message };
  const { companyId, inviteId } = ref.value;

  const access = await checkModule("core.invites", companyId);
  if (!access.ok) return access.result;

  // RLS still decides the rest: only an owner cancels an owner invite.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invites")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", inviteId)
    .eq("company_id", companyId)
    .select("id, email");

  if (error) {
    return {
      status: "error",
      message:
        "Não deu para cancelar agora. Confira a internet e tente de novo.",
    };
  }
  if (!data || data.length !== 1) {
    return { status: "error", message: CANNOT_CANCEL_MESSAGE };
  }

  revalidatePath(`/empresa/${companyId}/convites`);
  return {
    status: "ok",
    message: cancelledMessage(data[0].email),
    inviteId: data[0].id,
    email: data[0].email,
  };
}

// Undo of a cancel (#28): inserts a NEW pending invite; the cancelled row
// keeps its revoked_at (the R2 policy keeps cancelling final).
//
// The argument is unknown and only its two ids are read. The e-mail and the
// role of the new invite come from the cancelled row read through RLS, never
// from the client, so a replayed request that adds another e-mail or
// role: "owner" changes nothing in what is written.
export async function restoreInvite(
  input: unknown,
): Promise<Exclude<ActionResult, { status: "idle" }>> {
  const ref = checkInviteRef(input);
  if (!ref.ok) return { status: "error", message: ref.message };
  const { companyId, inviteId } = ref.value;

  const access = await checkModule("core.invites", companyId);
  if (!access.ok) return access.result;

  const supabase = await createClient();
  const { data: rows, error: readError } = await supabase
    .from("invites")
    .select("email, role, revoked_at, accepted_at")
    .eq("id", inviteId)
    .eq("company_id", companyId);
  if (readError) {
    return { status: "error", message: restoreErrorMessage(readError) };
  }

  const row = rows?.[0] ?? null;
  const refusal = restoreRefusal(row, access.membership.role);
  if (refusal || !row) {
    return { status: "error", message: refusal ?? INVITE_NOT_FOUND };
  }

  // Same insert as a new invite: the policy (owner or admin, only an owner
  // for an owner invite) and the one-pending trigger decide again.
  const { data, error } = await supabase
    .from("invites")
    .insert({ company_id: companyId, email: row.email, role: row.role })
    .select("id");

  if (error) return { status: "error", message: restoreErrorMessage(error) };
  if (!data || data.length !== 1) {
    return {
      status: "error",
      message:
        "O convite não voltou. Atualize a tela e confira a lista antes de tentar de novo.",
    };
  }

  revalidatePath(`/empresa/${companyId}/convites`);
  return { status: "ok", message: RESTORED_MESSAGE };
}
