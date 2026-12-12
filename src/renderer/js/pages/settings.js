class SettingsPageController {
  constructor() {
    this.patterns = [];
    this.saveTimer = null;

    this.els = {
      chkSplitByFolder: document.getElementById("chk-split-by-folder"),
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
    });

    this.patterns = [...(saved.ignorePatterns || this.patterns)];
    this.els.status.textContent = feedbackMsg;
  }

  async resetConfig() {
    clearTimeout(this.saveTimer);
    const cfg = await window.rimuscan.resetConfig();
    this.patterns = [...(cfg.ignorePatterns || [])];
    this.els.inputDefaultTokens.value = cfg.defaultMaxTokens || 32000;
    this.els.chkSplitByFolder.checked = Boolean(cfg.splitByFolder);
    this.renderPatterns();
    this.els.status.textContent = "Configurações restauradas para o padrão.";
  }
}

new SettingsPageController();
