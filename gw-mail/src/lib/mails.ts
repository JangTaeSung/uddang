import { createHash, randomUUID } from "node:crypto";
import { sql } from "./db";
import type { PublicMail } from "./types";

const BODY_LIMIT = 400000;
const BATCH_LIMIT = 20;

export type MailStage = "production" | "preview";

export type IncomingMail = {
  filename: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  date: string | null;
  dateRaw: string;
  body: string;
};

type MailRow = {
  id: string;
  filename: string;
  subject: string;
  from_name: string;
  from_email: string;
  mail_date: Date | string | null;
  date_raw: string;
  body: string;
  preview: string;
  handled: boolean;
  replied: boolean;
  created_at: Date | string;
};

const COLUMNS = `id, filename, subject, from_name, from_email, mail_date, date_raw, body, preview, handled, replied, created_at`;

export function parseBatch(payload: unknown): IncomingMail[] | null {
  if (!payload || typeof payload !== "object") return null;
  const mails = (payload as { mails?: unknown }).mails;
  if (!Array.isArray(mails) || mails.length === 0 || mails.length > BATCH_LIMIT) return null;
  const parsed: IncomingMail[] = [];
  for (const item of mails) {
    const mail = parseOne(item);
    if (!mail) return null;
    parsed.push(mail);
  }
  return parsed;
}

export async function listMails(owner: string, stage: MailStage): Promise<PublicMail[]> {
  const rows = await sql<MailRow>(
    `select ${COLUMNS} from mails where owner = $1 and stage = $2 order by created_at desc limit 200`,
    [owner, stage],
  );
  return rows.map(toPublic);
}

export async function insertMails(
  owner: string,
  stage: MailStage,
  mails: IncomingMail[],
): Promise<{ added: PublicMail[]; duplicates: number }> {
  const added: PublicMail[] = [];
  let duplicates = 0;
  for (const mail of mails) {
    const preview = makePreview(mail.body);
    const key = contentKey(mail);
    const rows = await sql<MailRow>(
      `insert into mails (
         id, owner, stage, content_key, filename, subject, from_name, from_email,
         mail_date, date_raw, body, preview, handled, replied
       ) values (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, false, false
       )
       on conflict (owner, stage, content_key) do nothing
       returning ${COLUMNS}`,
      [
        randomUUID(),
        owner,
        stage,
        key,
        mail.filename,
        mail.subject,
        mail.fromName,
        mail.fromEmail,
        mail.date,
        mail.dateRaw,
        mail.body,
        preview,
      ],
    );
    if (!rows.length) duplicates += 1;
    else added.push(toPublic(rows[0]));
  }
  return { added, duplicates };
}

export async function setFlags(
  owner: string,
  stage: MailStage,
  id: string,
  handled: boolean,
  replied: boolean,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `update mails set handled = $4, replied = $5
     where id = $1 and owner = $2 and stage = $3
     returning id`,
    [id, owner, stage, handled, replied],
  );
  return rows.length > 0;
}

export async function removeMail(owner: string, stage: MailStage, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `delete from mails where id = $1 and owner = $2 and stage = $3 returning id`,
    [id, owner, stage],
  );
  return rows.length > 0;
}

function parseOne(item: unknown): IncomingMail | null {
  if (!item || typeof item !== "object") return null;
  const source = item as Record<string, unknown>;
  const subject = clip(source.subject, 1000);
  const fromName = clip(source.fromName, 1000);
  const fromEmail = clip(source.fromEmail, 1000);
  const filename = clip(source.filename, 300);
  const dateRaw = clip(source.dateRaw, 200);
  const body = clip(source.body, BODY_LIMIT);
  if (subject === null || fromName === null || fromEmail === null || filename === null || dateRaw === null || body === null) {
    return null;
  }
  if (!subject && !fromName && !body) return null;
  let date: string | null = null;
  if (source.date !== null && source.date !== undefined && source.date !== "") {
    if (typeof source.date !== "string") return null;
    const ms = Date.parse(source.date);
    if (Number.isNaN(ms)) return null;
    date = new Date(ms).toISOString();
  }
  return {
    filename,
    subject: subject || "(제목 없음)",
    fromName: fromName || "보낸 사람 없음",
    fromEmail,
    date,
    dateRaw,
    body,
  };
}

function clip(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\u0000/g, "");
  if (clean.length > max) return null;
  return clean.trim();
}

function contentKey(mail: IncomingMail): string {
  return createHash("sha256")
    .update([mail.subject, mail.fromName, mail.fromEmail, mail.date || mail.dateRaw, mail.body].join("\u0001"))
    .digest("hex");
}

function makePreview(body: string): string {
  const flat = body.replace(/\s+/g, " ").trim();
  if (!flat) return "내용 없음";
  if (flat.length <= 90) return flat;
  return flat.slice(0, 90).trimEnd() + "…";
}

function toPublic(row: MailRow): PublicMail {
  return {
    id: String(row.id),
    filename: row.filename,
    subject: row.subject,
    fromName: row.from_name,
    fromEmail: row.from_email,
    date: iso(row.mail_date),
    dateRaw: row.date_raw || "",
    body: row.body,
    preview: row.preview,
    handled: row.handled === true,
    replied: row.replied === true,
    addedAt: timeMs(row.created_at),
  };
}

function iso(value: Date | string | null): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function timeMs(value: Date | string): number {
  if (value instanceof Date) return value.getTime();
  const ms = Date.parse(String(value));
  return Number.isNaN(ms) ? 0 : ms;
}
