<div align="center">

<img src="./src/renderer/img/logo.png" alt="Logo rimuscan" width="120" />

# rimuscan

**Scanner de projetos em Electron para montar contextos e prompts prontos para IAs sem estourar o limite de tokens.**

</div>

---

## Visão Geral

O **rimuscan** lê a estrutura de pastas e arquivos de texto de um projeto local, permite selecionar exatamente o que importa, estima tokens e caracteres em tempo real e monta um prompt estruturado (em arquivo único ou separado por pasta) para copiar ou salvar em `.md`[cite: 1].

### Telas do Projeto

| Scanner & Prompt | Configurações (Auto-save) | Histórico |
| :---: | :---: | :---: |
| ![Tela do Scanner](./docs/screenshots/scanner.png) | ![Tela de Configurações](./docs/screenshots/settings.png) | ![Tela de Histórico](./docs/screenshots/history.png) |

> Substitua os caminhos em `./assets/...` e `./docs/screenshots/...` pelos arquivos reais do seu repositório.

---

## Principais Funcionalidades

* **Varredura inteligente de projetos:** ignora pastas e arquivos pesados ou desnecessários por padrão (`node_modules`, `.git`, `dist`, `build`, `*.log`, locks etc.) e identifica arquivos legíveis vs. binários ou acima do limite de tamanho[cite: 1].
* **Seleção por arquivo ou pasta:** marque/desmarque pastas inteiras de uma vez, pesquise por nome/caminho e veja estimativa de tokens por arquivo[cite: 1].
* **Modos de prompt orientados a tarefas:** arquitetura e fluxo, investigar bug, consertar erro, implementar funcionalidade, planejar funcionalidade, refatorar e handoff[cite: 1].
* **Economia de tokens e alerta de corte:** opção de incluir ou omitir a árvore de diretórios, remover quebras de linha, colapsar espaços extras e monitorar o risco de corte (`ok`, `warning`, `danger`) conforme o limite alvo[cite: 1].
* **Exportação flexível:** gere um único markdown ou divida por pasta (`rimuscan-(projeto).md` e `rimuscan-(projeto)-(pasta).md`), copie com um clique ou salve os arquivos[cite: 1].
* **Configurações com salvamento automático:** alterações em separação por pasta, regras de exclusão e limite padrão de tokens são salvas automaticamente, com botão para restaurar padrões[cite: 1].
* **Histórico local:** mantém os últimos 25 registros de escaneamentos e prompts gerados com reabertura rápida no scanner[cite: 1].

---

## Estrutura do Projeto

```text
rimuscan/
├── src/
│   ├── core/
│   │   ├── ProjectScanner.js     # Varredura de pastas, filtros, leitura e contagem de tokens
│   │   └── PromptBuilder.js      # Montagem do prompt, modos, economia e divisão por pasta
│   ├── main/
│   │   ├── ipc/
│   │   │   └── scanner.ipc.js    # Handlers IPC, persistência JSON e diálogos do sistema
│   │   ├── main.js               # Janela e ciclo de vida do Electron
│   │   └── preload.cjs           # Ponte segura (contextBridge) para o renderer
│   └── renderer/
│       ├── js/
│       │   ├── components/       # CutoffAlert.js, FileListView.js
│       │   └── pages/            # index.js, settings.js, history.js
│       ├── pages/                # index.html, settings.html, history.html
│       └── styles/               # Estilos modulares (reset, components, pages)
├── tests/
├── package.json
└── README.md
```[cite: 1]

---

## Como Rodar em Desenvolvimento

Pré-requisito: **Node.js** instalado.

```bash
# 1. Instale as dependências
npm install

# 2. Inicie a aplicação em modo desenvolvimento
npm start
```[cite: 1]

---

## Gerar Executável Portátil (Windows)

```bash
# Gera o executável portátil em dist/
npm run build:portable
```

Para testar o pacote extraído sem gerar o executável final:

```bash
npm run build:dir
```[cite: 1]