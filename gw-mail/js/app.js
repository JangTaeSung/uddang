window.GwMailBoot = function () {
  "use strict";
  if (window.__gwMailStarted) {
    if (typeof window.__gwMailRefresh === "function") window.__gwMailRefresh();
    return;
  }
  window.__gwMailStarted = true;
  var dropzone = document.querySelector("#dropzone");
  var fileInput = document.querySelector("#file");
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
  var storageMode = "loading";
  var ready = false;
  var queuedFiles = [];
  var filter = "all";
  var sortOrder = "newest";
  var senderQuery = "";
  var selectedId = null;
  var pendingDeleteId = null;
  var pendingMode = null;
  var statusText = "불러오는 중입니다.";
  var focusReader = false;
  var filterNames = {
    all: "전체",
    pending: "미처리",
    handled: "처리완료",
    replied: "회신완료",
    held: "보류",
    deleted: "삭제된 목록",
  };

  var dateFormat = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  function refreshNodes() {
    dropzone = document.querySelector("#dropzone");
    fileInput = document.querySelector("#file");
    listEl = document.querySelector("#list");
    readerEl = document.querySelector("#reader");
    statusEl = document.querySelector("#status");
    filterButtons = Array.prototype.slice.call(document.querySelectorAll("[data-filter]"));
    var bar = document.querySelector("#upload-bar");
    if (!bar && statusEl) {
      bar = document.createElement("div");
      bar.id = "upload-bar";
      bar.className = "upload-bar";
      bar.hidden = true;
      bar.setAttribute("role", "progressbar");
      bar.setAttribute("aria-valuemin", "0");
      bar.setAttribute("aria-valuemax", "100");
      var fill = document.createElement("span");
      bar.appendChild(fill);
      statusEl.insertAdjacentElement("afterend", bar);
    }
    if (bar) uploadBar = bar;
  }
  window.__gwMailRefresh = function () {
    refreshNodes();
    render();
  };

  document.addEventListener("submit", function (event) {
    var form = event.target;
    if (!form || form.id !== "paste-form") return;
    event.preventDefault();
    void savePaste();
  });

  document.addEventListener("focusin", function (event) {
    var target = event.target;
    if (!target || target.id !== "paste-text") return;
    target.classList.add("is-open");
  });

  document.addEventListener("focusout", function (event) {
    var target = event.target;
    if (!target || target.id !== "paste-text") return;
    if (!String(target.value || "").trim()) target.classList.remove("is-open");
  });

  document.addEventListener("input", function (event) {
    var target = event.target;
    if (!target || target.id !== "sender-query") return;
    senderQuery = String(target.value || "");
    render();
  });

  document.addEventListener("change", function (event) {
    var target = event.target;
    if (!target || target.id !== "file") return;
    void ingest(target.files);
    target.value = "";
  });

  document.addEventListener("click", function (event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var filterButton = target.closest("[data-filter]");
    if (filterButton) {
      filter = filterButton.getAttribute("data-filter") || "all";
      render();
      return;
    }
    if (target.closest("#sort-toggle")) {
      sortOrder = sortOrder === "oldest" ? "newest" : "oldest";
      render();
      return;
    }
    refreshNodes();
    if (listEl && listEl.contains(target)) onListClick(event);
    else if (readerEl && readerEl.contains(target)) onReaderClick(event);
  });

  window.addEventListener("dragover", function (event) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    var zone = document.querySelector("#dropzone");
    if (zone) zone.classList.add("is-drag");
  });

  window.addEventListener("drop", function (event) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    var zone = document.querySelector("#dropzone");
    if (zone) zone.classList.remove("is-drag");
    void ingest(event.dataTransfer.files);
  });

  window.addEventListener("dragend", function () {
    var zone = document.querySelector("#dropzone");
    if (zone) zone.classList.remove("is-drag");
  });

  function onListClick(event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var archive = target.closest("[data-action='ask-archive']");
    var purge = target.closest("[data-action='ask-purge']");
    var restore = target.closest("[data-action='restore']");
    var open = target.closest("[data-action='open']");
    if (archive || purge) {
      var ask = archive || purge;
      selectedId = ask.getAttribute("data-id");
      pendingDeleteId = selectedId;
      pendingMode = archive ? "archive" : "purge";
      focusReader = true;
      render();
      return;
    }
    if (restore) {
      void moveDeleted(restore.getAttribute("data-id"), false);
      return;
    }
    if (open) {
      selectedId = open.getAttribute("data-id");
      pendingDeleteId = null;
      pendingMode = null;
      focusReader = true;
      render();
    }
  }

  function onReaderClick(event) {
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
    if (action === "toggle-held" && mail) {
      void updateMail(mail.id, { held: !mail.held });
      return;
    }
    if (action === "ask-archive" && mail) {
      pendingDeleteId = mail.id;
      pendingMode = "archive";
      render();
      return;
    }
    if (action === "ask-purge" && mail) {
      pendingDeleteId = mail.id;
      pendingMode = "purge";
      render();
      return;
    }
    if (action === "restore" && mail) {
      void moveDeleted(mail.id, false);
      return;
    }
    if (action === "cancel-delete") {
      pendingDeleteId = null;
      pendingMode = null;
      render();
      return;
    }
    if (action === "confirm-archive") void moveDeleted(selectedId, true);
    if (action === "confirm-purge") void removeMail(selectedId);
  }

  void boot();

  async function boot() {
    safeRender();
    var detected = await detectStorage();
    storageMode = detected.mode;
    mails = detected.mode === "server" ? (detected.mails || []).map(fromServer) : [];
    statusText = detected.mode === "server" ? "" : detected.reason;
    try { localStorage.removeItem("gw-mail.inbox.v1"); } catch (err) { /* 예전 브라우저 보관은 더 이상 쓰지 않습니다. */ }
    applyStorageCopy();
    ready = true;
    document.documentElement.dataset.gwReady = storageMode;
    safeRender();
    if (queuedFiles.length) {
      var queued = queuedFiles;
      queuedFiles = [];
      await ingest(queued);
    }
  }

  async function detectStorage() {
    try {
      var res = await fetch("/api/mails", { cache: "no-store", headers: { accept: "application/json" } });
      if (res.status === 401) return { mode: "locked", mails: [], reason: "로그인이 필요합니다. 메일은 로그인한 계정의 데이터베이스에만 저장됩니다." };
      if (!res.ok) {
        var failed = null;
        try { failed = await res.json(); } catch (err) { failed = null; }
        return { mode: "error", mails: [], reason: withDetail("데이터베이스에서 메일을 불러오지 못했습니다.", failed) };
      }
      var data = await res.json();
      if (data && data.storage === "server" && Array.isArray(data.mails)) {
        return { mode: "server", mails: data.mails, reason: "" };
      }
      return { mode: "error", mails: [], reason: "데이터베이스 응답을 읽지 못했습니다." };
    } catch (err) {
      return { mode: "error", mails: [], reason: "데이터베이스에 연결하지 못했습니다." };
    }
  }

  function applyStorageCopy() {
    var label = document.querySelector("#storage-label");
    var lede = document.querySelector("#storage-lede");
    if (!label || !lede) return;
    if (storageMode === "locked") {
      label.textContent = "로그인 필요";
      lede.textContent = "메일은 로그인한 계정의 데이터베이스에만 저장됩니다. 다른 사람은 볼 수 없습니다.";
      return;
    }
    if (storageMode === "error") {
      label.textContent = "계정 보관";
      lede.textContent = "메일은 로그인한 계정의 데이터베이스에만 저장됩니다. 지금은 목록을 불러오지 못했습니다.";
      return;
    }
    label.textContent = "계정 보관";
      lede.textContent = "그룹웨어에서 받은 .eml을 올리거나 복사한 메일 전문을 붙여 두고, 처리와 회신 여부를 직접 표시합니다. 메일과 표시는 로그인한 계정의 데이터베이스에만 저장되고, 다른 사람은 볼 수 없습니다.";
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
    if (storageMode !== "server") {
      var detected = await detectStorage();
      storageMode = detected.mode;
      if (detected.mode === "server") mails = (detected.mails || []).map(fromServer);
      applyStorageCopy();
      document.documentElement.dataset.gwReady = storageMode;
    }
    if (storageMode !== "server") {
      statusText = storageMode === "locked"
        ? "로그인이 필요합니다. 메일은 로그인한 계정의 데이터베이스에만 저장됩니다."
        : (detected && detected.reason) || "데이터베이스에 연결되지 않아 메일을 저장하지 못했습니다.";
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
        if (isLiveDuplicate(mail)) {
          dupes += 1;
          continue;
        }
        added.push(mail);
      } catch (err) {
        failedNames.push(file.name || "이름 없는 파일");
      }
      setProgress(i + 1, files.length);
    }

    var restoring = added.filter(wasDeleted).length;

    if (added.length) {
      var saved = await apiSend("/api/mails", {
        method: "POST",
        body: JSON.stringify({ mails: added.map(toPayload) }),
      });
      if (!saved.ok || !saved.data || saved.data.storage !== "server") {
        statusText = withDetail("데이터베이스에 저장하지 못했습니다.", saved.data);
        setProgress(0, 0);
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
        pendingMode = null;
        focusReader = true;
        revealSaved(selectedId);
      }
    }

    var bits = [];
    var brought = created.length;
    var revived = Math.min(restoring, brought);
    var fresh = brought - revived;
    if (revived) bits.push(revived + "통은 삭제된 목록에서 다시 보여 줍니다.");
    if (fresh) bits.push(fresh + "통을 가져왔습니다.");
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

  var pasteSaving = false;

  async function savePaste() {
    var box = document.querySelector("#paste-text");
    var button = document.querySelector("#paste-save");
    var text = box ? box.value : "";
    if (pasteSaving) return;
    if (!String(text || "").trim()) {
      statusText = "붙여넣을 메일 전문이 없습니다.";
      render();
      return;
    }
    if (!window.GwPaste || typeof window.GwPaste.parsePaste !== "function") {
      statusText = "메일 전문 해석기를 불러오지 못했습니다.";
      render();
      return;
    }
    var parsed = window.GwPaste.parsePaste(text);
    if (!parsed || ((!parsed.subject || parsed.subject === "(제목 없음)") && (!parsed.fromName || parsed.fromName === "보낸 사람 없음"))) {
      statusText = "메일 전문에서 제목이나 보낸 사람을 찾지 못했습니다.";
      render();
      return;
    }
    if (storageMode !== "server") {
      var detected = await detectStorage();
      storageMode = detected.mode;
      if (detected.mode === "server") mails = (detected.mails || []).map(fromServer);
      applyStorageCopy();
      document.documentElement.dataset.gwReady = storageMode;
    }
    if (storageMode !== "server") {
      statusText = storageMode === "locked"
        ? "로그인이 필요합니다. 메일은 로그인한 계정의 데이터베이스에만 저장됩니다."
        : (detected && detected.reason) || "데이터베이스에 연결되지 않아 메일을 저장하지 못했습니다.";
      render();
      return;
    }
    var mail = toMail("", parsed);
    if (isLiveDuplicate(mail)) {
      statusText = "이미 같은 메일이 있습니다.";
      render();
      return;
    }
    var restoringPaste = wasDeleted(mail);
    pasteSaving = true;
    if (button) {
      button.disabled = true;
      button.textContent = "저장 중";
    }
    statusText = "메일 전문을 저장하는 중입니다.";
    setProgress(1, 2);
    renderStatus();
    var saved = await apiSend("/api/mails", {
      method: "POST",
      body: JSON.stringify({ mails: [toPayload(mail)] }),
    });
    pasteSaving = false;
    if (button) {
      button.disabled = false;
      button.textContent = "저장";
    }
    if (!saved.ok || !saved.data || saved.data.storage !== "server") {
      statusText = withDetail("메일 전문을 저장하지 못했습니다.", saved.data);
      setProgress(0, 0);
      render();
      return;
    }
    if (Number(saved.data.duplicates) > 0 && !(saved.data.added || []).length) {
      statusText = "이미 같은 메일이 있습니다.";
      setProgress(0, 0);
      render();
      return;
    }
    var listed = await apiSend("/api/mails");
    if (listed.ok && listed.data && Array.isArray(listed.data.mails)) {
      mails = listed.data.mails.map(fromServer);
    }
    var created = Array.isArray(saved.data.added) ? saved.data.added.map(fromServer) : [];
    if (created.length) {
      selectedId = created[0].id;
      pendingDeleteId = null;
      pendingMode = null;
      focusReader = true;
      revealSaved(selectedId);
      if (box) box.value = "";
    }
    statusText = created.length
      ? (restoringPaste ? "삭제된 목록에 있던 메일을 다시 보여 줍니다." : "메일 전문 1통을 저장했습니다.")
      : "메일 전문을 저장하지 못했습니다.";
    setProgress(0, 0);
    render();
  }

  function toPayload(mail) {
    return {
      filename: mail.filename,
      subject: mail.subject,
      fromName: mail.fromName,
      fromEmail: mail.fromEmail,
      to: mail.to || "",
      cc: mail.cc || "",
      date: mail.date,
      dateRaw: mail.dateRaw,
      body: mail.body,
    };
  }

  function withDetail(fallback, data) {
    var detail = data && typeof data.detail === "string" ? data.detail.trim() : "";
    if (!detail) return fallback;
    return fallback + " (" + detail + ")";
  }

  async function apiSend(url, options) {
    var res = await fetch(url, Object.assign({
      cache: "no-store",
      credentials: "same-origin",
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

  function failureText(prefix, saved) {
    var data = saved && saved.data;
    var bits = [];
    if (saved && saved.status) bits.push(String(saved.status));
    if (data && data.error) bits.push(String(data.error));
    if (data && data.reason) bits.push(String(data.reason));
    if (data && typeof data.detail === "string" && data.detail.trim()) bits.push(data.detail.trim());
    var extra = bits.filter(Boolean).join(", ");
    return extra ? prefix + " (" + extra + ")" : prefix;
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
      to: parsed.to || "",
      cc: parsed.cc || "",
      date: parsed.date,
      dateRaw: parsed.dateRaw || "",
      body: body,
      preview: makePreview(body),
      handled: false,
      replied: false,
      held: false,
      addedAt: Date.now(),
    };
    mail.fingerprint = fingerprintOf(mail);
    return mail;
  }

  function fingerprintOf(mail) {
    var subject = String(mail.subject || "").replace(/\s+/g, " ").trim();
    var when = mail.date || mail.dateRaw || "";
    var sender = String(mail.fromEmail || mail.fromName || "").trim().toLowerCase();
    return [subject, when, sender].join("\u0001");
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
    render();
    var saved = await apiSend("/api/mails/" + encodeURIComponent(id), {
      method: "PATCH",
      body: JSON.stringify({ handled: !!mail.handled, replied: !!mail.replied, held: !!mail.held }),
    });
    if (!saved.ok) {
      Object.assign(mail, previous);
      statusText = withDetail("데이터베이스에 표시를 저장하지 못했습니다.", saved.data);
    }
    render();
  }

  var deletingId = null;

  async function removeMail(id) {
    if (!id || deletingId) return;
    if (!findMail(id)) return;
    deletingId = id;
    statusText = "데이터베이스에서 삭제하는 중입니다.";
    render();
    var saved = null;
    try {
      saved = await apiSend("/api/mails/" + encodeURIComponent(id), { method: "DELETE" });
    } catch (err) {
      deletingId = null;
      statusText = "데이터베이스에서 삭제하지 못했습니다. (연결 실패)";
      render();
      return;
    }
    var confirmed = !!(saved.ok && saved.data && saved.data.storage === "server" && String(saved.data.id) === String(id));
    if (!confirmed) {
      deletingId = null;
      statusText = failureText("데이터베이스에서 삭제하지 못했습니다.", saved);
      render();
      return;
    }
    var listed = null;
    try {
      listed = await apiSend("/api/mails");
    } catch (err) {
      listed = null;
    }
    deletingId = null;
    if (listed && listed.ok && listed.data && Array.isArray(listed.data.mails)) {
      mails = listed.data.mails.map(fromServer);
      if (mails.some(function (item) { return String(item.id) === String(id); })) {
        statusText = "데이터베이스에서 삭제하지 못했습니다. 다시 불러와도 메일이 남아 있습니다.";
        render();
        return;
      }
    } else {
      mails = mails.filter(function (item) { return String(item.id) !== String(id); });
    }
    if (selectedId === id) selectedId = null;
    pendingDeleteId = null;
    pendingMode = null;
    statusText = "메일을 데이터베이스에서 삭제했습니다. 새로고침해도 이 계정 보관에는 없습니다.";
    render();
  }

  async function moveDeleted(id, deleted) {
    if (!id || deletingId) return;
    if (!findMail(id)) return;
    deletingId = id;
    statusText = deleted ? "삭제된 목록으로 옮기는 중입니다." : "일반 목록으로 되돌리는 중입니다.";
    render();
    var saved = null;
    try {
      saved = await apiSend("/api/mails/" + encodeURIComponent(id), {
        method: "PATCH",
        body: JSON.stringify({ deleted: !!deleted }),
      });
    } catch (err) {
      deletingId = null;
      statusText = deleted
        ? "삭제된 목록으로 옮기지 못했습니다. (연결 실패)"
        : "일반 목록으로 되돌리지 못했습니다. (연결 실패)";
      render();
      return;
    }
    var confirmed = !!(saved.ok && saved.data && saved.data.storage === "server" && String(saved.data.id) === String(id) && saved.data.deleted === !!deleted);
    if (!confirmed) {
      deletingId = null;
      statusText = failureText(deleted ? "삭제된 목록으로 옮기지 못했습니다." : "일반 목록으로 되돌리지 못했습니다.", saved);
      render();
      return;
    }
    var listed = null;
    try {
      listed = await apiSend("/api/mails");
    } catch (err) {
      listed = null;
    }
    deletingId = null;
    if (listed && listed.ok && listed.data && Array.isArray(listed.data.mails)) {
      mails = listed.data.mails.map(fromServer);
    } else {
      var local = findMail(id);
      if (local) local.deletedAt = deleted ? new Date().toISOString() : null;
    }
    var shown = findMail(id);
    if (shown && !matches(shown)) {
      if (!deleted) filter = "all";
      if (!matches(shown)) {
        selectedId = null;
      }
    }
    pendingDeleteId = null;
    pendingMode = null;
    statusText = deleted
      ? "삭제된 목록으로 옮겼습니다. 데이터베이스에서는 지우지 않았습니다."
      : "일반 목록으로 되돌렸습니다.";
    render();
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
      to: typeof mail.to === "string" ? mail.to : "",
      cc: typeof mail.cc === "string" ? mail.cc : "",
      date: typeof mail.date === "string" ? mail.date : null,
      dateRaw: typeof mail.dateRaw === "string" ? mail.dateRaw : "",
      body: body,
      preview: typeof mail.preview === "string" ? mail.preview : makePreview(body),
      handled: !!mail.handled,
      replied: !!mail.replied,
      held: !!mail.held,
      deletedAt: typeof mail.deletedAt === "string" && mail.deletedAt ? mail.deletedAt : null,
      addedAt: typeof mail.addedAt === "number" ? mail.addedAt : 0,
    };
  }

  function senderQueryText() {
    return String(senderQuery || "").trim().toLowerCase();
  }

  function senderMatches(mail) {
    var query = senderQueryText();
    if (!query) return true;
    var name = String(mail.fromName || "").toLowerCase();
    var email = String(mail.fromEmail || "").toLowerCase();
    return name.indexOf(query) !== -1 || email.indexOf(query) !== -1;
  }

  function isDeleted(mail) {
    return !!(mail && mail.deletedAt);
  }

  function isLiveDuplicate(mail) {
    return mails.some(function (item) {
      return item.fingerprint === mail.fingerprint && !isDeleted(item);
    });
  }

  function wasDeleted(mail) {
    return mails.some(function (item) {
      return item.fingerprint === mail.fingerprint && isDeleted(item);
    });
  }

  function revealSaved(id) {
    var mail = findMail(id);
    if (mail && !matches(mail)) filter = "all";
  }

  function statusMatches(mail, status) {
    var id = status || filter;
    if (id === "deleted") return isDeleted(mail);
    if (isDeleted(mail)) return false;
    if (id === "pending") return !mail.handled && !mail.held;
    if (id === "handled") return !!mail.handled;
    if (id === "replied") return !!mail.replied;
    if (id === "held") return !!mail.held;
    return true;
  }

  function matches(mail) {
    return senderMatches(mail) && statusMatches(mail);
  }

  function sortTime(mail) {
    if (window.GwWhen) return window.GwWhen.sortWhen(mail);
    var ms = Date.parse(mail.date || "");
    return Number.isNaN(ms) ? mail.addedAt || 0 : ms;
  }

  function visibleMails() {
    return mails.filter(matches).sort(function (a, b) {
      var delta = sortTime(b) - sortTime(a) || (b.addedAt || 0) - (a.addedAt || 0);
      return sortOrder === "oldest" ? -delta : delta;
    });
  }

  function countFor(id) {
    return mails.filter(function (mail) {
      return senderMatches(mail) && statusMatches(mail, id);
    }).length;
  }

  function formatDate(mail) {
    if (window.GwWhen) return window.GwWhen.formatWhen(mail);
    if (mail.date) {
      var ms = Date.parse(mail.date);
      if (!Number.isNaN(ms)) return dateFormat.format(new Date(ms));
    }
    return mail.dateRaw || "날짜 없음";
  }

  function peopleList(value) {
    var text = String(value || "").trim();
    if (!text) return [];
    var parts = [];
    var current = "";
    var depth = 0;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch === "<") depth += 1;
      else if (ch === ">" && depth) depth -= 1;
      if ((ch === "," || ch === ";") && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = "";
        continue;
      }
      current += ch;
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
  }

  function safeRender() {
    try {
      render();
    } catch (err) {
      try {
        refreshNodes();
        if (listEl) renderList();
        if (statusEl) renderStatus();
      } catch (again) { /* 한 칸이 실패해도 받은 목록은 남긴다. */ }
    }
  }

  function renderStep(draw) {
    try {
      draw();
    } catch (err) { /* 필터나 본문이 실패해도 목록 조회는 막지 않는다. */ }
  }

  function render() {
    refreshNodes();
    if (!listEl || !readerEl || !statusEl) return;
    renderStep(renderFilters);
    renderStep(renderSort);
    renderStep(renderList);
    renderStep(renderReader);
    renderStep(renderStatus);
  }

  function renderFilters() {
    filterButtons.forEach(function (button) {
      var id = button.getAttribute("data-filter");
      var on = id === filter;
      var count = button.querySelector("[data-count]");
      var total = String(countFor(id));
      var name = (filterNames && filterNames[id]) || "보기";
      button.setAttribute("aria-checked", on ? "true" : "false");
      button.title = name + " " + total;
      button.setAttribute("aria-label", name + " " + total);
      if (count) count.textContent = total;
    });
  }

  function renderSort() {
    var button = document.querySelector("#sort-toggle");
    if (!button) return;
    var newest = sortOrder !== "oldest";
    var label = newest ? "최신순" : "오래된순";
    var next = newest ? "오래된순" : "최신순";
    button.title = label;
    button.setAttribute("aria-label", label + ". 누르면 " + next + "으로 바뀝니다.");
    var down = button.querySelector(".icon-newest");
    var up = button.querySelector(".icon-oldest");
    if (down) down.hidden = !newest;
    if (up) up.hidden = newest;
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
    if (!mails.length) return "아직 올린 메일이 없습니다. .eml 파일을 놓거나 메일 전문을 붙여넣으세요.";
    if (senderQueryText() && !mails.some(function (mail) { return senderMatches(mail) && statusMatches(mail); })) {
      if (!mails.some(senderMatches)) return "보낸 사람이 일치하는 메일이 없습니다.";
    }
    if (filter === "pending") return "미처리 메일이 없습니다.";
    if (filter === "handled") return "처리완료 메일이 없습니다.";
    if (filter === "replied") return "회신완료 메일이 없습니다.";
    if (filter === "held") return "보류한 메일이 없습니다.";
    if (filter === "deleted") return "삭제된 메일이 없습니다.";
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
    if (mail.handled) foot.appendChild(el("span", "badge handled", "처리완료"));
    if (mail.replied) foot.appendChild(el("span", "badge replied", "회신완료"));
    if (mail.held) foot.appendChild(el("span", "badge held", "보류"));
    if (isDeleted(mail)) {
      var restore = document.createElement("button");
      restore.type = "button";
      restore.className = "row-restore";
      restore.setAttribute("data-action", "restore");
      restore.setAttribute("data-id", mail.id);
      restore.setAttribute("aria-label", "일반 목록으로 복원: " + mail.subject);
      restore.textContent = "복원";
      foot.appendChild(restore);
      var purge = document.createElement("button");
      purge.type = "button";
      purge.className = "row-delete";
      purge.setAttribute("data-action", "ask-purge");
      purge.setAttribute("data-id", mail.id);
      purge.setAttribute("aria-label", "데이터베이스에서 삭제: " + mail.subject);
      purge.textContent = "삭제";
      foot.appendChild(purge);
    } else {
      var del = document.createElement("button");
      del.type = "button";
      del.className = "row-delete";
      del.setAttribute("data-action", "ask-archive");
      del.setAttribute("data-id", mail.id);
      del.setAttribute("aria-label", "삭제된 목록으로 옮기기: " + mail.subject);
      del.textContent = "삭제";
      foot.appendChild(del);
    }

    item.appendChild(open);
    item.appendChild(foot);
    return item;
  }

  function renderReader() {
    var mail = findMail(selectedId);
    var readerScroll = readerEl.scrollTop;
    readerEl.replaceChildren();
    if (!mail) {
      var empty = document.createElement("div");
      empty.className = "reader-empty";
      var title = storageMode === "locked" ? "로그인이 필요합니다" : (mails.length ? "메일을 열어 보세요" : "아직 메일이 없습니다");
      var copy = storageMode === "locked"
        ? "이 화면의 메일은 로그인한 계정에만 저장됩니다."
        : (mails.length
          ? "목록에서 메일을 고르면 본문이 여기에 나옵니다. 처리완료, 회신완료, 보류는 메일마다 직접 켜고 끕니다."
          : "eml 파일을 올리거나 메일 전문을 붙여넣으면 이 자리에서 내용을 읽고, 처리와 회신을 표시할 수 있습니다.");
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
    if (mail.to) meta.appendChild(partyLine("수신", mail.to));
    meta.appendChild(partyLine("참조", mail.cc));
    meta.appendChild(metaLine("날짜", formatDate(mail)));
    if (mail.filename) meta.appendChild(metaLine("파일", mail.filename));
    head.appendChild(meta);

    var actions = document.createElement("div");
    actions.className = "actions";
    actions.appendChild(toggleButton("toggle-handled", "처리완료", mail.handled));
    actions.appendChild(toggleButton("toggle-replied", "회신완료", mail.replied));
    actions.appendChild(toggleButton("toggle-held", "보류", mail.held));
    if (isDeleted(mail)) {
      var restoreBtn = document.createElement("button");
      restoreBtn.type = "button";
      restoreBtn.className = "text-button";
      restoreBtn.setAttribute("data-action", "restore");
      restoreBtn.textContent = "일반 목록으로 복원";
      actions.appendChild(restoreBtn);
      var purgeBtn = document.createElement("button");
      purgeBtn.type = "button";
      purgeBtn.className = "text-button danger";
      purgeBtn.setAttribute("data-action", "ask-purge");
      purgeBtn.textContent = "데이터베이스에서 삭제";
      actions.appendChild(purgeBtn);
    } else {
      var ask = document.createElement("button");
      ask.type = "button";
      ask.className = "text-button danger";
      ask.setAttribute("data-action", "ask-archive");
      ask.textContent = "삭제된 목록으로 옮기기";
      actions.appendChild(ask);
    }
    head.appendChild(actions);

    if (pendingDeleteId === mail.id && pendingMode) {
      var confirm = document.createElement("div");
      confirm.className = "confirm";
      var purging = pendingMode === "purge";
      var confirmCopy = purging
        ? "이 메일을 데이터베이스에서 지울까요? 삭제된 목록에서도 사라지며 되돌릴 수 없습니다. 올린 파일은 그대로입니다."
        : "이 메일을 삭제된 목록으로 옮길까요? 데이터베이스에서는 지우지 않고, 삭제된 목록에서 다시 돌리거나 그때 지울 수 있습니다.";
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
      ok.setAttribute("data-action", purging ? "confirm-purge" : "confirm-archive");
      ok.textContent = purging ? "삭제" : "삭제된 목록으로";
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
      revealReader(heading);
      return;
    }
    readerEl.scrollTop = readerScroll;
  }

  function revealReader(heading) {
    var narrow = window.matchMedia("(max-width: 860px)").matches;
    var listScroll = listEl ? listEl.scrollTop : 0;
    if (narrow) {
      var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      readerEl.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    } else {
      readerEl.scrollTop = 0;
    }
    if (heading) heading.focus({ preventScroll: true });
    if (!narrow && listEl) listEl.scrollTop = listScroll;
  }

  function partyLine(label, value) {
    var people = peopleList(value);
    var line = el("div", "meta-line", "");
    line.appendChild(el("span", "k", label));
    var wrap = document.createElement("div");
    wrap.className = "party";
    if (people.length <= 1) {
      wrap.appendChild(el("div", "party-closed", people[0] || ""));
      line.appendChild(wrap);
      return line;
    }
    var button = document.createElement("button");
    button.type = "button";
    button.className = "party-toggle";
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-label", label + " " + people.length + "명, 목록 열기");
    var name = document.createElement("span");
    name.className = "party-first";
    name.textContent = people[0];
    var more = document.createElement("span");
    more.className = "party-more";
    more.textContent = "+" + (people.length - 1);
    var caret = document.createElement("span");
    caret.className = "party-caret";
    caret.setAttribute("aria-hidden", "true");
    caret.textContent = "▾";
    button.appendChild(name);
    button.appendChild(more);
    button.appendChild(caret);
    var list = document.createElement("ul");
    list.className = "party-list";
    list.hidden = true;
    people.forEach(function (person) {
      list.appendChild(el("li", "", person));
    });
    button.addEventListener("click", function () {
      var open = list.hidden;
      list.hidden = !open;
      button.setAttribute("aria-expanded", open ? "true" : "false");
      button.setAttribute("aria-label", label + " " + people.length + "명, 목록 " + (open ? "닫기" : "열기"));
      caret.textContent = open ? "▴" : "▾";
      wrap.classList.toggle("is-open", open);
    });
    wrap.appendChild(button);
    wrap.appendChild(list);
    line.appendChild(wrap);
    return line;
  }

  function metaLine(label, value) {
    var line = el("p", "meta-line", "");
    line.appendChild(el("span", "k", label));
    var shown = el("span", label === "참조" ? "v is-list" : "v", value || "");
    line.appendChild(shown);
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
    var kind = action === "toggle-replied" ? " replied" : action === "toggle-held" ? " held" : " handled";
    button.className = "toggle" + kind;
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
