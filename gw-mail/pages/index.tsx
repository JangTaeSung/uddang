import Boot from "../app/boot";

export default function Home() {
  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <p className="eyebrow" id="storage-label">보관</p>
          <h1>그룹웨어 메일함</h1>
          <p className="lede" id="storage-lede">
            그룹웨어에서 받은 .eml을 올려 두고, 처리와 회신 여부를 직접 표시합니다.
          </p>
          <p id="status" className="status" role="status" aria-live="polite" />
        </div>
        <div id="dropzone" className="dropzone">
          <p className="drop-title">.eml 파일을 여기에 놓으세요</p>
          <p className="drop-copy">한 번에 여러 통을 올릴 수 있습니다.</p>
          <label className="file-button">
            파일 선택
            <input id="file" className="file-input" type="file" multiple accept=".eml,message/rfc822" />
          </label>
        </div>
      </header>
      <div className="workspace">
        <section className="list-pane" aria-label="메일 목록">
          <div className="filters" role="radiogroup" aria-label="보기">
            <button type="button" className="filter" role="radio" data-filter="all" aria-checked="true">
              전체 <span className="n" data-count="all">0</span>
            </button>
            <button type="button" className="filter" role="radio" data-filter="pending" aria-checked="false">
              미처리 <span className="n" data-count="pending">0</span>
            </button>
            <button type="button" className="filter" role="radio" data-filter="handled" aria-checked="false">
              처리함 <span className="n" data-count="handled">0</span>
            </button>
            <button type="button" className="filter" role="radio" data-filter="replied" aria-checked="false">
              회신함 <span className="n" data-count="replied">0</span>
            </button>
          </div>
          <div id="list" className="mail-list" role="listbox" aria-label="올린 메일" />
        </section>
        <main id="reader" className="reader" aria-label="메일 내용" />
      </div>
      <Boot />
      <link rel="stylesheet" href="/css/styles.css" />
    </div>
  );
}
