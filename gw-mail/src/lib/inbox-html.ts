export const inboxHtml = `<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>그룹웨어 메일함</title>
  <meta name="description" content="올린 eml 메일을 모아 보고 처리와 회신을 표시합니다.">
  <link rel="stylesheet" href="/css/styles.css">
</head>
<body>
  <div class="app">
    <header class="top">
      <div class="brand">
        <p class="eyebrow" id="storage-label">보관</p>
        <h1>그룹웨어 메일함</h1>
        <p class="lede" id="storage-lede">그룹웨어에서 받은 .eml을 올려 두고, 처리와 회신 여부를 직접 표시합니다.</p>
        <p id="status" class="status" role="status" aria-live="polite"></p>
      </div>
      <div id="dropzone" class="dropzone">
        <p class="drop-title">.eml 파일을 여기에 놓으세요</p>
        <p class="drop-copy">한 번에 여러 통을 올릴 수 있습니다.</p>
        <label class="file-button">
          파일 선택
          <input id="file" class="file-input" type="file" multiple accept=".eml,message/rfc822">
        </label>
      </div>
    </header>
    <div class="workspace">
      <section class="list-pane" aria-label="메일 목록">
        <div class="filters" role="radiogroup" aria-label="보기">
          <button type="button" class="filter" role="radio" data-filter="all" aria-checked="true">전체 <span class="n" data-count="all">0</span></button>
          <button type="button" class="filter" role="radio" data-filter="pending" aria-checked="false">미처리 <span class="n" data-count="pending">0</span></button>
          <button type="button" class="filter" role="radio" data-filter="handled" aria-checked="false">처리함 <span class="n" data-count="handled">0</span></button>
          <button type="button" class="filter" role="radio" data-filter="replied" aria-checked="false">회신함 <span class="n" data-count="replied">0</span></button>
        </div>
        <div id="list" class="mail-list" role="listbox" aria-label="올린 메일"></div>
      </section>
      <main id="reader" class="reader" aria-label="메일 내용"></main>
    </div>
  </div>
  <noscript><p class="noscript">이 화면은 자바스크립트가 필요합니다.</p></noscript>
  <script src="/js/eml.js?v=5"></script>
  <script src="/js/app.js?v=5"></script>
  <script>if (window.GwMailBoot) window.GwMailBoot();</script>
</body>
</html>
`;
