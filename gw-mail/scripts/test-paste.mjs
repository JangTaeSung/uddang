import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = dirname(fileURLToPath(import.meta.url));
require(join(root, "../js/when.js"));
require(join(root, "../js/paste.js"));
const parseEml = require(join(root, "../js/eml.js")).parseEml;
const parsePaste = globalThis.GwPaste.parsePaste;
const formatWhen = globalThis.GwWhen.formatWhen;
const sortWhen = globalThis.GwWhen.sortWhen;

const synthetic = [
  "\tSOIL OTCS",
  "",
  "RE: [외부] 자산 등록",
  "",
  "송신\t\t김현호(H.H. KIM) <hhkim@example.com>",
  "수신 \t장태성 <tsjang@example.com>",
  "참조\t유영진 <yjyoo@example.com>",
  "송신일\t2026-12-09 11:10",
  "",
  "안녕하세요.",
  "",
  "From: 장태성 <tsjang@example.com>",
  "Subject: RE: [외부] 자산 등록",
  "본문 끝",
].join("\n");

const parsed = parsePaste(synthetic);
assert.equal(parsed.subject, "RE: [외부] 자산 등록");
assert.equal(parsed.fromName, "김현호(H.H. KIM)");
assert.equal(parsed.fromEmail, "hhkim@example.com");
assert.equal(parsed.to, "장태성 <tsjang@example.com>");
assert.equal(parsed.cc, "유영진 <yjyoo@example.com>");
assert.equal(parsed.dateRaw, "2026-12-09 11:10");
assert.equal(parsed.date, "2026-12-09T02:10:00.000Z");
assert.equal(parsed.body.startsWith("안녕하세요."), true);
assert.equal(parsed.body.includes("From: 장태성"), true);
assert.equal(parsed.subject.includes("SOIL"), false);

const outlook = [
  "From: 장태성 <tsjang@example.com>",
  "Sent: Tuesday, December 8, 2026 2:28 PM",
  "To: 김현호 <hhkim@example.com>",
  "Cc: 유영진 <yjyoo@example.com>",
  "Subject: RE: 회의",
  "",
  "확인 부탁드립니다.",
].join("\n");
const english = parsePaste(outlook);
assert.equal(english.subject, "RE: 회의");
assert.equal(english.fromEmail, "tsjang@example.com");
assert.equal(english.date, "2026-12-08T05:28:00.000Z");
assert.equal(english.body, "확인 부탁드립니다.");
assert.equal(parsePaste("   "), null);
assert.equal(parsePaste("송신일 2026-12-08 오후 2:24:59\n\n본문").date, "2026-12-08T05:24:59.000Z");

const samplePath = "/cursor/stores/self/internal/paste-sample.txt";
assert.equal(existsSync(samplePath), true, "paste-sample.txt");
const sample = parsePaste(readFileSync(samplePath, "utf8"));
assert.equal(sample.subject, "RE: RE:RE: [외부]RE:[긴급] OTCS 자산관리대장 등록 오류 조치 요청 건");
assert.equal(sample.fromName, "김현호(H.H. KIM, CISO(공장))");
assert.equal(sample.fromEmail, "hhkim0831@s-oil.com");
assert.equal(sample.to, "장태성 <tsjang@wezon.com>");
assert.equal(sample.cc, "유영진(Y.J.Yoo) <yjyoo08@s-oil.com>");
assert.equal(sample.dateRaw, "2026-12-09 11:10");
assert.equal(sample.date, "2026-12-09T02:10:00.000Z");
assert.equal(formatWhen(sample), formatWhen({ date: "2026-12-09T02:10:00.000Z" }));
assert.equal(sortWhen(sample), Date.parse("2026-12-09T02:10:00.000Z"));
assert.equal(sample.body.startsWith("Classification: S-OIL: Company Use Only"), true);
assert.equal(sample.body.includes("------------ Original Message ------------"), true);
assert.equal(sample.body.includes("From: 장태성 <tsjang@wezon.com>"), true);
assert.equal(sample.subject.startsWith("SOIL"), false);

const rows = [["paste-sample", sample.date, formatWhen(sample), String(sortWhen(sample)), sample.cc]];
for (const name of ["meeting-utf8.eml", "quote-base64.eml", "schedule-euckr.eml", "visit-cp949.eml"]) {
  const bytes = readFileSync(join(root, "../fixtures", name));
  const eml = parseEml(bytes);
  const clocks = seoulClocks(eml.date);
  const pasted = {
    plain: parsePaste(`송신 보낸 사람 <from@example.com>\n송신일 ${clocks.plain}\n\n본문`),
    meridiem: parsePaste(`송신 보낸 사람 <from@example.com>\n송신일 ${clocks.meridiem}\n\n본문`),
    outlook: parsePaste(`From: 보낸 사람 <from@example.com>\nSent: ${clocks.outlook}\nSubject: ${eml.subject}\n\n본문`),
  };
  for (const [kind, mail] of Object.entries(pasted)) {
    assert.equal(mail.date, eml.date, `${name} ${kind}`);
    assert.equal(formatWhen(mail), formatWhen(eml), `${name} ${kind} display`);
    assert.equal(sortWhen(mail), sortWhen(eml), `${name} ${kind} sort`);
  }
  rows.push([name, eml.date, formatWhen(eml), String(sortWhen(eml)), eml.cc || ""]);
  rows.push([`${name} paste`, pasted.plain.date, formatWhen(pasted.plain), String(sortWhen(pasted.plain)), pasted.plain.cc || ""]);
}

const withCc = parseEml(new TextEncoder().encode("From: A <a@example.com>\r\nCc: B <b@example.com>, C <c@example.com>\r\nSubject: hi\r\nDate: Tue, 08 Dec 2026 09:30:00 +0900\r\n\r\nhello\r\n"));
assert.equal(withCc.cc, "B <b@example.com>, C <c@example.com>");
assert.equal(withCc.date, "2026-12-08T00:30:00.000Z");
rows.push(["cc-eml", withCc.date, formatWhen(withCc), String(sortWhen(withCc)), withCc.cc]);
rows.push(["paste-sample display", sample.date, formatWhen(sample), String(sortWhen(sample)), sample.cc]);

console.log(["label", "date", "display", "sort", "cc"].join("\t"));
for (const row of rows) console.log(row.join("\t"));
console.log("paste parser checks passed");

function seoulClocks(iso) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul",
    weekday: "long",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type) => parts.find((part) => part.type === type).value;
  const hour = Number(get("hour"));
  let hour12 = hour % 12;
  if (hour12 === 0) hour12 = 12;
  const marker = hour < 12 ? "오전" : "오후";
  const ampm = hour < 12 ? "AM" : "PM";
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return {
    plain: `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`,
    meridiem: `${get("year")}-${get("month")}-${get("day")} ${marker} ${hour12}:${get("minute")}`,
    outlook: `${get("weekday")}, ${months[Number(get("month")) - 1]} ${Number(get("day"))}, ${get("year")} ${hour12}:${get("minute")} ${ampm}`,
  };
}
