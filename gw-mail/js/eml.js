/* Browser parser for groupware .eml: headers, MIME, and Korean charsets. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GwEml = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function asBytes(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    throw new Error("bytes required");
  }

  // Map each byte to U+0000–U+00FF. TextDecoder("iso-8859-1") is windows-1252
  // in browsers and rewrites 0x80–0x9F, which corrupts raw UTF-8 headers.
  function latin1(bytes) {
    var out = "";
    var size = 8192;
    for (var i = 0; i < bytes.length; i += size) {
      var end = Math.min(i + size, bytes.length);
      var chunk = new Array(end - i);
      for (var j = i; j < end; j++) chunk[j - i] = bytes[j];
      out += String.fromCharCode.apply(null, chunk);
    }
    return out;
  }

  function bytesFromAscii(text) {
    var out = new Uint8Array(text.length);
    for (var i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
    return out;
  }

  function indexOfBytes(haystack, needle, from) {
    var start = from || 0;
    if (!needle.length || haystack.length < needle.length) return -1;
    var end = haystack.length - needle.length;
    for (var i = start; i <= end; i++) {
      var ok = true;
      for (var j = 0; j < needle.length; j++) {
        if (haystack[i + j] !== needle[j]) {
          ok = false;
          break;
        }
      }
      if (ok) return i;
    }
    return -1;
  }

  function splitMessage(bytes) {
    for (var i = 0; i < bytes.length; i++) {
      if (
        i + 3 < bytes.length &&
        bytes[i] === 0x0d &&
        bytes[i + 1] === 0x0a &&
        bytes[i + 2] === 0x0d &&
        bytes[i + 3] === 0x0a
      ) {
        return {
          headerBytes: bytes.subarray(0, i),
          bodyBytes: bytes.subarray(i + 4),
        };
      }
      if (bytes[i] === 0x0a && bytes[i + 1] === 0x0a) {
        var headerEnd = i;
        if (headerEnd > 0 && bytes[headerEnd - 1] === 0x0d) headerEnd -= 1;
        return {
          headerBytes: bytes.subarray(0, headerEnd),
          bodyBytes: bytes.subarray(i + 2),
        };
      }
    }
    return { headerBytes: bytes, bodyBytes: new Uint8Array() };
  }

  function unfold(headerText) {
    return headerText.replace(/\r\n/g, "\n").replace(/\n([ \t])/g, "$1");
  }

  function parseHeaders(headerText) {
    var map = new Map();
    var lines = unfold(headerText).split("\n");
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (!line) continue;
      var idx = line.indexOf(":");
      if (idx <= 0) continue;
      var name = line.slice(0, idx).trim().toLowerCase();
      var value = line.slice(idx + 1).trim();
      if (!map.has(name)) map.set(name, value);
    }
    return map;
  }

  function parseContentType(header) {
    if (!header) return { mime: "text/plain", params: {} };
    var mimeMatch = header.match(/^([^;]+)/);
    var mime = (mimeMatch ? mimeMatch[1] : "text/plain").trim().toLowerCase();
    var params = {};
    var re = /;\s*([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|([^;\s]+))/g;
    var match;
    while ((match = re.exec(header))) {
      params[match[1].toLowerCase()] = match[2] !== undefined ? match[2] : match[3] || "";
    }
    return { mime: mime || "text/plain", params: params };
  }

  function normalizeCharset(charset) {
    if (!charset) return "";
    var label = String(charset).trim().toLowerCase().replace(/[_\s]+/g, "-");
    var aliases = {
      utf8: "utf-8",
      ascii: "utf-8",
      "us-ascii": "utf-8",
      "ansi-x3.4-1968": "utf-8",
      "ks-c-5601-1987": "euc-kr",
      "ks-c-5601": "euc-kr",
      ksc5601: "euc-kr",
      cseuckr: "euc-kr",
      euckr: "euc-kr",
      "x-euc-kr": "euc-kr",
      cp949: "euc-kr",
      ms949: "euc-kr",
      "windows-949": "euc-kr",
      "x-windows-949": "euc-kr",
      uhc: "euc-kr",
      korean: "euc-kr",
      "iso-2022-kr": "iso-2022-kr",
      csiso2022kr: "iso-2022-kr",
    };
    return aliases[label] || label;
  }

  function decodeCharset(bytes, charset) {
    var label = normalizeCharset(charset) || "utf-8";
    try {
      return new TextDecoder(label).decode(bytes);
    } catch (err) {
      try {
        return new TextDecoder("utf-8").decode(bytes);
      } catch (err2) {
        return latin1(bytes);
      }
    }
  }

  function decodeText(bytes, charset) {
    var cleaned = stripBom(bytes);
    if (charset) return decodeCharset(cleaned, charset);
    if (!cleaned.length) return "";
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(cleaned);
    } catch (err) {
      try {
        return new TextDecoder("euc-kr").decode(cleaned);
      } catch (err2) {
        return new TextDecoder("utf-8").decode(cleaned);
      }
    }
  }

  function stripBom(bytes) {
    if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      return bytes.subarray(3);
    }
    return bytes;
  }

  function isHexByte(value) {
    return (
      (value >= 0x30 && value <= 0x39) ||
      (value >= 0x41 && value <= 0x46) ||
      (value >= 0x61 && value <= 0x66)
    );
  }

  function decodeQuotedPrintable(bytes) {
    var out = [];
    for (var i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0x3d) {
        var n1 = bytes[i + 1];
        var n2 = bytes[i + 2];
        if (n1 === 0x0d && n2 === 0x0a) {
          i += 2;
          continue;
        }
        if (n1 === 0x0a || n1 === 0x0d) {
          i += 1;
          continue;
        }
        if (isHexByte(n1) && isHexByte(n2)) {
          out.push(parseInt(String.fromCharCode(n1, n2), 16));
          i += 2;
          continue;
        }
      }
      out.push(bytes[i]);
    }
    return Uint8Array.from(out);
  }

  function decodeBase64Bytes(bytes) {
    var text = latin1(bytes).replace(/[^A-Za-z0-9+/]/g, "");
    if (!text) return new Uint8Array();
    if (text.length % 4 === 1) text = text.slice(0, -1);
    while (text.length % 4 !== 0) text += "=";
    try {
      var binary = atob(text);
      var out = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i) & 0xff;
      return out;
    } catch (err) {
      return new Uint8Array();
    }
  }

  function decodeTransfer(bytes, encoding) {
    var cte = String(encoding || "7bit").toLowerCase().replace(/\s+/g, "");
    if (cte === "base64") return decodeBase64Bytes(bytes);
    if (cte === "quoted-printable") return decodeQuotedPrintable(bytes);
    return bytes;
  }

  function decodeQ(text) {
    var compact = text.replace(/[\r\n\t ]/g, "");
    var out = [];
    for (var i = 0; i < compact.length; i++) {
      var ch = compact[i];
      if (ch === "_") {
        out.push(0x20);
      } else if (
        ch === "=" &&
        /^[0-9A-Fa-f]{2}$/.test(compact.slice(i + 1, i + 3))
      ) {
        out.push(parseInt(compact.slice(i + 1, i + 3), 16));
        i += 2;
      } else {
        out.push(ch.charCodeAt(0) & 0xff);
      }
    }
    return Uint8Array.from(out);
  }

  function decodeLooseText(text) {
    if (!text || !/[^\u0000-\u007f]/.test(text)) return text || "";
    var bytes = bytesFromAscii(text);
    return decodeText(bytes, "");
  }

  function decodeOneWord(charset, encoding, text) {
    try {
      var bytes =
        String(encoding).toUpperCase() === "B"
          ? decodeBase64Bytes(bytesFromAscii(text.replace(/[\r\n\t ]/g, "")))
          : decodeQ(text);
      return decodeCharset(bytes, charset);
    } catch (err) {
      return "=?".concat(charset, "?", encoding, "?", text, "?=");
    }
  }

  function decodeHeaderWords(value) {
    var input = value || "";
    var re = /=\?([^?\s]+)\?([bBqQ])\?([^?]*)\?=/g;
    var out = "";
    var last = 0;
    var prevEncoded = false;
    var match;
    while ((match = re.exec(input))) {
      var gap = input.slice(last, match.index);
      if (prevEncoded && /^[\t \r\n]*$/.test(gap)) gap = "";
      else gap = decodeLooseText(gap);
      out += gap + decodeOneWord(match[1], match[2], match[3]);
      last = match.index + match[0].length;
      prevEncoded = true;
    }
    out += decodeLooseText(input.slice(last));
    return out.replace(/[\t \r\n]+/g, " ").trim();
  }

  function cleanHeaderLine(value) {
    return String(value || "")
      .replace(/[\u0000-\u001f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function unquote(name) {
    var text = String(name || "").trim();
    if (text.charAt(0) === '"' && text.charAt(text.length - 1) === '"' && text.length >= 2) {
      text = text.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\");
    }
    return text.trim();
  }

  function parseFrom(raw) {
    var value = cleanHeaderLine(raw);
    if (!value) return { name: "보낸 사람 없음", email: "" };
    var emails = [];
    var re = /<([^<>]+)>/g;
    var match;
    while ((match = re.exec(value))) {
      if (match[1].trim()) emails.push(match[1].trim());
    }
    if (emails.length === 1) {
      var name = unquote(value.replace(/<[^<>]+>/g, " "));
      return { name: name || emails[0], email: emails[0] };
    }
    if (emails.length > 1) return { name: value, email: emails.join(", ") };
    return { name: unquote(value) || "보낸 사람 없음", email: "" };
  }

  function parseDate(raw) {
    if (typeof globalThis !== "undefined" && globalThis.GwWhen) return globalThis.GwWhen.parseWhen(raw);
    var value = cleanHeaderLine(raw);
    if (!value) return { date: null, dateRaw: "" };
    var stripped = value.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    var ms = Date.parse(stripped);
    if (Number.isNaN(ms)) return { date: null, dateRaw: value };
    return { date: new Date(ms).toISOString(), dateRaw: value };
  }

  function findBoundaryHits(bodyBytes, boundary) {
    var needle = bytesFromAscii("--" + boundary);
    var hits = [];
    var from = 0;
    while (from <= bodyBytes.length - needle.length) {
      var at = indexOfBytes(bodyBytes, needle, from);
      if (at < 0) break;
      var atLineStart = at === 0 || bodyBytes[at - 1] === 0x0a;
      if (atLineStart) {
        var after = at + needle.length;
        var closing =
          after + 1 < bodyBytes.length &&
          bodyBytes[after] === 0x2d &&
          bodyBytes[after + 1] === 0x2d;
        hits.push({ at: at, after: after, closing: closing });
        if (closing) break;
      }
      from = at + 2;
    }
    return hits;
  }

  function splitMultipart(bodyBytes, boundary) {
    if (!boundary) return [];
    var hits = findBoundaryHits(bodyBytes, boundary);
    var parts = [];
    for (var i = 0; i < hits.length; i++) {
      if (hits[i].closing) break;
      var next = hits[i + 1];
      if (!next) break;
      var start = hits[i].after;
      while (start < bodyBytes.length && (bodyBytes[start] === 0x20 || bodyBytes[start] === 0x09)) {
        start += 1;
      }
      if (bodyBytes[start] === 0x0d && bodyBytes[start + 1] === 0x0a) start += 2;
      else if (bodyBytes[start] === 0x0a) start += 1;
      var end = next.at;
      if (end > start && bodyBytes[end - 1] === 0x0a) {
        end -= 1;
        if (end > start && bodyBytes[end - 1] === 0x0d) end -= 1;
      }
      if (end < start) end = start;
      parts.push(bodyBytes.subarray(start, end));
    }
    return parts;
  }

  function sniffHtmlCharset(bytes) {
    var head = latin1(bytes.subarray(0, Math.min(bytes.length, 4096)));
    var meta = head.match(/<meta[^>]*charset\s*=\s*["']?\s*([a-zA-Z0-9._-]+)/i);
    if (meta) return meta[1];
    var equiv = head.match(/content\s*=\s*["'][^"']*charset\s*=\s*([a-zA-Z0-9._-]+)/i);
    return equiv ? equiv[1] : "";
  }

  function decodeHtmlEntities(text) {
    var named = {
      amp: "&",
      lt: "<",
      gt: ">",
      quot: '"',
      apos: "'",
      nbsp: " ",
      hellip: "…",
      mdash: "—",
      ndash: "–",
      middot: "·",
      bull: "•",
      copy: "©",
      reg: "®",
      trade: "™",
      lsquo: "‘",
      rsquo: "’",
      ldquo: "“",
      rdquo: "”",
      laquo: "«",
      raquo: "»",
      times: "×",
    };
    return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, function (all, ent) {
      if (ent.charAt(0) === "#") {
        var code =
          ent.charAt(1) === "x" || ent.charAt(1) === "X"
            ? parseInt(ent.slice(2), 16)
            : parseInt(ent.slice(1), 10);
        if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return all;
        try {
          return String.fromCodePoint(code);
        } catch (err) {
          return all;
        }
      }
      var key = ent.toLowerCase();
      return Object.prototype.hasOwnProperty.call(named, key) ? named[key] : all;
    });
  }

  function htmlToText(html) {
    var text = String(html || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    text = text.replace(/<!--[\s\S]*?-->/g, "");
    text = text.replace(/<head[\s\S]*?<\/head>/gi, "");
    text = text.replace(/<style[\s\S]*?<\/style>/gi, "");
    text = text.replace(/<script[\s\S]*?<\/script>/gi, "");
    text = text.replace(/<br\s*\/?>/gi, "\n");
    text = text.replace(/<\/(p|h[1-6]|blockquote)>/gi, "\n\n");
    text = text.replace(/<\/td>/gi, "  ");
    text = text.replace(/<\/(div|tr|table|section|article|ul|ol|li)>/gi, "\n");
    text = text.replace(/<li(\s[^>]*)?>/gi, "• ");
    text = text.replace(/<[^>]+>/g, "");
    text = decodeHtmlEntities(text).replace(/\u00a0/g, " ");
    text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
    return text.trim();
  }

  function normalizePlain(text) {
    return String(text || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  function isAttachment(headers) {
    return /^\s*attachment\b/i.test(headers.get("content-disposition") || "");
  }

  function collect(bytes, depth, acc, includeAttachments) {
    if (depth > 8 || !bytes || !bytes.length) return;
    var split = splitMessage(bytes);
    var headers = parseHeaders(latin1(split.headerBytes));
    var contentType = parseContentType(headers.get("content-type") || "");
    var mime = contentType.mime;
    var cte = headers.get("content-transfer-encoding") || "7bit";

    if (mime.indexOf("multipart/") === 0) {
      var boundary = (contentType.params.boundary || "").trim();
      var parts = splitMultipart(split.bodyBytes, boundary);
      for (var i = 0; i < parts.length; i++) collect(parts[i], depth + 1, acc, includeAttachments);
      return;
    }

    if (mime === "message/rfc822") {
      collect(decodeTransfer(split.bodyBytes, cte), depth + 1, acc, includeAttachments);
      return;
    }

    if (!includeAttachments && isAttachment(headers)) return;

    var isHtml = mime === "text/html" || mime === "application/xhtml+xml";
    var isPlain = mime === "text/plain" || !headers.get("content-type");
    if (!isHtml && !isPlain) return;

    var decoded = decodeTransfer(split.bodyBytes, cte);
    var charset = contentType.params.charset || "";
    if (!charset && isHtml) charset = sniffHtmlCharset(decoded);
    var text = isHtml
      ? htmlToText(charset ? decodeCharset(stripBom(decoded), charset) : decodeText(decoded, ""))
      : normalizePlain(charset ? decodeCharset(stripBom(decoded), charset) : decodeText(decoded, ""));
    if (text) acc.push({ mime: isHtml ? "text/html" : "text/plain", text: text });
  }

  function chooseText(acc) {
    var plains = acc.filter(function (item) {
      return item.mime === "text/plain";
    });
    if (plains.length) {
      return plains
        .map(function (item) {
          return item.text;
        })
        .join("\n\n");
    }
    var htmls = acc.filter(function (item) {
      return item.mime === "text/html";
    });
    return htmls
      .map(function (item) {
        return item.text;
      })
      .join("\n\n");
  }

  function emptyResult() {
    return {
      subject: "(제목 없음)",
      fromName: "보낸 사람 없음",
      fromEmail: "",
      date: null,
      dateRaw: "",
      cc: "",
      body: "",
    };
  }

  function parseEml(input) {
    try {
      var bytes = asBytes(input);
      if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
        bytes = bytes.subarray(3);
      }
      var acc = [];
      collect(bytes, 0, acc, false);
      if (!acc.length) collect(bytes, 0, acc, true);
      var split = splitMessage(bytes);
      var headers = parseHeaders(latin1(split.headerBytes));
      var subject =
        cleanHeaderLine(decodeHeaderWords(headers.get("subject") || "")) || "(제목 없음)";
      var from = parseFrom(
        decodeHeaderWords(headers.get("from") || headers.get("sender") || "")
      );
      var date = parseDate(decodeHeaderWords(headers.get("date") || ""));
      var cc = cleanHeaderLine(decodeHeaderWords(headers.get("cc") || ""));
      return {
        subject: subject,
        fromName: from.name,
        fromEmail: from.email,
        date: date.date,
        dateRaw: date.dateRaw,
        cc: cc,
        body: chooseText(acc),
      };
    } catch (err) {
      return emptyResult();
    }
  }

  return { parseEml: parseEml };
});
