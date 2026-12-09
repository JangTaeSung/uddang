import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = dirname(fileURLToPath(import.meta.url));
require(join(root, "../js/paste.js"));
const parsePaste = globalThis.GwPaste.parsePaste;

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

const samplePath = "/cursor/stores/self/internal/paste-sample.txt";
if (existsSync(samplePath)) {
  const sample = parsePaste(readFileSync(samplePath, "utf8"));
  assert.equal(sample.subject, "RE: RE:RE: [외부]RE:[긴급] OTCS 자산관리대장 등록 오류 조치 요청 건");
  assert.equal(sample.fromName, "김현호(H.H. KIM, CISO(공장))");
  assert.equal(sample.fromEmail, "hhkim0831@s-oil.com");
  assert.equal(sample.to, "장태성 <tsjang@wezon.com>");
  assert.equal(sample.cc, "유영진(Y.J.Yoo) <yjyoo08@s-oil.com>");
  assert.equal(sample.dateRaw, "2026-12-09 11:10");
  assert.equal(sample.date, "2026-12-09T02:10:00.000Z");
  assert.equal(sample.body.startsWith("Classification: S-OIL: Company Use Only"), true);
  assert.equal(sample.body.includes("------------ Original Message ------------"), true);
  assert.equal(sample.body.includes("From: 장태성 <tsjang@wezon.com>"), true);
  assert.equal(sample.subject.startsWith("SOIL"), false);
}

console.log("paste parser checks passed");
