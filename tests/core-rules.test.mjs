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
  assert.match(checkCode("1").message, /6 digits/);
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
    "This email is already on the team as manager. An invite does not change the role.",
  );
  // The database error from the trigger carries the role in `details`.
  assert.equal(
    inviteErrorMessage({
      code: "23505",
      message: "this e-mail is already a member of this company",
      details: "owner",
    }),
    "This email is already on the team as owner. An invite does not change the role.",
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
  assert.match(
    inviteErrorMessage({ code: "42501" }),
    /Only an owner invites an owner/,
  );
  assert.match(inviteErrorMessage({ code: "XX000" }), /try again/);
});

test("labels and small checks", () => {
  assert.equal(youAre("owner"), "you are an owner");
  assert.equal(youAre("admin"), "you are an admin");
  assert.equal(youAre("manager"), "you are a manager");
  assert.equal(youAre("chef"), "you are a chef");
  assert.equal(isMemberRole("chef"), true);
  assert.equal(isMemberRole("cook"), false);
  assert.equal(isUuid("aaaaaaaa-0000-0000-0000-000000000001"), true);
  assert.equal(isUuid("../etc"), false);
  assert.equal(formatDateTime("2026-11-28T17:05:00Z"), "28 Nov, 14:05");
  // Three letters for every month, the day with no zero, the hour in 24 h.
  assert.equal(formatDateTime("2026-09-05T03:05:00Z"), "5 Sep, 00:05");
  assert.equal(formatDateTime("2026-06-01T23:30:00Z"), "1 Jun, 20:30");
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
  assert.match(restoreErrorMessage({ code: "XX000" }), /try again/);
});

test("cancel and undo messages are plain and carry no error code", () => {
  assert.equal(
    cancelledMessage("chef@restaurante-x.test"),
    "Invite for chef@restaurante-x.test cancelled.",
  );
  assert.equal(RESTORED_MESSAGE, "Invite is back.");
  assert.equal(
    RESTORE_PENDING_MESSAGE,
    "This email already has an open invite. No need to undo.",
  );
  assert.equal(RESTORE_MEMBER_MESSAGE, "This person has already joined.");
  assert.equal(
    RESTORE_OWNER_MESSAGE,
    "Only an owner can bring back an owner invite.",
  );
  assert.equal(
    CANCEL_OFFLINE_MESSAGE,
    "Could not cancel. Check the internet and try again.",
  );
  assert.equal(
    RESTORE_OFFLINE_MESSAGE,
    "Could not undo. Check the internet and see if the invite is back in the list.",
  );
  assert.match(PENDING_INVITE_MESSAGE, /Cancel it in the list below/);
  assert.match(CANNOT_CANCEL_MESSAGE, /can no longer be cancelled/);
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
