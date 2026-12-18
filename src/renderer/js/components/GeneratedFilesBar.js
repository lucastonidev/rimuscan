const MD_FILE_SVG = `
  <svg class="pkg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
    <polyline points="14 2 14 8 20 8"></polyline>
  </svg>
`;

const FOLDER_PKG_SVG = `
  <svg class="pkg-icon is-folder" width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
    <path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/>
  </svg>
`;

export default class GeneratedFilesBar {
  constructor(containerEl, { onSelect, onCopyItem, onSaveItem } = {}) {
    this.containerEl = containerEl;
    this.onSelect = onSelect;
    this.onCopyItem = onCopyItem;
    this.onSaveItem = onSaveItem;
    this.files = [];
    this.activeIndex = 0;
  }

  setFiles(files, activeIndex = 0) {
    this.files = Array.isArray(files) ? files : [];
    this.activeIndex =
      this.files.length > 0
        ? Math.min(Math.max(0, activeIndex), this.files.length - 1)
        : 0;
    this.render();
  }

  setActiveIndex(index) {
    if (index < 0 || index >= this.files.length) return;
    this.activeIndex = index;
    this.render();
  }

  updateItemTokens(index, approxTokens) {
    if (!this.files[index]) return;
    this.files[index].approxTokens = approxTokens;
    const badge = this.containerEl?.querySelector(
      `[data-pkg-index="${index}"] .pkg-tokens`,
    );
    if (badge) {
      badge.textContent = `~${Number(approxTokens || 0).toLocaleString("pt-BR")} tok`;
    }
  }

  render() {
    if (!this.containerEl) return;

    if (this.files.length === 0) {
      this.containerEl.style.display = "none";
      this.containerEl.innerHTML = "";
      return;
    }

    this.containerEl.style.display = "flex";
    const activeFile = this.files[this.activeIndex];

    const tabsHtml = this.files
      .map((file, idx) => {
        const isActive = idx === this.activeIndex;
        const icon = file.folder ? FOLDER_PKG_SVG : MD_FILE_SVG;
        const tokens = Number(file.approxTokens || 0).toLocaleString("pt-BR");

        return `
          <button
            type="button"
            class="pkg-tab ${isActive ? "is-active" : ""}"
            data-pkg-index="${idx}"
            title="${file.fileName}"
          >
            ${icon}
            <span class="pkg-name">${file.fileName}</span>
            <span class="pkg-tokens">~${tokens} tok</span>
          </button>
        `;
      })
      .join("");

    this.containerEl.innerHTML = `
      <div class="pkg-tabs" role="tablist" aria-label="Arquivos gerados">
        ${tabsHtml}
      </div>
      <div class="pkg-active-bar">
        <span class="pkg-active-label">
          Visualizando: <strong>${activeFile.fileName}</strong>
        </span>
        <div class="pkg-active-actions">
          <button type="button" class="btn btn-ghost" data-pkg-action="copy">
            Copiar este
          </button>
          <button type="button" class="btn btn-ghost" data-pkg-action="save">
            Salvar este
          </button>
        </div>
      </div>
    `;

    this.containerEl.querySelectorAll("[data-pkg-index]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.getAttribute("data-pkg-index"));
        if (idx === this.activeIndex) return;
        this.activeIndex = idx;
        this.render();
        if (this.onSelect) this.onSelect(idx);
      });
    });

    const copyBtn = this.containerEl.querySelector('[data-pkg-action="copy"]');
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        if (this.onCopyItem) this.onCopyItem(this.activeIndex);
      });
    }

    const saveBtn = this.containerEl.querySelector('[data-pkg-action="save"]');
    if (saveBtn) {
      saveBtn.addEventListener("click", () => {
        if (this.onSaveItem) this.onSaveItem(this.activeIndex);
      });
    }
  }
}
