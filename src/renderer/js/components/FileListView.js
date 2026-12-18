const FOLDER_SVG = `
  <svg class="item-icon icon-folder" width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
    <path d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z"/>
  </svg>
`;

const FILE_SVG = `
  <svg class="item-icon icon-file" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
    <polyline points="14 2 14 8 20 8"></polyline>
  </svg>
`;

export default class FileListView {
  constructor(containerEl, onSelectionChange) {
    this.containerEl = containerEl;
    this.onSelectionChange = onSelectionChange;
    this.items = [];
    this.selectedPaths = new Set();
    this.forcedPaths = new Set();
    this.query = "";
  }

  setData(items, selectedPaths) {
    this.items = Array.isArray(items) ? items : [];
    this.selectedPaths = selectedPaths;
    this.forcedPaths.clear();
    this.render();
  }

  setSearchQuery(query) {
    this.query = (query || "").trim().toLowerCase();
    this.render();
  }

  render() {
    if (this.items.length === 0) {
      this.containerEl.innerHTML = `<p class="empty-state">Nenhum item encontrado após os filtros.</p>`;
      return;
    }

    const filtered = this.query
      ? this.items.filter((item) =>
          item.path.toLowerCase().includes(this.query),
        )
      : this.items;

    if (filtered.length === 0) {
      this.containerEl.innerHTML = `<p class="empty-state">Nenhum arquivo ou pasta corresponde a "${this.query}".</p>`;
      return;
    }

    this.containerEl.innerHTML = filtered
      .map((item) => {
        const indentPx = Math.max(0, (item.depth - 1) * 14);

        // Dentro de FileListView.render():
        if (item.type === "directory") {
          const folderPrefix = `${item.path}/`;
          const folderFiles = this.items.filter(
            (f) =>
              f.type === "file" &&
              f.isReadable &&
              f.path.startsWith(folderPrefix),
          );
          const allChecked =
            folderFiles.length > 0 &&
            folderFiles.every((f) => this.selectedPaths.has(f.path));

          return `
    <div class="tree-row is-folder" style="padding-left: ${8 + indentPx}px;" title="${item.path}/">
      <label class="tree-left">
        <input
          type="checkbox"
          data-folder="${item.path}"
          ${allChecked ? "checked" : ""}
          ${folderFiles.length === 0 ? "disabled" : ""}
        />
        ${FOLDER_SVG}
        <span class="item-name">${item.name}/</span>
      </label>
      <span class="item-meta">pasta (${folderFiles.length})</span>
    </div>
  `;
        }

        const isForced = this.forcedPaths.has(item.path);
        const canForce = !item.isReadable && item.isText && item.tooLarge;
        const checked = this.selectedPaths.has(item.path) ? "checked" : "";
        const disabled = !item.isReadable && !isForced ? "disabled" : "";
        const rowClass =
          !item.isReadable && !isForced ? "tree-row is-disabled" : "tree-row";
        const meta = item.isReadable
          ? `~${item.approxTokens} tok`
          : isForced
            ? "forçado"
            : item.tooLarge
              ? "grande"
              : "binário";
        const forceBtn = canForce
          ? `<button type="button" class="btn btn-ghost" data-force-path="${item.path}" style="padding: 2px 6px; font-size: 11px;">${isForced ? "Remover" : "Forçar"}</button>`
          : "";

        return `
          <div class="${rowClass}" style="padding-left: ${8 + indentPx}px;">
            <label class="tree-left" title="${item.path}">
              <input
                type="checkbox"
                data-path="${item.path}"
                ${checked}
                ${disabled}
              />
              ${FILE_SVG}
              <span class="item-name">${item.name}</span>
            </label>
            <span class="item-meta" style="display: inline-flex; align-items: center; gap: 6px;">${forceBtn}${meta}</span>
          </div>
        `;
      })
      .join("");

    this.containerEl
      .querySelectorAll('input[type="checkbox"][data-folder]')
      .forEach((cb) => {
        cb.addEventListener("change", (e) => {
          const folderPath = e.target.getAttribute("data-folder");
          const prefix = `${folderPath}/`;
          const shouldCheck = e.target.checked;

          for (const file of this.items) {
            if (
              file.type === "file" &&
              file.isReadable &&
              file.path.startsWith(prefix)
            ) {
              if (shouldCheck) {
                this.selectedPaths.add(file.path);
              } else {
                this.selectedPaths.delete(file.path);
              }
            }
          }

          this.render();
          if (this.onSelectionChange) {
            this.onSelectionChange();
          }
        });
      });

    this.containerEl
      .querySelectorAll('button[data-force-path]')
      .forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const filePath = e.currentTarget.getAttribute("data-force-path");
          if (this.forcedPaths.has(filePath)) {
            this.forcedPaths.delete(filePath);
            this.selectedPaths.delete(filePath);
          } else {
            this.forcedPaths.add(filePath);
            this.selectedPaths.add(filePath);
          }
          this.render();
          if (this.onSelectionChange) {
            this.onSelectionChange();
          }
        });
      });
  }
}
