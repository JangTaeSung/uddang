window.GwMailBoot = function () {
  "use strict";
  if (window.__gwMailStarted) return;

  var STORAGE_KEY = "gw-mail.inbox.v1";
  var dropzone = document.querySelector("#dropzone");
  var fileInput = document.querySelector("#file");
  if (!dropzone || !fileInput) return;
  window.__gwMailStarted = true;
  var listEl = document.querySelector("#list");
  var readerEl = document.querySelector("#reader");
  var statusEl = document.querySelector("#status");
  var uploadBar = document.querySelector("#upload-bar");
  if (!uploadBar && statusEl) {
    uploadBar = document.createElement("div");
    uploadBar.id = "upload-bar";
    uploadBar.className = "upload-bar";
    uploadBar.hidden = true;
    uploadBar.setAttribute("role", "progressbar");
    uploadBar.setAttribute("aria-valuemin", "0");
    uploadBar.setAttribute("aria-valuemax", "100");
    var uploadFill = document.createElement("span");
    uploadBar.appendChild(uploadFill);
    statusEl.insertAdjacentElement("afterend", uploadBar);
  }
  var filterButtons = Array.prototype.slice.call(document.querySelectorAll("[data-filter]"));

  var mails = [];
  var storageMode = "browser";
  var ready = false;
  var queuedFiles = [];
  var filter = "all";
  var selectedId = null;
  var pendingDeleteId = null;
  var statusText = "불러오는 중입니다.";
  var focusReader = false;

  var dateFormat = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  filterButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      filter = button.getAttribute("data-filter") || "all";
      render();
    });
  });

  fileInput.addEventListener("change", function () {
    void ingest(fileInput.files);
    fileInput.value = "";
  });

  window.addEventListener("dragover", function (event) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dropzone.classList.add("is-drag");
  });

  window.addEventListener("drop", function (event) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dropzone.classList.remove("is-drag");
    void ingest(event.dataTransfer.files);
  });

  window.addEventListener("dragend", function () {
    dropzone.classList.remove("is-drag");
  });

  window.addEventListener("storage", function (event) {
    if (storageMode !== "browser" || event.key !== STORAGE_KEY) return;
    mails = load();
    if (selectedId && !mails.some(function (mail) { return mail.id === selectedId; })) {
      selectedId = null;
    }
    pendingDeleteId = null;
    render();
  });

  listEl.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var del = target.closest("[data-action='ask-delete']");
    var open = target.closest("[data-action='open']");
    if (del) {
      selectedId = del.getAttribute("data-id");
      pendingDeleteId = selectedId;
      focusReader = true;
      render();
      return;
    }
    if (open) {
      selectedId = open.getAttribute("data-id");
      pendingDeleteId = null;
      focusReader = true;
      render();
    }
  });

  readerEl.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var button = target.closest("[data-action]");
    if (!button) return;
    var action = button.getAttribute("data-action");
    var mail = findMail(selectedId);
    if (!mail && action !== "confirm-delete") return;
    if (action === "toggle-handled" && mail) {
      void updateMail(mail.id, { handled: !mail.handled });
      return;
    }
    if (action === "toggle-replied" && mail) {
      void updateMail(mail.id, { replied: !mail.replied });
      return;
    }
    if (action === "ask-delete" && mail) {
      pendingDeleteId = mail.id;
      render();
      return;
    }
    if (action === "cancel-delete") {
      pendingDeleteId = null;
      render();
      return;
    }
    if (action === "confirm-delete") void removeMail(selectedId);
  });

  void boot();

  async function boot() {
    render();
    var detected = await detectStorage();
    storageMode = detected.mode;
    if (detected.mode === "server") {
      mails = (detected.mails || []).map(fromServer);
    } else if (detected.mode === "browser") {
      mails = load();
    } else {
      mails = [];
      statusText = "로그인이 필요합니다. 메일은 로그인한 계정에만 저장됩니다.";
    }
    applyStorageCopy();
    if (detected.mode !== "locked") statusText = "";
    ready = true;
    document.documentElement.dataset.gwReady = storageMode;
    render();
    if (queuedFiles.length) {
      var queued = queuedFiles;
      queuedFiles = [];
      await ingest(queued);
    }
  }

  var accountButton = document.querySelector("#account-storage");
  if (!accountButton) {
    var brand = document.querySelector(".brand");
    if (brand) {
      accountButton = document.createElement("button");
      accountButton.type = "button";
      accountButton.id = "account-storage";
      accountButton.className = "account-button";
      accountButton.textContent = "계정 보관으로 전환";
      var lede = document.querySelector("#storage-lede") || document.querySelector(".lede");
      if (lede) lede.insertAdjacentElement("afterend", accountButton);
      else brand.appendChild(accountButton);
    }
  }
  if (accountButton) {
    accountButton.addEventListener("click", function () { void connectAccount(); });
  }

  async function connectAccount() {
    statusText = "계정 보관에 연결하는 중입니다.";
    renderStatus();
    var detected = await detectStorage();
    if (detected.mode !== "server") {
      storageMode = "browser";
      statusText = detected.reason || "계정 보관에 연결하지 못했습니다.";
      applyStorageCopy();
      render();
      return;
    }
    storageMode = "server";
    mails = (detected.mails || []).map(fromServer);
    statusText = "계정 보관에 연결했습니다.";
    applyStorageCopy();
    render();
  }

  async function detectStorage() {
    try {
      var res = await fetch("/api/mails", { cache: "no-store", headers: { accept: "application/json" } });
      if (res.status === 401) return { mode: "locked", mails: [], reason: "로그인이 확인되지 않아 계정 보관에 연결하지 못했습니다." };
      if (res.status === 404) return { mode: "browser", mails: [], reason: "메일 저장 주소가 없어 계정 보관에 연결하지 못했습니다." };
      if (!res.ok) return { mode: "browser", mails: [], reason: "서버가 " + res.status + "으로 응답해 계정 보관에 연결하지 못했습니다." };
      var data = await res.json();
      if (data && data.storage === "server" && Array.isArray(data.mails)) {
        return { mode: "server", mails: data.mails, reason: "" };
      }
      if (data && data.storage === "browser") {
        return { mode: "browser", mails: [], reason: "이 화면의 서버에 데이터베이스가 연결되어 있지 않습니다." };
      }
      return { mode: "browser", mails: [], reason: "서버 응답에 계정 보관 목록이 없습니다." };
    } catch (err) {
      return { mode: "browser", mails: [], reason: "서버에 닿지 않아 계정 보관에 연결하지 못했습니다." };
    }
  }

  function applyStorageCopy() {
    var label = document.querySelector("#storage-label");
    var lede = document.querySelector("#storage-lede");
    if (!label || !lede) return;
    if (accountButton) accountButton.hidden = storageMode === "server";
    if (storageMode === "server") {
      label.textContent = "계정 보관";
      lede.textContent = "그룹웨어에서 받은 .eml을 올려 두고, 처리와 회신 여부를 직접 표시합니다. 메일과 표시는 로그인한 계정에만 저장되고, 다른 사람은 볼 수 없습니다.";
      return;
    }
    if (storageMode === "locked") {
      label.textContent = "로그인 필요";
      lede.textContent = "메일은 로그인한 계정에만 저장됩니다. 이 브라우저에는 남기지 않습니다.";
      return;
    }
    label.textContent = "이 브라우저에만";
    lede.textContent = "그룹웨어에서 받은 .eml을 올려 두고, 처리와 회신 여부를 직접 표시합니다. 메일과 표시는 이 브라우저에만 남습니다.";
  }

  function hasFiles(event) {
    return !!(event.dataTransfer && Array.prototype.indexOf.call(event.dataTransfer.types, "Files") !== -1);
  }

  function findMail(id) {
    for (var i = 0; i < mails.length; i++) {
      if (mails[i].id === id) return mails[i];
    }
    return null;
  }

  async function ingest(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;
    if (!ready) {
      queuedFiles = queuedFiles.concat(files);
      return;
    }
    if (storageMode === "locked") {
      statusText = "로그인이 필요합니다. 메일은 로그인한 계정에만 저장됩니다.";
      render();
      return;
    }
    if (!window.GwEml || typeof window.GwEml.parseEml !== "function") {
      statusText = "메일 해석기를 불러오지 못했습니다.";
      render();
      return;
    }

    var added = [];
    var created = [];
    var dupes = 0;
    var failedNames = [];
    var rejected = [];
    statusText = "메일을 읽는 중입니다.";
    setProgress(0, files.length);
    renderStatus();

    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      if (!isEml(file)) {
        rejected.push(file.name || "이름 없는 파일");
        continue;
      }
      try {
        var parsed = window.GwEml.parseEml(await file.arrayBuffer());
        if (isUseless(parsed)) {
          failedNames.push(file.name || "이름 없는 파일");
          continue;
        }
        var mail = toMail(file.name || "", parsed);
        if (mails.some(function (item) { return item.fingerprint === mail.fingerprint; })) {
          dupes += 1;
          continue;
        }
        added.push(mail);
      } catch (err) {
        failedNames.push(file.name || "이름 없는 파일");
      }
      setProgress(i + 1, files.length);
    }

    if (added.length && storageMode === "server") {
      var saved = await apiSend("/api/mails", {
        method: "POST",
        body: JSON.stringify({ mails: added.map(toPayload) }),
      });
      if (!saved.ok || !saved.data || saved.data.storage !== "server") {
        mails = mails.concat(added);
        var fallback = added.slice().sort(function (a, b) { return sortTime(b) - sortTime(a); })[0];
        selectedId = fallback.id;
        pendingDeleteId = null;
        focusReader = true;
        persist();
        statusText = saved.status === 413
          ? "메일이 너무 커서 서버에는 남기지 못하고 이 브라우저에만 두었습니다."
          : "서버에 저장하지 못해 이 브라우저에만 두었습니다.";
        render();
        return;
      }
      dupes += Number(saved.data.duplicates) || 0;
      var listed = await apiSend("/api/mails");
      if (listed.ok && listed.data && Array.isArray(listed.data.mails)) {
        mails = listed.data.mails.map(fromServer);
      }
      created = Array.isArray(saved.data.added) ? saved.data.added.map(fromServer) : [];
      if (created.length) {
        selectedId = created.slice().sort(function (a, b) { return sortTime(b) - sortTime(a); })[0].id;
        pendingDeleteId = null;
        focusReader = true;
      }
    } else if (added.length) {
      mails = mails.concat(added);
      var newest = added.slice().sort(function (a, b) { return sortTime(b) - sortTime(a); })[0];
      selectedId = newest.id;
      pendingDeleteId = null;
      focusReader = true;
      if (!persist()) {
        var addedIds = {};
        added.forEach(function (mail) { addedIds[mail.id] = true; });
        mails = mails.filter(function (mail) { return !addedIds[mail.id]; });
        selectedId = null;
        statusText = "저장 공간이 부족해 메일을 보관하지 못했습니다.";
        render();
        return;
      }
    }

    var bits = [];
    var brought = storageMode === "server" ? created.length : added.length;
    if (brought) bits.push(brought + "통을 가져왔습니다.");
    if (dupes) bits.push(dupes + "통은 이미 있습니다.");
    if (failedNames.length) bits.push("읽지 못함: " + failedNames.join(", ") + ".");
    if (rejected.length) bits.push("건너뜀: " + rejected.join(", ") + ". eml 파일만 올릴 수 있습니다.");
    statusText = bits.join(" ") || "가져올 메일이 없습니다.";
    setProgress(0, 0);
    render();
  }

  function setProgress(done, total) {
    if (!uploadBar) return;
    var fill = uploadBar.firstChild;
    if (!total) {
      uploadBar.hidden = true;
      uploadBar.removeAttribute("aria-valuenow");
      if (fill) fill.style.width = "0";
      if (statusEl) statusEl.classList.toggle("is-error", /읽지 못함|건너뜀|못 |부족|실패/.test(statusText));
      return;
    }
    var pct = Math.round((done / total) * 100);
    uploadBar.hidden = false;
    uploadBar.setAttribute("aria-valuenow", String(pct));
    if (fill) fill.style.width = pct + "%";
  }

  function toPayload(mail) {
    return {
      filename: mail.filename,
      subject: mail.subject,
      fromName: mail.fromName,
      fromEmail: mail.fromEmail,
      date: mail.date,
      dateRaw: mail.dateRaw,
      body: mail.body,
    };
  }

  async function apiSend(url, options) {
    var res = await fetch(url, Object.assign({
      cache: "no-store",
      headers: { accept: "application/json", "content-type": "application/json" },
    }, options || {}));
    var data = null;
    try {
      data = await res.json();
    } catch (err) {
      data = null;
    }
    return { ok: res.ok, status: res.status, data: data };
  }

  function isEml(file) {
    var name = file && file.name ? file.name : "";
    return /\.eml$/i.test(name) || (file && file.type === "message/rfc822");
  }

  function isUseless(parsed) {
    var hasSubject = parsed.subject && parsed.subject !== "(제목 없음)";
    var hasFrom = parsed.fromName && parsed.fromName !== "보낸 사람 없음";
    if (hasSubject || hasFrom) return false;
    var body = parsed.body || "";
    if (!body.trim()) return true;
    var marks = body.match(/\uFFFD/g);
    return !!marks && marks.length / body.length > 0.2;
  }

  function makePreview(body) {
    var flat = String(body || "").replace(/\s+/g, " ").trim();
    if (!flat) return "내용 없음";
    if (flat.length <= 90) return flat;
    return flat.slice(0, 90).trimEnd() + "…";
  }

  function toMail(filename, parsed) {
    var body = parsed.body || "";
    var mail = {
      id: makeId(),
      filename: filename,
      subject: parsed.subject,
      fromName: parsed.fromName,
      fromEmail: parsed.fromEmail || "",
      date: parsed.date,
      dateRaw: parsed.dateRaw || "",
      body: body,
      preview: makePreview(body),
      handled: false,
      replied: false,
      addedAt: Date.now(),
    };
    mail.fingerprint = fingerprintOf(mail);
    return mail;
  }

  function fingerprintOf(mail) {
    return [mail.subject, mail.fromName, mail.fromEmail, mail.date || mail.dateRaw, mail.body].join("\u0001");
  }

  function fromServer(mail) {
    var stored = normalizeStored(mail);
    stored.fingerprint = fingerprintOf(stored);
    return stored;
  }

  function makeId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "mail-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }

  async function updateMail(id, patch) {
    var mail = findMail(id);
    if (!mail) return;
    var previous = Object.assign({}, mail);
    Object.assign(mail, patch);
    if (storageMode === "server") {
      render();
      var saved = await apiSend("/api/mails/" + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify({ handled: !!mail.handled, replied: !!mail.replied }),
      });
      if (!saved.ok) {
        Object.assign(mail, previous);
        statusText = "서버에 표시를 저장하지 못했습니다.";
      }
      render();
      return;
    }
    if (!persist()) {
      Object.assign(mail, previous);
      statusText = "저장 공간이 부족해 표시를 바꾸지 못했습니다.";
    }
    render();
  }

  async function removeMail(id) {
    var index = -1;
    for (var i = 0; i < mails.length; i++) {
      if (mails[i].id === id) index = i;
    }
    if (index < 0) return;
    var removed = mails.splice(index, 1)[0];
    if (storageMode === "server") {
      var saved = await apiSend("/api/mails/" + encodeURIComponent(id), { method: "DELETE" });
      if (!saved.ok) {
        mails.splice(index, 0, removed);
        statusText = "서버에서 삭제하지 못했습니다.";
        render();
        return;
      }
    } else if (!persist()) {
      mails.splice(index, 0, removed);
      statusText = "저장 공간이 부족해 삭제하지 못했습니다.";
      render();
      return;
    }
    if (selectedId === id) selectedId = null;
    pendingDeleteId = null;
    statusText = storageMode === "server"
      ? "메일을 목록에서 삭제했습니다. 이 계정의 보관만 지웠습니다."
      : "메일을 목록에서 삭제했습니다. 이 브라우저 보관만 지웠습니다.";
    render();
  }

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.mails)) return [];
      return data.mails.filter(isStoredMail).map(normalizeStored);
    } catch (err) {
      return [];
    }
  }

  function isStoredMail(value) {
    return !!(value && typeof value.id === "string" && typeof value.subject === "string" && typeof value.body === "string");
  }

  function normalizeStored(mail) {
    var body = String(mail.body || "");
    return {
      id: mail.id,
      fingerprint: typeof mail.fingerprint === "string" ? mail.fingerprint : "",
      filename: typeof mail.filename === "string" ? mail.filename : "",
      subject: mail.subject,
      fromName: typeof mail.fromName === "string" && mail.fromName ? mail.fromName : "보낸 사람 없음",
      fromEmail: typeof mail.fromEmail === "string" ? mail.fromEmail : "",
      date: typeof mail.date === "string" ? mail.date : null,
      dateRaw: typeof mail.dateRaw === "string" ? mail.dateRaw : "",
      body: body,
      preview: typeof mail.preview === "string" ? mail.preview : makePreview(body),
      handled: !!mail.handled,
      replied: !!mail.replied,
      addedAt: typeof mail.addedAt === "number" ? mail.addedAt : 0,
    };
  }

  function persist() {
    if (storageMode !== "browser") return true;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, mails: mails }));
      return true;
    } catch (err) {
      return false;
    }
  }

  function matches(mail) {
    if (filter === "pending") return !mail.handled;
    if (filter === "handled") return !!mail.handled;
    if (filter === "replied") return !!mail.replied;
    return true;
  }

  function sortTime(mail) {
    var ms = Date.parse(mail.date || "");
    return Number.isNaN(ms) ? mail.addedAt || 0 : ms;
  }

  function visibleMails() {
    return mails.filter(matches).sort(function (a, b) {
      return sortTime(b) - sortTime(a) || (b.addedAt || 0) - (a.addedAt || 0);
    });
  }

  function countFor(id) {
    if (id === "pending") return mails.filter(function (mail) { return !mail.handled; }).length;
    if (id === "handled") return mails.filter(function (mail) { return mail.handled; }).length;
    if (id === "replied") return mails.filter(function (mail) { return mail.replied; }).length;
    return mails.length;
  }

  function formatDate(mail) {
    if (mail.date) {
      var ms = Date.parse(mail.date);
      if (!Number.isNaN(ms)) return dateFormat.format(new Date(ms));
    }
    return mail.dateRaw || "날짜 없음";
  }

  function render() {
    renderFilters();
    renderList();
    renderReader();
    renderStatus();
  }

  function renderFilters() {
    filterButtons.forEach(function (button) {
      var id = button.getAttribute("data-filter");
      var on = id === filter;
      button.setAttribute("aria-checked", on ? "true" : "false");
      var count = button.querySelector("[data-count]");
      if (count) count.textContent = String(countFor(id));
    });
  }

  function renderStatus() {
    statusEl.textContent = statusText;
    statusEl.classList.toggle("is-warn", /읽지 못|건너|부족|서버|로그인/.test(statusText));
  }

  function renderList() {
    var rows = visibleMails();
    var scroll = listEl.scrollTop;
    listEl.replaceChildren();
    if (!rows.length) {
      var empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = emptyCopy();
      listEl.appendChild(empty);
      return;
    }
    rows.forEach(function (mail) {
      listEl.appendChild(renderItem(mail));
    });
    listEl.scrollTop = scroll;
  }

  function emptyCopy() {
    if (storageMode === "locked") return "로그인한 뒤에 메일을 올릴 수 있습니다.";
    if (!mails.length) return "아직 올린 메일이 없습니다. 위의 영역에 .eml 파일을 놓아 주세요.";
    if (filter === "pending") return "미처리 메일이 없습니다.";
    if (filter === "handled") return "처리한 메일이 없습니다.";
    if (filter === "replied") return "회신한 메일이 없습니다.";
    return "표시할 메일이 없습니다.";
  }

  function renderItem(mail) {
    var item = document.createElement("div");
    item.className = "mail-item" + (mail.handled ? " is-handled" : " is-pending");
    if (mail.id === selectedId) item.classList.add("is-selected");
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", mail.id === selectedId ? "true" : "false");

    var open = document.createElement("button");
    open.type = "button";
    open.className = "mail-open";
    open.setAttribute("data-action", "open");
    open.setAttribute("data-id", mail.id);

    var top = document.createElement("div");
    top.className = "mail-top";
    top.appendChild(el("span", "subject", mail.subject));
    var time = el("time", "when", formatDate(mail));
    if (mail.date) time.setAttribute("datetime", mail.date);
    top.appendChild(time);

    open.appendChild(top);
    open.appendChild(el("div", "who", mail.fromName));
    open.appendChild(el("p", "preview", mail.preview));

    var foot = document.createElement("div");
    foot.className = "mail-foot";
    if (mail.handled) foot.appendChild(el("span", "badge handled", "처리함"));
    if (mail.replied) foot.appendChild(el("span", "badge replied", "회신함"));
    var del = document.createElement("button");
    del.type = "button";
    del.className = "row-delete";
    del.setAttribute("data-action", "ask-delete");
    del.setAttribute("data-id", mail.id);
    del.setAttribute("aria-label", "목록에서 삭제: " + mail.subject);
    del.textContent = "삭제";
    foot.appendChild(del);

    item.appendChild(open);
    item.appendChild(foot);
    return item;
  }

  function renderReader() {
    var mail = findMail(selectedId);
    readerEl.replaceChildren();
    if (!mail) {
      var empty = document.createElement("div");
      empty.className = "reader-empty";
      var title = storageMode === "locked" ? "로그인이 필요합니다" : (mails.length ? "메일을 열어 보세요" : "아직 메일이 없습니다");
      var copy = storageMode === "locked"
        ? "이 화면의 메일은 로그인한 계정에만 저장됩니다."
        : (mails.length
          ? "목록에서 메일을 고르면 본문이 여기에 나옵니다. 처리함과 회신함은 메일마다 직접 켜고 끕니다."
          : "eml 파일을 올리면 이 자리에서 내용을 읽고, 처리와 회신을 표시할 수 있습니다.");
      empty.appendChild(el("h2", "", title));
      empty.appendChild(el("p", "", copy));
      readerEl.appendChild(empty);
      return;
    }

    var head = document.createElement("div");
    head.className = "reader-head";
    var heading = el("h2", "", mail.subject);
    heading.tabIndex = -1;
    head.appendChild(heading);

    var meta = document.createElement("div");
    meta.className = "meta";
    meta.appendChild(metaLine("보낸 사람", senderText(mail)));
    meta.appendChild(metaLine("날짜", formatDate(mail)));
    if (mail.filename) meta.appendChild(metaLine("파일", mail.filename));
    head.appendChild(meta);

    var actions = document.createElement("div");
    actions.className = "actions";
    actions.appendChild(toggleButton("toggle-handled", "처리함", mail.handled));
    actions.appendChild(toggleButton("toggle-replied", "회신함", mail.replied));
    var ask = document.createElement("button");
    ask.type = "button";
    ask.className = "text-button danger";
    ask.setAttribute("data-action", "ask-delete");
    ask.textContent = "목록에서 삭제";
    actions.appendChild(ask);
    head.appendChild(actions);

    if (pendingDeleteId === mail.id) {
      var confirm = document.createElement("div");
      confirm.className = "confirm";
      var confirmCopy = storageMode === "server"
        ? "이 메일을 목록에서 삭제할까요? 이 계정의 보관만 지워지고, 올린 파일은 그대로입니다."
        : "이 메일을 목록에서 삭제할까요? 이 브라우저 보관만 지워지고, 올린 파일은 그대로입니다.";
      confirm.appendChild(el("p", "", confirmCopy));
      var row = document.createElement("div");
      row.className = "confirm-actions";
      var cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "text-button";
      cancel.setAttribute("data-action", "cancel-delete");
      cancel.textContent = "취소";
      var ok = document.createElement("button");
      ok.type = "button";
      ok.className = "solid danger";
      ok.setAttribute("data-action", "confirm-delete");
      ok.textContent = "삭제";
      row.appendChild(cancel);
      row.appendChild(ok);
      confirm.appendChild(row);
      head.appendChild(confirm);
    }

    var body = document.createElement("div");
    body.className = "body";
    body.textContent = mail.body || "본문이 없습니다.";
    if (!mail.body) body.classList.add("is-muted");

    readerEl.appendChild(head);
    readerEl.appendChild(body);
    if (focusReader) {
      focusReader = false;
      heading.focus({ preventScroll: true });
    }
  }

  function metaLine(label, value) {
    var line = el("p", "meta-line", "");
    line.appendChild(el("span", "k", label));
    line.appendChild(el("span", "v", value));
    return line;
  }

  function senderText(mail) {
    if (mail.fromEmail && mail.fromEmail !== mail.fromName) {
      return mail.fromName + " <" + mail.fromEmail + ">";
    }
    return mail.fromName;
  }

  function toggleButton(action, label, pressed) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "toggle" + (action === "toggle-replied" ? " replied" : " handled");
    button.setAttribute("data-action", action);
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
    button.setAttribute("aria-label", label + (pressed ? ", 표시됨" : ", 표시 안 됨"));
    var box = document.createElement("span");
    box.className = "toggle-box";
    box.setAttribute("aria-hidden", "true");
    button.appendChild(box);
    button.appendChild(document.createTextNode(label));
    return button;
  }

  function el(tag, className, value) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }
};
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", function () { window.GwMailBoot(); });
} else {
  window.GwMailBoot();
}
