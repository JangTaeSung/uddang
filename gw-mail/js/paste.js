(function (root) {
  "use strict";

  var KOREAN = /^(송신일|송신|수신|참조)\s*[:：]?\s*(.*)$/;
  var OUTLOOK = /^(from|sent|to|cc|subject)\s*:\s*(.*)$/i;

  function parsePaste(text) {
    var raw = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (!raw.trim()) return null;
    var lines = raw.split("\n");
    return parseKorean(lines) || parseOutlook(lines);
  }

  function parseKorean(lines) {
    var start = findLabel(lines, KOREAN);
    if (start < 0) return null;
    var block = readBlock(lines, start, KOREAN);
    if (!block.fields["송신"] && !block.fields["송신일"]) return null;
    var from = splitAddress(block.fields["송신"] || "");
    var dateRaw = block.fields["송신일"] || "";
    return mailResult(subjectAbove(lines, start), from, dateRaw, block.fields["수신"] || "", block.fields["참조"] || "", bodyAfter(lines, block.end));
  }

  function parseOutlook(lines) {
    var start = findLabel(lines, OUTLOOK);
    if (start < 0 || start > 30) return null;
    var block = readBlock(lines, start, OUTLOOK);
    var fields = {};
    Object.keys(block.fields).forEach(function (key) {
      fields[key.toLowerCase()] = block.fields[key];
    });
    if (!fields.from && !fields.subject) return null;
    var from = splitAddress(fields.from || "");
    return mailResult(fields.subject || "", from, fields.sent || "", fields.to || "", fields.cc || "", bodyAfter(lines, block.end));
  }

  function findLabel(lines, pattern) {
    for (var i = 0; i < lines.length; i++) {
      if (pattern.test(lines[i].trim())) return i;
    }
    return -1;
  }

  function readBlock(lines, start, pattern) {
    var fields = {};
    var end = start;
    for (var i = start; i < lines.length; i++) {
      var trimmed = lines[i].trim();
      if (!trimmed) {
        var next = i + 1;
        while (next < lines.length && !lines[next].trim()) next += 1;
        if (next < lines.length && pattern.test(lines[next].trim())) continue;
        end = i;
        break;
      }
      var match = trimmed.match(pattern);
      if (!match) {
        end = i;
        break;
      }
      fields[match[1]] = match[2].replace(/[ \t]+/g, " ").trim();
      end = i + 1;
    }
    return { fields: fields, end: end };
  }

  function subjectAbove(lines, start) {
    for (var i = start - 1; i >= 0; i--) {
      var line = lines[i].trim();
      if (!line || isSystemBanner(line)) continue;
      return line;
    }
    return "";
  }

  function isSystemBanner(line) {
    if (/[가-힣]|[:：\[\]]/.test(line)) return false;
    return line.length <= 48 && /^[A-Za-z0-9 ._()\-]+$/.test(line);
  }

  function bodyAfter(lines, end) {
    return lines.slice(end).join("\n").replace(/^\n+/, "").replace(/\s+$/, "");
  }

  function splitAddress(value) {
    var text = String(value || "").replace(/\s+/g, " ").trim();
    if (!text) return { name: "", email: "" };
    var emails = [];
    var re = /<([^<>]+)>/g;
    var match;
    while ((match = re.exec(text))) {
      if (match[1].trim()) emails.push(match[1].trim());
    }
    if (emails.length === 1) {
      var name = text.replace(/<[^<>]+>/g, " ").replace(/\s+/g, " ").trim();
      return { name: name || emails[0], email: emails[0] };
    }
    if (emails.length > 1) return { name: text, email: emails.join(", ") };
    return { name: text, email: "" };
  }

  function mailResult(subject, from, dateRaw, to, cc, body) {
    var when = String(dateRaw || "").trim();
    return {
      filename: "",
      subject: subject || "(제목 없음)",
      fromName: from.name || "보낸 사람 없음",
      fromEmail: from.email,
      date: isoSeoul(when),
      dateRaw: when,
      to: to,
      cc: cc,
      body: body,
    };
  }

  function isoSeoul(raw) {
    var text = String(raw || "").trim();
    if (!text) return null;
    var korean = text.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})/);
    if (korean) {
      return new Date(korean[1] + "-" + korean[2] + "-" + korean[3] + "T" + pad(korean[4]) + ":" + korean[5] + ":00+09:00").toISOString();
    }
    var months = {
      january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
      july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
    };
    var english = text.match(/([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (english && months[english[1].toLowerCase()] !== undefined) {
      var hour = parseInt(english[4], 10) % 12;
      if (english[6].toUpperCase() === "PM") hour += 12;
      return new Date(Date.UTC(
        parseInt(english[3], 10),
        months[english[1].toLowerCase()],
        parseInt(english[2], 10),
        hour - 9,
        parseInt(english[5], 10),
      )).toISOString();
    }
    var parsed = Date.parse(text);
    return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
  }

  function pad(value) {
    return value.length === 1 ? "0" + value : value;
  }

  root.GwPaste = { parsePaste: parsePaste };
})(typeof window !== "undefined" ? window : globalThis);
