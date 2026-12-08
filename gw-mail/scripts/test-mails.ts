import assert from "node:assert/strict";
import { GET } from "../app/api/mails/route";
import { insertMails, listMails, removeMail, setFlags } from "../src/lib/mails";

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

const browser = await GET(new Request("http://127.0.0.1/api/mails"));
assert.equal(browser.status, 200);
assert.deepEqual(await browser.json(), { storage: "browser" });
assert.equal(browser.headers.get("cache-control"), "private, no-store");

const addedA = await insertMails("user-a", "production", [sample]);
assert.equal(addedA.added.length, 1);
assert.equal(addedA.duplicates, 0);
assert.equal(addedA.added[0].subject, "주간 회의");
assert.equal(addedA.added[0].handled, false);
assert.equal(addedA.added[0].fromName, "박서연");

const again = await insertMails("user-a", "production", [sample]);
assert.equal(again.added.length, 0);
assert.equal(again.duplicates, 1);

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

const updated = await setFlags("user-a", "production", listA[0].id, true, true);
assert.equal(updated, true);
const missed = await setFlags("user-b", "production", listA[0].id, true, true);
assert.equal(missed, false);
const after = await listMails("user-a", "production");
const other = await listMails("user-b", "production");
assert.equal(after[0].handled, true);
assert.equal(after[0].replied, true);
assert.equal(other[0].handled, false);
assert.equal(other[0].replied, false);

const removedOther = await removeMail("user-b", "production", listA[0].id);
assert.equal(removedOther, false);
assert.equal((await listMails("user-a", "production")).length, 1);
const removed = await removeMail("user-a", "production", listA[0].id);
assert.equal(removed, true);
assert.equal((await listMails("user-a", "production")).length, 0);
assert.equal((await listMails("user-b", "production")).length, 1);
assert.equal((await listMails("user-a", "preview")).length, 1);

console.log("mail storage checks passed");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.name : "test failed");
  process.exit(1);
});
