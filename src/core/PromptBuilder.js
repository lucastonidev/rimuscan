class PromptBuilder {
  constructor() {
    this.modes = {
      architecture: {
        label: "Entender arquitetura e fluxo",
        instruction:
          "Analise a estrutura e os arquivos fornecidos. Explique como os módulos se conectam, o fluxo principal de dados e onde ficam os pontos críticos.",
      },
      debug: {
        label: "Investigar bug / erro",
        instruction:
          "Ajude a identificar a causa raiz do problema descrito com base apenas nos arquivos enviados. Aponte o arquivo/trecho provável e proponha a correção mais direta.",
      },
      fix_error: {
        label: "Consertar erro",
        instruction:
          "Identifique e corrija diretamente o erro apontado com base nos arquivos enviados, explicando o motivo da falha e mostrando o código corrigido sem quebrar o restante.",
      },
      new_feature: {
        label: "Implementar nova funcionalidade",
        instruction:
          "Implemente a nova funcionalidade solicitada seguindo a arquitetura, convenções e padrões já usados no projeto, indicando os arquivos criados ou alterados.",
      },
      feature: {
        label: "Planejar / estruturar funcionalidade",
        instruction:
          "Proponha como implementar a funcionalidade solicitada respeitando o estilo, a estrutura e os padrões já existentes no projeto. Mostre os arquivos afetados e o código necessário.",
      },
      refactor: {
        label: "Refatorar / melhorar código",
        instruction:
          "Sugira refatorações práticas para legibilidade, manutenibilidade e organização sem alterar o comportamento esperado. Evite reescritas desnecessárias.",
      },
      handoff: {
        label: "Continuar de onde parei",
        instruction:
          "Resuma o estado atual do código enviado, o que já está encaminhado e quais são os próximos passos lógicos para continuar o desenvolvimento.",
      },
      agent: {
        label: "Gerar prompt para Agente",
        instruction:
          "Com base nos arquivos fornecidos e na demanda informada, gere um briefing operacional estruturado e pronto para execução autônoma por um agente de código (ex.: Claude Code, Antigravity, OpenCode). Organize explicitamente em: " +
          "1) Objetivo e escopo da tarefa; " +
          "2) Arquivos alvo (a criar ou modificar e o que muda em cada um); " +
          "3) Arquivos apenas de referência (leitura/consulta para manter padrões e contratos, sem edição); " +
          "4) Restrições e o que não tocar (módulos, dependências, contratos públicos ou comportamentos que devem permanecer intactos); " +
          "5) Critérios de validação (testes, comandos, verificações manuais ou cenários esperados para considerar a tarefa concluída). " +
          "Baseie-se apenas no código fornecido e na demanda descrita; não invente caminhos, funções ou comandos inexistentes.",
      },
    };

    this.rules = {
      standard: [
        "- Seja direto, técnico e objetivo. Não invente arquivos, caminhos ou funções que não existem no contexto acima.",
      ],
      browserChat: {
        label: "Modo Chat / Navegador (edição pontual)",
        instruction:
          "Responda de forma concisa. Agrupe as alterações por arquivo alvo mostrando apenas os trechos modificados (com contexto mínimo para localizar onde aplicar), liste explicitamente eventuais novos arquivos ou pastas a criar e sugira comandos shell úteis coerentes com a estrutura e os scripts/dependências do projeto.",
      },
      diagnoseFirst: {
        label: "Diagnóstico primeiro",
        instruction:
          "Antes de escrever ou propor código completo, aponte exatamente o(s) arquivo(s), linha(s) ou trecho(s) envolvido(s) e explique a causa raiz do comportamento.",
      },
      minimalDiff: {
        label: "Mínimo diff / cirúrgico",
        instruction:
          "Altere apenas o necessário ao escopo; não reescreva arquivos inteiros nem mude padrões fora do escopo.",
      },
    };
  }

  getModesList() {
    return Object.entries(this.modes).map(([id, cfg]) => ({
      id,
      label: cfg.label,
    }));
  }

  slugify(name) {
    return (
      (name || "projeto")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-")
        .replace(/^-+|-+$/g, "") || "projeto"
    );
  }

  buildFileName(projectName, folderName = "") {
    const base = `rimuscan-${this.slugify(projectName)}`;
    if (!folderName) return `${base}.md`;
    return `${base}-${this.slugify(folderName)}.md`;
  }

  applyTokenSaving(
    text,
    { collapseSpaces = false, removeLineBreaks = false } = {},
  ) {
    if (!text) return "";
    if (!collapseSpaces && !removeLineBreaks) return text;

    let result = text;

    if (collapseSpaces) {
      result = result.replace(/[^\S\r\n]+/g, " ");
      result = result.replace(/ *\n */g, "\n");
      result = result.replace(/\n{3,}/g, "\n\n");
    }

    if (removeLineBreaks) {
      result = result.replace(/[\r\n]+/g, " ");
      result = result.replace(/[^\S\r\n]{2,}/g, " ");
    }

    result = result.trim();
    return result.length < text.length ? result : text;
  }

  getRiskLevel(ratio) {
    switch (true) {
      case ratio >= 1:
        return "danger";
      case ratio >= 0.8:
        return "warning";
      default:
        return "ok";
    }
  }

  evaluateCutoffRisk(approxTokens, maxTokens = 32000) {
    const safeLimit = Math.max(1000, Number(maxTokens) || 32000);
    const ratio = approxTokens / safeLimit;
    const level = this.getRiskLevel(ratio);

    switch (level) {
      case "danger":
        return {
          level,
          ratio,
          message: `Alto risco de corte/falha: ~${approxTokens.toLocaleString("pt-BR")} tokens atingem ou passam do limite alvo de ${safeLimit.toLocaleString("pt-BR")}.`,
        };
      case "warning":
        return {
          level,
          ratio,
          message: `Atenção: ~${approxTokens.toLocaleString("pt-BR")} tokens já passaram de 80% do limite alvo (${safeLimit.toLocaleString("pt-BR")}).`,
        };
      default:
        return {
          level: "ok",
          ratio,
          message: `Dentro do limite alvo (${approxTokens.toLocaleString("pt-BR")} / ${safeLimit.toLocaleString("pt-BR")} tokens estimados).`,
        };
    }
  }

  formatFileBlocks(files, savingOpts, { ignoreCache = false } = {}) {
    return files.map((file) => {
      if (file.skippedReason || file.content === null) {
        return `### \`${file.path}\`\n> *Ignorado no conteúdo:* ${file.skippedReason || "indisponível"}`;
      }
      if (!ignoreCache && file.unchanged) {
        return `### \`${file.path}\`\n> *Sem alterações desde o último envio.* A versão enviada anteriormente nesta conversa continua válida.`;
      }
      const lang = file.extension === "none" ? "" : file.extension;
      const processedContent = this.applyTokenSaving(file.content, savingOpts);
      return `### \`${file.path}\`\n\`\`\`${lang}\n${processedContent}\n\`\`\``;
    });
  }

  groupFilesByTopFolder(files) {
    const groups = new Map();

    for (const file of files) {
      const parts = file.path.split("/");
      const folderKey = parts.length > 1 ? parts[0] : "raiz";
      if (!groups.has(folderKey)) {
        groups.set(folderKey, []);
      }
      groups.get(folderKey).push(file);
    }

    return groups;
  }

  buildResponseGuidelines({
    chatMode = false,
    diagnoseFirst = false,
    minimalDiff = false,
  } = {}) {
    const rules = [this.rules.standard[0]];

    if (chatMode) {
      rules.push(
        `- **${this.rules.browserChat.label}:** ${this.rules.browserChat.instruction}`,
      );
    }

    if (diagnoseFirst) {
      rules.push(
        `- **${this.rules.diagnoseFirst.label}:** ${this.rules.diagnoseFirst.instruction}`,
      );
    }

    if (minimalDiff) {
      rules.push(
        "- **Mínimo diff / cirúrgico:** Faça apenas as alterações estritamente necessárias ao escopo solicitado. Não reescreva arquivos inteiros nem altere estilos, nomes, assinaturas ou padrões existentes fora do escopo.",
      );
    }

    return `## Diretriz de Resposta\n${rules.join("\n")}`;
  }

  build({
    projectName,
    mode = "architecture",
    userGoal = "",
    treeText = "",
    files = [],
    options = {},
  }) {
    const {
      includeTree = true,
      collapseSpaces = false,
      removeLineBreaks = false,
      chatMode = false,
      diagnoseFirst = false,
      minimalDiff = false,
      splitByFolder = false,
      ignoreCache = false,
      maxTokens = 32000,
    } = options;

    const savingOpts = { collapseSpaces, removeLineBreaks };
    const cacheOpts = { ignoreCache: Boolean(ignoreCache) };
    const responseGuidelines = this.buildResponseGuidelines({
      chatMode,
      diagnoseFirst,
      minimalDiff,
    });
    const modeConfig = this.modes[mode] || this.modes.architecture;
    const cleanGoal = (userGoal || "").trim();

    // Monta o cabeçalho/prompt principal
    const headerSections = [
      `# Contexto do Projeto: ${projectName}`,
      `**Objetivo:** ${modeConfig.instruction}`,
    ];

    if (cleanGoal) {
      headerSections.push(`## Demanda / Problema Atual\n${cleanGoal}`);
    }

    if (includeTree && treeText) {
      headerSections.push(
        `## Estrutura de Pastas\n\`\`\`text\n${treeText}\n\`\`\``,
      );
    }

    const generatedFiles = [];

    switch (Boolean(splitByFolder)) {
      case true: {
        const groups = this.groupFilesByTopFolder(files);
        const manifestList = Array.from(groups.entries()).map(
          ([folder, groupFiles]) =>
            `- \`${this.buildFileName(projectName, folder)}\` (${groupFiles.length} arquivo(s))`,
        );

        headerSections.push(
          manifestList.length > 0
            ? `## Pacotes de Arquivos Separados por Pasta\n${manifestList.join("\n")}`
            : "## Pacotes de Arquivos Separados por Pasta\n*Nenhum arquivo selecionado.*",
        );
        headerSections.push(responseGuidelines);

        const mainContent = this.applyTokenSaving(
          headerSections.join("\n\n"),
          savingOpts,
        );
        generatedFiles.push({
          fileName: this.buildFileName(projectName),
          folder: null,
          content: mainContent,
          approxTokens: Math.ceil(mainContent.length / 4),
        });

        for (const [folder, groupFiles] of groups.entries()) {
          const blocks = this.formatFileBlocks(
            groupFiles,
            savingOpts,
            cacheOpts,
          );
          const rawSection = [
            `# ${projectName} — Pasta: \`${folder}\``,
            `## Arquivos (${groupFiles.length})`,
            blocks.join("\n\n"),
          ].join("\n\n");

          const content = this.applyTokenSaving(rawSection, savingOpts);
          generatedFiles.push({
            fileName: this.buildFileName(projectName, folder),
            folder,
            content,
            approxTokens: Math.ceil(content.length / 4),
          });
        }
        break;
      }

      case false:
      default: {
        if (files.length > 0) {
          const fileBlocks = this.formatFileBlocks(
            files,
            savingOpts,
            cacheOpts,
          );
          headerSections.push(
            `## Arquivos Selecionados\n\n${fileBlocks.join("\n\n")}`,
          );
        } else {
          headerSections.push(
            "## Arquivos Selecionados\n*Nenhum arquivo selecionado.*",
          );
        }

        headerSections.push(responseGuidelines);

        const singleContent = this.applyTokenSaving(
          headerSections.join("\n\n"),
          savingOpts,
        );
        generatedFiles.push({
          fileName: this.buildFileName(projectName),
          folder: null,
          content: singleContent,
          approxTokens: Math.ceil(singleContent.length / 4),
        });
        break;
      }
    }

    const previewText = generatedFiles
      .map((f) =>
        generatedFiles.length > 1
          ? `===== ARQUIVO: ${f.fileName} (~${f.approxTokens} tokens) =====\n\n${f.content}`
          : f.content,
      )
      .join("\n\n\n");

    const totalTokens = generatedFiles.reduce(
      (acc, f) => acc + f.approxTokens,
      0,
    );
    const maxFileTokens = generatedFiles.reduce(
      (max, f) => Math.max(max, f.approxTokens),
      0,
    );

    // Quando separado por pasta, avalia o risco pelo maior arquivo individual gerado
    const evaluatedTokens = splitByFolder ? maxFileTokens : totalTokens;
    const cutoff = this.evaluateCutoffRisk(evaluatedTokens, maxTokens);

    return {
      promptText: previewText,
      generatedFiles,
      approxTokens: totalTokens,
      charCount: previewText.length,
      cutoff,
    };
  }
}

export default PromptBuilder;
