export function parseWhen(raw: string | null | undefined): { date: string | null; dateRaw: string } {
  const text = String(raw || "").replace(/\u00a0/g, " ").replace(/\u3000/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return { date: null, dateRaw: "" };
  const date = zoned(text) || koreanMeridiem(text) || korean24(text) || outlook(text) || rfc(text);
  return { date, dateRaw: text };
}

function hasZone(text: string): boolean {
  return /(?:\bGMT\b|\bUTC\b|[+-]\d{2}:?\d{2}\b|\sZ$)/i.test(text);
}

function zoned(text: string): string | null {
  if (!hasZone(text)) return null;
  return rfc(text);
}

function rfc(text: string): string | null {
  const stripped = text.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const ms = Date.parse(stripped);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

function koreanMeridiem(text: string): string | null {
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})\s+(오전|오후)\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  return seoul(match[1], match[2], match[3], String(hour12(match[5], match[4])), match[6], match[7] || "0");
}

function korean24(text: string): string | null {
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  return seoul(match[1], match[2], match[3], match[4], match[5], match[6] || "0");
}

function outlook(text: string): string | null {
  if (hasZone(text)) return null;
  const match = text.match(/^(?:[A-Za-z]+,\s*)?([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
  if (!match) return null;
  const months: Record<string, number> = {
    january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
    july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
  };
  const month = months[match[1].toLowerCase()];
  if (!month) return null;
  return seoul(match[3], String(month), match[2], String(hour12(match[4], match[7])), match[5], match[6] || "0");
}

function hour12(hour: string, marker: string): number {
  let value = parseInt(hour, 10) % 12;
  if (marker.toUpperCase() === "PM" || marker === "오후") value += 12;
  return value;
}

function seoul(year: string, month: string, day: string, hour: string, minute: string, second: string): string {
  return new Date(Date.UTC(
    parseInt(year, 10),
    parseInt(month, 10) - 1,
    parseInt(day, 10),
    parseInt(hour, 10) - 9,
    parseInt(minute, 10),
    parseInt(second, 10),
  )).toISOString();
}
