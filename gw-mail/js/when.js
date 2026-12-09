/* Shared mail clock: groupware text and RFC dates become one Seoul instant. */
(function (root) {
  "use strict";

  function parseWhen(raw) {
    var text = String(raw || "").replace(/\u00a0/g, " ").replace(/\u3000/g, " ").replace(/\s+/g, " ").trim();
    if (!text) return { date: null, dateRaw: "" };
    var date = zoned(text) || koreanMeridiem(text) || korean24(text) || outlook(text) || rfc(text);
    return { date: date, dateRaw: text };
  }

  function formatWhen(mail) {
    var ms = Date.parse(mail && mail.date ? mail.date : "");
    if (!Number.isNaN(ms)) {
      return new Intl.DateTimeFormat("ko-KR", {
        timeZone: "Asia/Seoul",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(ms));
    }
    return (mail && mail.dateRaw) || "날짜 없음";
  }

  function sortWhen(mail) {
    var ms = Date.parse(mail && mail.date ? mail.date : "");
    if (!Number.isNaN(ms)) return ms;
    return mail && mail.addedAt ? mail.addedAt : 0;
  }

  function hasZone(text) {
    return /(?:\bGMT\b|\bUTC\b|[+-]\d{2}:?\d{2}\b|\sZ$)/i.test(text);
  }

  function zoned(text) {
    if (!hasZone(text)) return null;
    return rfc(text);
  }

  function rfc(text) {
    var stripped = text.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    var ms = Date.parse(stripped);
    if (Number.isNaN(ms)) return null;
    return new Date(ms).toISOString();
  }

  function koreanMeridiem(text) {
    var match = text.match(/^(\d{4})-(\d{2})-(\d{2})\s+(오전|오후)\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!match) return null;
    return seoul(match[1], match[2], match[3], hour12(match[5], match[4]), match[6], match[7] || "0");
  }

  function korean24(text) {
    var match = text.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!match) return null;
    return seoul(match[1], match[2], match[3], match[4], match[5], match[6] || "0");
  }

  function outlook(text) {
    if (hasZone(text)) return null;
    var match = text.match(/^(?:[A-Za-z]+,\s*)?([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)$/i);
    if (!match) return null;
    var months = {
      january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
      july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
    };
    var month = months[match[1].toLowerCase()];
    if (!month) return null;
    return seoul(match[3], String(month), match[2], String(hour12(match[4], match[7])), match[5], match[6] || "0");
  }

  function hour12(hour, marker) {
    var value = parseInt(hour, 10) % 12;
    if (String(marker).toUpperCase() === "PM" || marker === "오후") value += 12;
    return value;
  }

  function seoul(year, month, day, hour, minute, second) {
    return new Date(Date.UTC(
      parseInt(year, 10),
      parseInt(month, 10) - 1,
      parseInt(day, 10),
      parseInt(hour, 10) - 9,
      parseInt(minute, 10),
      parseInt(second, 10),
    )).toISOString();
  }

  var api = { parseWhen: parseWhen, formatWhen: formatWhen, sortWhen: sortWhen };
  root.GwWhen = api;
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
