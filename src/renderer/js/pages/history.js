class HistoryPageController {
  constructor() {
    this.alertTimer = null;
    this.els = {
      historyAlert: document.getElementById("history-alert"),
      historyList: document.getElementById("history-list"),
      btnClearHistory: document.getElementById("btn-clear-history"),
      status: document.getElementById("history-status"),
    };

    this.init();
  }

  async init() {
    this.els.btnClearHistory.addEventListener("click", () =>
      this.clearHistory(),
    );
    await this.loadHistory();
  }

  showTopAlert(message) {
    if (!this.els.historyAlert) return;
    clearTimeout(this.alertTimer);
    this.els.historyAlert.textContent = message;
    this.els.historyAlert.classList.add("is-visible");
    this.alertTimer = setTimeout(() => {
      this.els.historyAlert.classList.remove("is-visible");
    }, 3500);
  }

  async loadHistory() {
    const items = await window.rimuscan.getHistory();
    if (!items || items.length === 0) {
      this.els.historyList.innerHTML = `
        <div class="history-card">
          <div class="history-info">
            <h3>Nenhum registro no histórico ainda</h3>
            <p>Escaneie um projeto ou gere um prompt para vê-los aqui.</p>
          </div>
        </div>
      `;
      return;
    }

    this.els.historyList.innerHTML = items
      .map((item) => {
        const date = new Date(item.timestamp).toLocaleString("pt-BR");
        const isPrompt = item.type === "prompt";
        const badge = isPrompt ? "Prompt gerado" : "Pasta escaneada";
        const detail = isPrompt
          ? `${item.filesCount} arquivos • ~${Number(item.approxTokens || 0).toLocaleString("pt-BR")} tokens • ${date}`
          : `${item.totalFiles} arquivos (${item.readableFiles} legíveis) • ${date}`;

        return `
          <div class="history-card">
            <div class="history-info">
              <h3><span class="badge">${badge}</span>${item.projectName}</h3>
              <p>${item.rootPath}</p>
              <p>${detail}</p>
            </div>
            <button class="btn btn-secondary" type="button" data-reopen="${item.rootPath}">
              Abrir no Scanner
            </button>
          </div>
        `;
      })
      .join("");

    this.els.historyList
      .querySelectorAll("button[data-reopen]")
      .forEach((btn) => {
        btn.addEventListener("click", () => {
          const targetPath = btn.getAttribute("data-reopen");
          localStorage.setItem("rimuscan:reopenPath", targetPath);
          window.location.href = "./index.html";
        });
      });
  }

  async clearHistory() {
    await window.rimuscan.clearHistory();
    this.els.status.textContent = "Histórico limpo.";
    this.showTopAlert("Histórico limpo com sucesso!");
    await this.loadHistory();
  }
}

new HistoryPageController();
