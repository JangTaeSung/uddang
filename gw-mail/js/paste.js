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
    var block = readKoreanBlock(lines, start);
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
      if (pattern.test(clean(lines[i]))) return i;
    }
    return -1;
  }

  function readKoreanBlock(lines, start) {
    var fields = {};
    var i = start;
    var end = start;
    while (i < lines.length) {
      var line = clean(lines[i]);
      if (!line || isChrome(line)) {
        var ahead = nextContent(lines, i);
        if (ahead < lines.length && isKoreanLabel(lines[ahead])) {
          i = ahead;
          continue;
        }
        end = i;
        break;
      }
      var match = line.match(KOREAN);
      if (!match) {
        end = i;
        break;
      }
      var value = collapse(match[2]);
      i += 1;
      if (!value) {
        var taken = takeAddresses(lines, i);
        if (taken.found) {
          value = taken.value;
          i = taken.index;
        } else {
          fields[match[1]] = "";
          end = i;
          var next = nextContent(lines, i);
          if (next < lines.length && isKoreanLabel(lines[next])) {
            i = next;
            continue;
          }
          break;
        }
      }
      fields[match[1]] = value;
      end = i;
    }
    return { fields: fields, end: end };
  }

  function takeAddresses(lines, start) {
    var parts = [];
    var i = start;
    while (i < lines.length) {
      var j = nextContent(lines, i);
      if (j >= lines.length) return { found: parts.length > 0, value: parts.join(", "), index: j };
      var line = clean(lines[j]);
      if (isKoreanLabel(line) || !looksLikeAddress(line)) {
        if (!parts.length) return { found: false, value: "", index: start };
        return { found: true, value: parts.join(", "), index: j };
      }
      parts.push(collapse(line));
      i = j + 1;
    }
    return { found: parts.length > 0, value: parts.join(", "), index: i };
  }

  function nextContent(lines, i) {
    var j = i;
    while (j < lines.length && (!clean(lines[j]) || isChrome(clean(lines[j])))) j += 1;
    return j;
  }

  function isKoreanLabel(line) {
    return KOREAN.test(clean(line));
  }

  function looksLikeAddress(line) {
    return /<[^<>]*@[^<>]*>/.test(line) || /^[^\s@]+@[^\s@]+$/.test(line);
  }

  function isChrome(line) {
    return clean(line).replace(/\s+/g, "") === "메모를입력해주세요.";
  }

  function clean(line) {
    return String(line || "").replace(/\u00a0/g, " ").replace(/\u3000/g, " ").trim();
  }

  function collapse(value) {
    return String(value || "").replace(/[ \t]+/g, " ").trim();
  }

  function readBlock(lines, start, pattern) {
    var fields = {};
    var end = start;
    for (var i = start; i < lines.length; i++) {
      var trimmed = clean(lines[i]);
      if (!trimmed) {
        var next = i + 1;
        while (next < lines.length && !clean(lines[next])) next += 1;
        if (next < lines.length && pattern.test(clean(lines[next]))) continue;
        end = i;
        break;
      }
      var match = trimmed.match(pattern);
      if (!match) {
        end = i;
        break;
      }
      fields[match[1]] = collapse(match[2]);
      end = i + 1;
    }
    return { fields: fields, end: end };
  }

  function subjectAbove(lines, start) {
    for (var i = start - 1; i >= 0; i--) {
      var line = clean(lines[i]);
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
    var i = end;
    while (i < lines.length && (!clean(lines[i]) || isChrome(clean(lines[i])))) i += 1;
    return lines.slice(i).join("\n").replace(/^\n+/, "").replace(/\s+$/, "");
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
      date: clock(when),
      dateRaw: when,
      to: to,
      cc: cc,
      body: body,
    };
  }

  function clock(raw) {
    if (root.GwWhen) return root.GwWhen.parseWhen(raw).date;
    return null;
  }

  root.GwPaste = { parsePaste: parsePaste };
})(typeof window !== "undefined" ? window : globalThis);
