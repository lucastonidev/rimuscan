import FileListView from "../components/FileListView.js";
import CutoffAlert from "../components/CutoffAlert.js";

class ScannerPageController {
  constructor() {
    this.state = {
      scanData: null,
      selectedPaths: new Set(),
      promptText: "",
      generatedFiles: [],
      splitByFolder: false,
      lastSavedDir: null,
    };

    this.alertTimer = null;

    this.els = {
      scannerAlert: document.getElementById("scanner-alert"),
      btnSelectFolder: document.getElementById("btn-select-folder"),
      btnGoDirectory: document.getElementById("btn-go-directory"),
      folderPath: document.getElementById("folder-path"),
      splitModeBadge: document.getElementById("split-mode-badge"),
      modeSelect: document.getElementById("mode-select"),
      aiPresetSelect: document.getElementById("ai-preset-select"),
      customTokenLimit: document.getElementById("custom-token-limit"),
      optIncludeTree: document.getElementById("opt-include-tree"),
      optRemoveBreaks: document.getElementById("opt-remove-breaks"),
      optCollapseSpaces: document.getElementById("opt-collapse-spaces"),
      userGoal: document.getElementById("user-goal"),
      fileSearch: document.getElementById("file-search"),
      fileList: document.getElementById("file-list"),
      selectedCount: document.getElementById("selected-count"),
      btnSelectAll: document.getElementById("btn-select-all"),
      btnClearAll: document.getElementById("btn-clear-all"),
      btnGenerate: document.getElementById("btn-generate"),
      btnCopy: document.getElementById("btn-copy"),
      btnSave: document.getElementById("btn-save"),
      cutoffBanner: document.getElementById("cutoff-banner"),
      promptOutput: document.getElementById("prompt-output"),
      tokenEstimate: document.getElementById("token-estimate"),
      charEstimate: document.getElementById("char-estimate"),
      statusBar: document.getElementById("status-bar"),
    };

    this.cutoffAlert = new CutoffAlert(this.els.cutoffBanner);
    this.fileListView = new FileListView(this.els.fileList, () =>
      this.updateSelectedCounter(),
    );

    this.init();
  }

  async init() {
    this.bindEvents();
    await this.loadModes();
    await this.loadSavedConfig();

    const reopenPath = localStorage.getItem("rimuscan:reopenPath");
    if (reopenPath) {
      localStorage.removeItem("rimuscan:reopenPath");
      await this.scanDirectory(reopenPath);
    }
  }

  bindEvents() {
    this.els.btnSelectFolder.addEventListener("click", () =>
      this.handleSelectFolder(),
    );
    this.els.btnGoDirectory.addEventListener("click", () =>
      this.handleGoDirectory(),
    );
    this.els.btnSelectAll.addEventListener("click", () =>
      this.selectAllReadable(),
    );
    this.els.btnClearAll.addEventListener("click", () => this.clearSelection());
    this.els.btnGenerate.addEventListener("click", () =>
      this.handleGeneratePrompt(),
    );
    this.els.btnCopy.addEventListener("click", () => this.handleCopyPrompt());
    this.els.btnSave.addEventListener("click", () => this.handleSaveBundle());

    this.els.fileSearch.addEventListener("input", (e) => {
      this.fileListView.setSearchQuery(e.target.value);
    });

    this.els.aiPresetSelect.addEventListener("change", () => {
      const preset = this.els.aiPresetSelect.value;
      switch (preset) {
        case "custom":
          this.els.customTokenLimit.style.display = "block";
          break;
        default:
          this.els.customTokenLimit.style.display = "none";
          break;
      }

      if (this.state.promptText) {
        this.updateMetrics(this.state.promptText);
      }
    });

    this.els.customTokenLimit.addEventListener("input", () => {
      if (this.state.promptText) {
        this.updateMetrics(this.state.promptText);
      }
    });

    this.els.promptOutput.addEventListener("input", (e) => {
      this.state.promptText = e.target.value;
      this.updateMetrics(this.state.promptText);
    });
  }

  setStatus(msg) {
    this.els.statusBar.textContent = msg;
  }

  async loadModes() {
    if (!window.rimuscan?.getModes) return;
    const modes = await window.rimuscan.getModes();
    this.els.modeSelect.innerHTML = modes
      .map((m) => `<option value="${m.id}">${m.label}</option>`)
      .join("");
  }

  async loadSavedConfig() {
    if (!window.rimuscan?.getConfig) return;
    const cfg = await window.rimuscan.getConfig();
    if (cfg?.defaultMaxTokens) {
      this.els.customTokenLimit.value = cfg.defaultMaxTokens;
    }

    this.state.splitByFolder = Boolean(cfg?.splitByFolder);
    switch (this.state.splitByFolder) {
      case true:
        this.els.splitModeBadge.textContent = "Saída: separado por pasta";
        break;
      default:
        this.els.splitModeBadge.textContent = "Saída: arquivo único";
        break;
    }
  }

  getMaxTokens() {
    switch (this.els.aiPresetSelect.value) {
      case "custom":
        return Math.max(1000, Number(this.els.customTokenLimit.value) || 32000);
      default: {
        const parsed = parseInt(this.els.aiPresetSelect.value, 10);
        return Number.isNaN(parsed) ? 32000 : parsed;
      }
    }
  }

  async handleSelectFolder() {
    const folderPath = await window.rimuscan.selectFolder();
    if (!folderPath) {
      this.setStatus("Seleção de pasta cancelada.");
      return;
    }
    await this.scanDirectory(folderPath);
  }

  async scanDirectory(folderPath) {
    try {
      this.els.folderPath.textContent = folderPath;
      this.setStatus("Escaneando pasta...");

      const scanData = await window.rimuscan.scanFolder(folderPath);
      this.state.scanData = scanData;
      this.state.selectedPaths.clear();

      for (const file of scanData.files) {
        if (file.isReadable) {
          this.state.selectedPaths.add(file.path);
        }
      }

      this.fileListView.setData(scanData.items, this.state.selectedPaths);
      this.updateSelectedCounter();
      this.els.btnGenerate.disabled = false;
      this.setStatus(
        `Projeto "${scanData.projectName}" carregado (${scanData.files.length} arquivos encontrados).`,
      );
    } catch (error) {
      this.setStatus(`Erro ao escanear: ${error.message}`);
    }
  }

  selectAllReadable() {
    if (!this.state.scanData) return;
    this.state.selectedPaths.clear();
    for (const file of this.state.scanData.files) {
      if (file.isReadable) {
        this.state.selectedPaths.add(file.path);
      }
    }
    this.fileListView.render();
    this.updateSelectedCounter();
  }

  clearSelection() {
    this.state.selectedPaths.clear();
    this.fileListView.render();
    this.updateSelectedCounter();
  }

  updateSelectedCounter() {
    this.els.selectedCount.textContent = String(this.state.selectedPaths.size);
  }

  updateMetrics(text) {
    const chars = (text || "").length;
    const tokens = Math.ceil(chars / 4);
    const maxTokens = this.getMaxTokens();

    this.els.charEstimate.textContent = `${chars.toLocaleString("pt-BR")} chars`;
    this.els.tokenEstimate.textContent = tokens.toLocaleString("pt-BR");

    const evaluation = this.cutoffAlert.evaluate(tokens, maxTokens);
    this.cutoffAlert.render(evaluation.level, evaluation.message);
  }

  async handleGeneratePrompt() {
    if (!this.state.scanData) return;

    try {
      this.setStatus("Montando prompt...");
      const options = {
        includeTree: this.els.optIncludeTree.checked,
        removeLineBreaks: this.els.optRemoveBreaks.checked,
        collapseSpaces: this.els.optCollapseSpaces.checked,
        splitByFolder: Boolean(this.state.splitByFolder),
        maxTokens: this.getMaxTokens(),
      };

      const result = await window.rimuscan.generatePrompt({
        rootPath: this.state.scanData.rootPath,
        projectName: this.state.scanData.projectName,
        mode: this.els.modeSelect.value,
        userGoal: this.els.userGoal.value,
        treeText: this.state.scanData.treeText,
        selectedPaths: Array.from(this.state.selectedPaths),
        options,
      });

      this.state.promptText = result.promptText;
      this.state.generatedFiles = result.generatedFiles || [];
      this.els.promptOutput.value = result.promptText;
      this.els.btnCopy.disabled = false;
      this.els.btnSave.disabled = false;
      this.updateMetrics(result.promptText);

      if (result.cutoff?.message) {
        this.cutoffAlert.render(result.cutoff.level, result.cutoff.message);
      }

      const count = this.state.generatedFiles.length;
      this.setStatus(
        count > 1
          ? `Gerados ${count} arquivos (${this.state.generatedFiles.map((f) => f.fileName).join(", ")}).`
          : `Prompt gerado (${this.state.generatedFiles[0]?.fileName || "arquivo único"}).`,
      );
    } catch (error) {
      this.setStatus(`Erro ao gerar prompt: ${error.message}`);
    }
  }

  async handleCopyPrompt() {
    if (!this.els.promptOutput.value) return;
    await navigator.clipboard.writeText(this.els.promptOutput.value);
    this.setStatus("Conteúdo copiado para a área de transferência!");
  }

  async handleSaveBundle() {
    if (this.state.generatedFiles.length === 0) return;

    // Se o usuário editou manualmente no textarea no modo arquivo único, reflete a edição
    if (this.state.generatedFiles.length === 1) {
      this.state.generatedFiles[0].content = this.els.promptOutput.value;
    }

    const res = await window.rimuscan.saveBundle({
      files: this.state.generatedFiles,
    });

    switch (Boolean(res?.saved)) {
      case true:
        this.state.lastSavedDir =
          res.count > 1
            ? res.targetPath
            : res.targetPath.replace(/[/\\][^/\\]+$/, "");
        this.setStatus(
          res.count > 1
            ? `${res.count} arquivos salvos em ${res.targetPath}`
            : `Salvo em ${res.targetPath}`,
        );
        break;
      default:
        this.setStatus("Salvamento cancelado.");
        break;
    }
  }

  async handleGoDirectory() {
    const targetDir = this.state.lastSavedDir || this.state.scanData?.rootPath;
    if (!targetDir) {
      this.setStatus("Nenhuma pasta carregada para abrir no diretório.");
      return;
    }
    const res = await window.rimuscan.openDirectory(targetDir);
    if (res?.opened) {
      this.setStatus(`Diretório aberto: ${targetDir}`);
    } else {
      this.setStatus(res?.error || "Não foi possível abrir o diretório.");
    }
  }
  
  showTopAlert(message) {
    if (!this.els.scannerAlert) return;
    clearTimeout(this.alertTimer);
    this.els.scannerAlert.textContent = message;
    this.els.scannerAlert.classList.add("is-visible");
    this.alertTimer = setTimeout(() => {
      this.els.scannerAlert.classList.remove("is-visible");
    }, 3500);
  }

  clearSelection() {
    this.state.selectedPaths.clear();
    this.fileListView.render();
    this.updateSelectedCounter();
    this.showTopAlert("Seleção de arquivos limpa com sucesso!");
  }
}

new ScannerPageController();
