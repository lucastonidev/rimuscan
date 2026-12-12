export default class CutoffAlert {
  constructor(bannerEl) {
    this.bannerEl = bannerEl;
  }

  evaluate(tokens, maxTokens) {
    const safeLimit = Math.max(1000, Number(maxTokens) || 32000);
    const ratio = tokens / safeLimit;

    if (ratio >= 1) {
      return {
        level: "danger",
        message: `Alto risco de corte: ~${tokens.toLocaleString("pt-BR")} tokens atingem ou passam do limite alvo de ${safeLimit.toLocaleString("pt-BR")}.`,
      };
    }

    if (ratio >= 0.8) {
      return {
        level: "warning",
        message: `Atenção: ~${tokens.toLocaleString("pt-BR")} tokens já passaram de 80% do limite alvo (${safeLimit.toLocaleString("pt-BR")}).`,
      };
    }

    return {
      level: "ok",
      message: `Dentro do limite alvo (${tokens.toLocaleString("pt-BR")} / ${safeLimit.toLocaleString("pt-BR")} tokens estimados).`,
    };
  }

  render(level, message) {
    if (!this.bannerEl) return;
    this.bannerEl.className = `cutoff-banner cutoff-${level || "ok"}`;
    this.bannerEl.textContent = message;
  }
}
