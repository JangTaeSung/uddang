import { createHash, randomUUID } from "node:crypto";
import { sql } from "./db";
import type { PublicMail } from "./types";
import { parseWhen } from "./when";

const BATCH_LIMIT = 20;

export type MailStage = "production" | "preview";

export type IncomingMail = {
  filename: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  to: string;
  cc: string;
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
  to_line: string;
  cc_line: string;
  mail_date: Date | string | null;
  date_raw: string;
  body: string;
  preview: string;
  handled: boolean;
  replied: boolean;
  held: boolean;
  deleted_at: Date | string | null;
  created_at: Date | string;
};

const COLUMNS = `id, filename, subject, from_name, from_email, to_line, cc_line, mail_date, date_raw, body, preview, handled, replied, held, deleted_at, created_at`;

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
    `select ${COLUMNS} from mails where owner = $1 and stage = $2 order by created_at desc`,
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
  for (const source of mails) {
    const mail = withWhen(source);
    const preview = makePreview(mail.body);
    const key = contentKey(mail);
    const rows = await sql<MailRow>(
      `insert into mails (
         id, owner, stage, content_key, filename, subject, from_name, from_email,
         to_line, cc_line, mail_date, date_raw, body, preview, handled, replied, held
       ) values (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, false, false, false
       )
       on conflict (owner, stage, content_key) do update
         set deleted_at = null
         where mails.deleted_at is not null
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
        mail.to || "",
        mail.cc || "",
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
  held: boolean,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `update mails set handled = $4, replied = $5, held = $6
     where id = $1 and owner = $2 and stage = $3
     returning id`,
    [id, owner, stage, handled, replied, held],
  );
  return rows.length > 0;
}

export async function setDeleted(
  owner: string,
  stage: MailStage,
  id: string,
  deleted: boolean,
): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `update mails set deleted_at = case when $4 then now() else null end
     where id = $1 and owner = $2 and stage = $3
     returning id`,
    [id, owner, stage, deleted],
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
  const subject = clip(source.subject);
  const fromName = clip(source.fromName);
  const fromEmail = clip(source.fromEmail);
  const to = clip(source.to);
  const cc = clip(source.cc);
  const filename = clip(source.filename);
  const dateRaw = clip(source.dateRaw);
  const body = clip(source.body);
  if (!filename && !subject && !body) return null;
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
    to,
    cc,
    date,
    dateRaw,
    body,
  };
}

function clip(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\u0000/g, "").trim();
}

function withWhen(mail: IncomingMail): IncomingMail {
  const when = parseWhen(mail.dateRaw || mail.date || "");
  return {
    ...mail,
    date: when.date ?? mail.date,
    dateRaw: mail.dateRaw || when.dateRaw,
    to: mail.to || "",
    cc: mail.cc || "",
  };
}

function contentKey(mail: IncomingMail): string {
  const subject = mail.subject.replace(/\s+/g, " ").trim();
  const when = (mail.date || mail.dateRaw || "").trim();
  const sender = (mail.fromEmail || mail.fromName).trim().toLowerCase();
  return createHash("sha256").update([subject, when, sender].join("\u0001")).digest("hex");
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
    to: row.to_line || "",
    cc: row.cc_line || "",
    date: iso(row.mail_date),
    dateRaw: row.date_raw || "",
    body: row.body,
    preview: row.preview,
    handled: row.handled === true,
    replied: row.replied === true,
    held: row.held === true,
    deletedAt: iso(row.deleted_at),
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
