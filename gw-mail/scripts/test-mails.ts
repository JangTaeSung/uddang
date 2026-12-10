import assert from "node:assert/strict";
import { GET as listMailsRoute, POST as saveMailsRoute } from "../api/mails";
import { DELETE as deleteMailRoute } from "../api/mails/[id]";
import { handleMail } from "../src/lib/mail-http";
import { insertMails, listMails, removeMail, setDeleted, setFlags } from "../src/lib/mails";
import { parseWhen } from "../src/lib/when";

async function main() {
const sample = {
  filename: "note.eml",
  subject: "주간 회의",
  fromName: "박서연",
  fromEmail: "seoyeon.park@example.com",
  date: "2026-12-08T00:30:00.000Z",
  dateRaw: "Tue, 08 Dec 2026 09:30:00 +0900",
  body: "이 문장은 텍스트 본문입니다.",
};

const browser = await handleMail(new Request("http://127.0.0.1/mails"), []);
assert.equal(browser.status, 200);
assert.equal(browser.headers.get("cache-control"), "private, no-store");
const empty = await browser.json();
assert.equal(empty.storage, "server");
assert.deepEqual(empty.mails, []);

const posted = await handleMail(new Request("http://127.0.0.1/mails", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ mails: [sample] }),
}));
assert.equal(posted.status, 200);
const saved = await posted.json();
assert.equal(saved.storage, "server");
assert.equal(saved.added.length, 1);
assert.equal(saved.added[0].subject, "주간 회의");
const mine = await listMails("user:dev", "production");
assert.equal(mine.length, 1);
assert.equal(mine[0].id, saved.added[0].id);

const addedA = await insertMails("user-a", "production", [sample]);
assert.equal(addedA.added.length, 1);
assert.equal(addedA.duplicates, 0);
assert.equal(addedA.added[0].subject, "주간 회의");
assert.equal(addedA.added[0].handled, false);
assert.equal(addedA.added[0].replied, false);
assert.equal(addedA.added[0].held, false);
assert.equal(addedA.added[0].deletedAt, null);
assert.equal(addedA.added[0].fromName, "박서연");

const again = await insertMails("user-a", "production", [sample]);
assert.equal(again.added.length, 0);
assert.equal(again.duplicates, 1);

const sameHeaders = await insertMails("user-a", "production", [{ ...sample, body: "본문만 다른 같은 메일" }]);
assert.equal(sameHeaders.added.length, 0);
assert.equal(sameHeaders.duplicates, 1);

const reviveSource = { ...sample, subject: "삭제 후 복원", fromEmail: "revive@example.com" };
const parked = await insertMails("user-a", "production", [reviveSource]);
assert.equal(parked.added.length, 1);
assert.equal(parked.added[0].deletedAt, null);
const parkedId = parked.added[0].id;
assert.equal(await setDeleted("user-a", "production", parkedId, true), true);
const hidden = (await listMails("user-a", "production")).find((mail) => mail.id === parkedId);
assert.equal(typeof hidden?.deletedAt, "string");
const revived = await insertMails("user-a", "production", [reviveSource]);
assert.equal(revived.added.length, 1);
assert.equal(revived.duplicates, 0);
assert.equal(revived.added[0].id, parkedId);
assert.equal(revived.added[0].deletedAt, null);
const stillThere = await insertMails("user-a", "production", [reviveSource]);
assert.equal(stillThere.added.length, 0);
assert.equal(stillThere.duplicates, 1);
assert.equal(await removeMail("user-a", "production", parkedId), true);

assert.equal(parseWhen("2026-12-09 11:10").date, "2026-12-09T02:10:00.000Z");
assert.equal(parseWhen("2026-12-09 오전 11:10").date, "2026-12-09T02:10:00.000Z");
assert.equal(parseWhen("2026-12-08 오후 2:24:59").date, "2026-12-08T05:24:59.000Z");
assert.equal(parseWhen("Tuesday, December 8, 2026 2:28 PM").date, "2026-12-08T05:28:00.000Z");
assert.equal(parseWhen("Tue, 09 Dec 2026 11:10:00 +0900").date, "2026-12-09T02:10:00.000Z");
const corrected = await insertMails("user-clock", "production", [{
  ...sample,
  subject: "시각 보정",
  fromEmail: "clock@example.com",
  date: "2026-12-09T11:10:00.000Z",
  dateRaw: "2026-12-09 11:10",
}]);
assert.equal(corrected.added.length, 1);
assert.equal(corrected.added[0].date, "2026-12-09T02:10:00.000Z");
assert.equal(corrected.added[0].dateRaw, "2026-12-09 11:10");

const addedB = await insertMails("user-b", "production", [sample]);
assert.equal(addedB.added.length, 1);

const preview = await insertMails("user-a", "preview", [sample]);
assert.equal(preview.added.length, 1);

const listA = await listMails("user-a", "production");
const listB = await listMails("user-b", "production");
const listPreview = await listMails("user-a", "preview");
assert.equal(listA.length, 1);
assert.equal(listB.length, 1);
assert.equal(listPreview.length, 1);
assert.notEqual(listA[0].id, listB[0].id);
assert.notEqual(listA[0].id, listPreview[0].id);

const updated = await setFlags("user-a", "production", listA[0].id, true, true, true);
assert.equal(updated, true);
const missed = await setFlags("user-b", "production", listA[0].id, true, true, true);
assert.equal(missed, false);
const after = await listMails("user-a", "production");
const other = await listMails("user-b", "production");
assert.equal(after[0].handled, true);
assert.equal(after[0].replied, true);
assert.equal(after[0].held, true);
assert.equal(other[0].handled, false);
assert.equal(other[0].replied, false);
assert.equal(other[0].held, false);

const heldOnly = await handleMail(new Request("http://127.0.0.1/mails/" + saved.added[0].id, {
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ handled: false, replied: false, held: true }),
}), [saved.added[0].id]);
assert.equal(heldOnly.status, 200);
const heldBody = await heldOnly.json();
assert.equal(heldBody.held, true);
assert.equal(heldBody.handled, false);
const heldRow = (await listMails("user:dev", "production")).find((mail) => mail.id === saved.added[0].id);
assert.equal(heldRow?.held, true);
assert.equal(heldRow?.handled, false);
const missingHeld = await handleMail(new Request("http://127.0.0.1/mails/" + saved.added[0].id, {
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ handled: true, replied: false }),
}), [saved.added[0].id]);
assert.equal(missingHeld.status, 400);

const softDelete = await handleMail(new Request("http://127.0.0.1/mails/" + saved.added[0].id, {
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ deleted: true }),
}), [saved.added[0].id]);
assert.equal(softDelete.status, 200);
const softBody = await softDelete.json();
assert.equal(softBody.deleted, true);
assert.equal(softBody.storage, "server");
const softRow = (await listMails("user:dev", "production")).find((mail) => mail.id === saved.added[0].id);
assert.equal(typeof softRow?.deletedAt, "string");
const restored = await handleMail(new Request("http://127.0.0.1/mails/" + saved.added[0].id, {
  method: "PATCH",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ deleted: false }),
}), [saved.added[0].id]);
assert.equal(restored.status, 200);
const restoredBody = await restored.json();
assert.equal(restoredBody.deleted, false);
const restoredRow = (await listMails("user:dev", "production")).find((mail) => mail.id === saved.added[0].id);
assert.equal(restoredRow?.deletedAt, null);
assert.equal(restoredRow?.held, true);

const removedOther = await removeMail("user-b", "production", listA[0].id);
assert.equal(removedOther, false);
assert.equal((await listMails("user-a", "production")).length, 1);
const removed = await removeMail("user-a", "production", listA[0].id);
assert.equal(removed, true);
assert.equal((await listMails("user-a", "production")).length, 0);
assert.equal((await listMails("user-b", "production")).length, 1);
assert.equal((await listMails("user-a", "preview")).length, 1);
const againList = await handleMail(new Request("http://127.0.0.1/mails"), []);
const visible = await againList.json();
assert.equal(visible.storage, "server");
assert.equal(visible.mails.length, 1);
assert.equal(visible.mails[0].subject, "주간 회의");
assert.equal(visible.mails.some((mail: { id: string }) => mail.id === listB[0].id), false);

const foreignDelete = await handleMail(new Request("http://127.0.0.1/mails/" + listB[0].id, { method: "DELETE" }), [listB[0].id]);
assert.equal(foreignDelete.status, 404);
const foreignBody = await foreignDelete.json();
assert.equal(foreignBody.error, "missing");
assert.equal(typeof foreignBody.detail, "string");
assert.equal((await listMails("user-b", "production")).length, 1);
const badId = await handleMail(new Request("http://127.0.0.1/mails/not-a-uuid", { method: "DELETE" }), ["not-a-uuid"]);
assert.equal(badId.status, 400);
const ownId = visible.mails[0].id;
const ownDelete = await handleMail(new Request("http://127.0.0.1/mails/" + ownId, { method: "DELETE" }), [ownId]);
assert.equal(ownDelete.status, 200);
const ownBody = await ownDelete.json();
assert.equal(ownBody.storage, "server");
assert.equal(ownBody.id, ownId);
const afterDelete = await handleMail(new Request("http://127.0.0.1/mails"), []);
const afterBody = await afterDelete.json();
assert.equal(afterBody.mails.some((mail: { id: string }) => mail.id === ownId), false);
const repeatDelete = await handleMail(new Request("http://127.0.0.1/mails/" + ownId, { method: "DELETE" }), [ownId]);
assert.equal(repeatDelete.status, 404);

const listed = await listMailsRoute(new Request("http://127.0.0.1/api/mails"));
assert.equal(listed.status, 200);
const listedBody = await listed.json();
assert.equal(listedBody.storage, "server");

const savedRoute = await saveMailsRoute(new Request("http://127.0.0.1/api/mails", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ mails: [{ ...sample, subject: "함수로 저장" }] }),
}));
assert.equal(savedRoute.status, 200);

const bulk = Array.from({ length: 201 }, (_, i) => ({
  ...sample,
  subject: "대량 " + String(i).padStart(3, "0"),
  fromEmail: "bulk" + i + "@example.com",
  date: new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
  dateRaw: "",
}));
const bulkSaved = await insertMails("user-bulk", "production", bulk);
assert.equal(bulkSaved.added.length, 201);
const bulkList = await listMails("user-bulk", "production");
assert.equal(bulkList.length, 201);
assert.equal(bulkList.some((mail) => mail.subject === "대량 000"), true);
assert.equal(bulkList.some((mail) => mail.subject === "대량 200"), true);

process.env.CURSOR_APP_ID = "gw-mail";
const locked = await listMailsRoute(new Request("http://127.0.0.1/api/mails"));
assert.equal(locked.status, 401);
const lockedDelete = await deleteMailRoute(new Request("http://127.0.0.1/api/mails/00000000-0000-4000-8000-000000000000", { method: "DELETE" }));
assert.equal(lockedDelete.status, 401);

console.log("mail storage checks passed");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.name : "test failed");
  process.exit(1);
});
