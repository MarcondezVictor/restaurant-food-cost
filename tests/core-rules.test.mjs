import assert from "node:assert/strict";
import test from "node:test";
import {
  alreadyMemberMessage,
  CANCEL_OFFLINE_MESSAGE,
  cancelledMessage,
  CANNOT_CANCEL_MESSAGE,
  checkCode,
  checkEmail,
  checkInviteRef,
  formatDateTime,
  INVITE_NOT_FOUND,
  inviteErrorMessage,
  isMemberRole,
  isUuid,
  keepTypedAfterInvite,
  PENDING_INVITE_MESSAGE,
  RESTORE_MEMBER_MESSAGE,
  RESTORE_NOT_CANCELLED_MESSAGE,
  RESTORE_OFFLINE_MESSAGE,
  RESTORE_OWNER_MESSAGE,
  RESTORE_PENDING_MESSAGE,
  RESTORED_MESSAGE,
  restoreErrorMessage,
  restoreRefusal,
  rolesInviterCanGrant,
  youAre,
} from "../modules/core/rules.ts";

test("checkEmail normalizes and validates", () => {
  assert.deepEqual(checkEmail("  Dono@Restaurante-X.test "), {
    ok: true,
    value: "dono@restaurante-x.test",
  });
  assert.equal(checkEmail("").ok, false);
  assert.equal(checkEmail(undefined).ok, false);
  assert.equal(checkEmail("dono@restaurante").ok, false);
  assert.equal(checkEmail("dono restaurante@x.test").ok, false);
  assert.equal(checkEmail(`${"a".repeat(250)}@x.test`).ok, false);
});

test("checkCode accepts 6 digits, spaces ignored", () => {
  assert.deepEqual(checkCode("123 456"), { ok: true, value: "123456" });
  assert.equal(checkCode("12345").ok, false);
  assert.equal(checkCode("1234567").ok, false);
  assert.equal(checkCode("12a456").ok, false);
  assert.match(checkCode("1").message, /6 números/);
});

test("roles an inviter can grant mirror the database policy", () => {
  assert.deepEqual(rolesInviterCanGrant("owner"), [
    "owner",
    "admin",
    "manager",
    "chef",
  ]);
  assert.deepEqual(rolesInviterCanGrant("admin"), ["admin", "manager", "chef"]);
  assert.deepEqual(rolesInviterCanGrant("manager"), []);
  assert.deepEqual(rolesInviterCanGrant("chef"), []);
});

test("an e-mail that is already a member gets a message with the current role", () => {
  assert.equal(
    alreadyMemberMessage("manager"),
    "Esse e-mail já faz parte da equipe como gerente. O convite não muda o papel.",
  );
  // The database error from the trigger carries the role in `details`.
  assert.equal(
    inviteErrorMessage({
      code: "23505",
      message: "this e-mail is already a member of this company",
      details: "owner",
    }),
    "Esse e-mail já faz parte da equipe como dono. O convite não muda o papel.",
  );
});

test("invite database errors become messages that say what to do", () => {
  assert.equal(
    inviteErrorMessage({
      code: "23505",
      message:
        "a pending invite already exists for this e-mail in this company",
    }),
    PENDING_INVITE_MESSAGE,
  );
  assert.match(inviteErrorMessage({ code: "42501" }), /Só o dono convida/);
  assert.match(inviteErrorMessage({ code: "XX000" }), /tente de novo/);
});

test("labels and small checks", () => {
  assert.equal(youAre("owner"), "você é dono");
  assert.equal(youAre("admin"), "você é administrador");
  assert.equal(isMemberRole("chef"), true);
  assert.equal(isMemberRole("cook"), false);
  assert.equal(isUuid("aaaaaaaa-0000-0000-0000-000000000001"), true);
  assert.equal(isUuid("../etc"), false);
  assert.equal(formatDateTime("2026-11-28T17:05:00Z"), "28/11 às 14:05");
});

// --- cancelling an invite and its undo (#28) --------------------------------

const COMPANY = "e2e00000-0000-0000-0000-000000000004";
const INVITE = "e2e00000-0000-0000-0000-0000000000a1";

test("the cancel and undo argument keeps only the two ids, validated from scratch", () => {
  assert.deepEqual(checkInviteRef({ companyId: COMPANY, inviteId: INVITE }), {
    ok: true,
    value: { companyId: COMPANY, inviteId: INVITE },
  });
  // Anything else the client sends is dropped, never passed on.
  assert.deepEqual(
    checkInviteRef({
      companyId: COMPANY,
      inviteId: INVITE,
      email: "outra@restaurante-x.test",
      role: "owner",
    }),
    { ok: true, value: { companyId: COMPANY, inviteId: INVITE } },
  );
  for (const bad of [
    null,
    undefined,
    "texto",
    42,
    [],
    {},
    { companyId: COMPANY },
    { companyId: COMPANY, inviteId: "1; drop table invites" },
    { companyId: "../etc", inviteId: INVITE },
  ]) {
    assert.deepEqual(
      checkInviteRef(bad),
      { ok: false, message: INVITE_NOT_FOUND },
      JSON.stringify(bad),
    );
  }
});

test("an undo is refused, with what to do, unless the invite was cancelled and the caller may grant its role", () => {
  const cancelled = (role) => ({
    role,
    revoked_at: "2026-11-28T17:00:00Z",
    accepted_at: null,
  });
  assert.equal(restoreRefusal(cancelled("chef"), "owner"), null);
  assert.equal(restoreRefusal(cancelled("chef"), "admin"), null);
  assert.equal(restoreRefusal(cancelled("owner"), "owner"), null);
  assert.equal(
    restoreRefusal(cancelled("owner"), "admin"),
    RESTORE_OWNER_MESSAGE,
  );
  assert.equal(restoreRefusal(null, "owner"), INVITE_NOT_FOUND);
  assert.equal(
    restoreRefusal({ ...cancelled("chef"), role: "cook" }, "owner"),
    INVITE_NOT_FOUND,
  );
  assert.equal(
    restoreRefusal(
      { role: "chef", revoked_at: null, accepted_at: null },
      "owner",
    ),
    RESTORE_NOT_CANCELLED_MESSAGE,
  );
  assert.equal(
    restoreRefusal(
      { role: "chef", revoked_at: null, accepted_at: "2026-11-28T17:00:00Z" },
      "owner",
    ),
    RESTORE_MEMBER_MESSAGE,
  );
});

test("undo database errors become messages that say what to do", () => {
  // Same trigger as a new invite (invites_one_pending).
  assert.equal(
    restoreErrorMessage({
      code: "23505",
      message: "this e-mail is already a member of this company",
    }),
    RESTORE_MEMBER_MESSAGE,
  );
  assert.equal(
    restoreErrorMessage({
      code: "23505",
      message:
        "a pending invite already exists for this e-mail in this company",
    }),
    RESTORE_PENDING_MESSAGE,
  );
  assert.equal(restoreErrorMessage({ code: "42501" }), RESTORE_OWNER_MESSAGE);
  assert.match(restoreErrorMessage({ code: "XX000" }), /tente de novo/);
});

test("cancel and undo messages are in Portuguese and carry no error code", () => {
  assert.equal(
    cancelledMessage("chef@restaurante-x.test"),
    "Convite para chef@restaurante-x.test cancelado.",
  );
  assert.equal(RESTORED_MESSAGE, "Convite de volta.");
  assert.equal(
    RESTORE_PENDING_MESSAGE,
    "Esse e-mail já tem um convite pendente. Não precisa desfazer.",
  );
  assert.equal(RESTORE_MEMBER_MESSAGE, "Essa pessoa já entrou na empresa.");
  assert.equal(
    RESTORE_OWNER_MESSAGE,
    "Só o dono pode trazer de volta um convite de dono.",
  );
  assert.equal(
    CANCEL_OFFLINE_MESSAGE,
    "Não deu para cancelar agora. Confira a internet e tente de novo.",
  );
  assert.equal(
    RESTORE_OFFLINE_MESSAGE,
    "Não deu para desfazer agora. Confira a internet e veja se o convite voltou para a lista.",
  );
  assert.match(PENDING_INVITE_MESSAGE, /Cancele o antigo/);
  assert.match(CANNOT_CANCEL_MESSAGE, /não pode mais ser cancelado/);
  for (const message of [
    INVITE_NOT_FOUND,
    CANNOT_CANCEL_MESSAGE,
    RESTORE_NOT_CANCELLED_MESSAGE,
    restoreErrorMessage({ code: "XX000" }),
  ]) {
    assert.doesNotMatch(message, /\b\d{5}\b|revog|error/i, message);
  }
});

test("after an invite is created, the form keeps the next one the person already started typing", () => {
  const sent = "gerente@restaurante-x.test";
  // Field still holds what was sent: clear it.
  assert.equal(keepTypedAfterInvite(sent, sent), false);
  assert.equal(
    keepTypedAfterInvite(sent, " Gerente@Restaurante-X.test "),
    false,
  );
  // The person already typed the next one, or part of it: keep it.
  assert.equal(keepTypedAfterInvite(sent, "chef@restaurante-x.test"), true);
  assert.equal(keepTypedAfterInvite(sent, "ch"), true);
});
