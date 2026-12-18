class SettingsPageController {
  constructor() {
    this.patterns = [];
    this.saveTimer = null;

    this.els = {
      chkSplitByFolder: document.getElementById("chk-split-by-folder"),
      chkScanSubfolder: document.getElementById("chk-scan-subfolder"),
      chkOverwriteFiles: document.getElementById("chk-overwrite-files"),
      inputOutputDir: document.getElementById("input-output-dir"),
      btnSelectOutputDir: document.getElementById("btn-select-output-dir"),
      btnOpenOutputDir: document.getElementById("btn-open-output-dir"),
      btnClearOutputDir: document.getElementById("btn-clear-output-dir"),
      inputPattern: document.getElementById("input-ignore-pattern"),
      btnAddPattern: document.getElementById("btn-add-pattern"),
      patternsList: document.getElementById("patterns-list"),
      inputDefaultTokens: document.getElementById("input-default-tokens"),
      btnResetConfig: document.getElementById("btn-reset-config"),
      status: document.getElementById("settings-status"),
    };

    this.init();
  }

  async init() {
    this.bindEvents();
    await this.loadConfig();
  }

  bindEvents() {
    document.addEventListener("click", (e) => {
      const target = e.target.closest("button");
      if (!target) return;

      switch (target.id) {
        case "btn-select-output-dir":
          this.selectOutputDir();
          break;
        case "btn-open-output-dir":
          this.openOutputDir();
          break;
        case "btn-clear-output-dir":
          this.clearOutputDir();
          break;
        case "btn-add-pattern":
          this.addPattern();
          break;
        case "btn-reset-config":
          this.resetConfig();
          break;
        default: {
          const removeTarget = target.getAttribute("data-pattern");
          if (removeTarget) {
            this.removePattern(removeTarget);
          }
          break;
        }
      }
    });

    this.els.inputPattern.addEventListener("keydown", (e) => {
      switch (e.key) {
        case "Enter":
          e.preventDefault();
          this.addPattern();
          break;
        default:
          break;
      }
    });

    this.els.chkSplitByFolder.addEventListener("change", () => {
      this.scheduleAutoSave("Separação por pasta atualizada.");
    });

    this.els.chkScanSubfolder.addEventListener("change", () => {
      this.scheduleAutoSave("Organização por subpasta de scan atualizada.");
    });

    this.els.chkOverwriteFiles.addEventListener("change", () => {
      this.scheduleAutoSave("Política de sobrescrita atualizada.");
    });

    this.els.inputDefaultTokens.addEventListener("input", () => {
      this.scheduleAutoSave("Limite padrão de tokens atualizado.", 300);
    });

    this.els.inputDefaultTokens.addEventListener("change", () => {
      this.scheduleAutoSave("Limite padrão de tokens atualizado.", 0);
    });
  }

  async loadConfig() {
    const cfg = await window.rimuscan.getConfig();
    this.patterns = [...(cfg.ignorePatterns || [])];
    this.els.inputDefaultTokens.value = cfg.defaultMaxTokens || 32000;
    this.els.chkSplitByFolder.checked = Boolean(cfg.splitByFolder);
    this.els.chkScanSubfolder.checked = Boolean(cfg.createScanSubfolder);
    this.els.chkOverwriteFiles.checked = cfg.overwriteFiles !== false;
    this.syncOutputDirUI(cfg.outputDir || "");
    this.renderPatterns();
  }

  scheduleAutoSave(feedbackMsg, delay = 150) {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.persistConfig(feedbackMsg);
    }, delay);
  }

  addPattern() {
    const val = this.els.inputPattern.value.trim();
    if (!val) return;

    if (!this.patterns.includes(val)) {
      this.patterns.push(val);
      this.renderPatterns();
      this.scheduleAutoSave(`Regra "${val}" adicionada e guardada.`);
    }
    this.els.inputPattern.value = "";
  }

  removePattern(pattern) {
    this.patterns = this.patterns.filter((p) => p !== pattern);
    this.renderPatterns();
    this.scheduleAutoSave(`Regra "${pattern}" removida e guardada.`);
  }

  renderPatterns() {
    if (this.patterns.length === 0) {
      this.els.patternsList.innerHTML = `<span style="color: var(--muted); font-size: 0.8rem;">Nenhuma exclusão configurada.</span>`;
      return;
    }

    this.els.patternsList.innerHTML = this.patterns
      .map(
        (pattern) => `
          <span class="tag-chip">
            <code>${pattern}</code>
            <button type="button" data-pattern="${pattern}" title="Remover ${pattern}">×</button>
          </span>
        `,
      )
      .join("");
  }

  syncOutputDirUI(dirPath) {
    const clean = (dirPath || "").trim();
    this.els.inputOutputDir.value = clean;
    this.els.btnOpenOutputDir.disabled = !clean;
    this.els.btnClearOutputDir.disabled = !clean;
  }

  async selectOutputDir() {
    const selected = await window.rimuscan.selectFolder();
    if (!selected) return;
    this.syncOutputDirUI(selected);
    await this.persistConfig("Pasta fixa de destino salva.");
  }

  async clearOutputDir() {
    this.syncOutputDirUI("");
    await this.persistConfig(
      "Pasta fixa removida. O diálogo de salvamento voltará a ser exibido.",
    );
  }

  async openOutputDir() {
    const targetDir = this.els.inputOutputDir.value.trim();
    if (!targetDir) return;
    const res = await window.rimuscan.openDirectory(targetDir);
    if (res?.opened) {
      this.els.status.textContent = `Pasta aberta: ${targetDir}`;
    } else {
      this.els.status.textContent =
        res?.error || "Não foi possível abrir a pasta fixa.";
    }
  }

  async persistConfig(
    feedbackMsg = "Configurações guardadas automaticamente.",
  ) {
    const defaultMaxTokens = Math.max(
      1000,
      Number(this.els.inputDefaultTokens.value) || 32000,
    );

    const saved = await window.rimuscan.saveConfig({
      ignorePatterns: this.patterns,
      defaultMaxTokens,
      splitByFolder: this.els.chkSplitByFolder.checked,
      createScanSubfolder: this.els.chkScanSubfolder.checked,
      overwriteFiles: this.els.chkOverwriteFiles.checked,
      outputDir: this.els.inputOutputDir.value.trim(),
    });

    this.patterns = [...(saved.ignorePatterns || this.patterns)];
    this.syncOutputDirUI(saved.outputDir || "");
    this.els.status.textContent = feedbackMsg;
  }

  async resetConfig() {
    clearTimeout(this.saveTimer);
    const cfg = await window.rimuscan.resetConfig();
    this.patterns = [...(cfg.ignorePatterns || [])];
    this.els.inputDefaultTokens.value = cfg.defaultMaxTokens || 32000;
    this.els.chkSplitByFolder.checked = Boolean(cfg.splitByFolder);
    this.els.chkScanSubfolder.checked = Boolean(cfg.createScanSubfolder);
    this.els.chkOverwriteFiles.checked = cfg.overwriteFiles !== false;
    this.syncOutputDirUI(cfg.outputDir || "");
    this.renderPatterns();
    this.els.status.textContent = "Configurações restauradas para o padrão.";
  }
}

new SettingsPageController();
