import { app, ipcMain, dialog, shell } from "electron";
import fs from "fs";
import path from "path";
import ProjectScanner, {
  DEFAULT_IGNORE_PATTERNS,
} from "../../core/ProjectScanner.js";
import PromptBuilder from "../../core/PromptBuilder.js";

class ScannerIPC {
  constructor() {
    this.storePath = path.join(app.getPath("userData"), "rimuscan-store.json");
    this.store = this._loadStore();
    this.projectScanner = new ProjectScanner({
      ignorePatterns: this.store.config.ignorePatterns,
    });
    this.promptBuilder = new PromptBuilder();
  }

  _defaultStore() {
    return {
      config: {
        ignorePatterns: [...DEFAULT_IGNORE_PATTERNS],
        defaultMaxTokens: 32000,
        splitByFolder: false,
      },
      history: [],
    };
  }

  _loadStore() {
    try {
      if (fs.existsSync(this.storePath)) {
        const raw = fs.readFileSync(this.storePath, "utf8");
        const parsed = JSON.parse(raw);
        return {
          config: {
            ...this._defaultStore().config,
            ...(parsed.config || {}),
          },
          history: Array.isArray(parsed.history) ? parsed.history : [],
        };
      }
    } catch {
      // Fallback para padrão
    }
    return this._defaultStore();
  }

  _saveStore() {
    fs.writeFileSync(
      this.storePath,
      JSON.stringify(this.store, null, 2),
      "utf8",
    );
  }

  _pushHistory(entry) {
    const filtered = this.store.history.filter(
      (item) => !(item.rootPath === entry.rootPath && item.type === entry.type),
    );
    filtered.unshift({
      id: Date.now().toString(36),
      timestamp: new Date().toISOString(),
      ...entry,
    });
    this.store.history = filtered.slice(0, 25);
    this._saveStore();
  }

  registerScannerIpc(mainWindow) {
    ipcMain.handle("dialog:select-folder", async () => {
      const result = await dialog.showOpenDialog(mainWindow, {
        properties: ["openDirectory"],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      return result.filePaths[0];
    });

    // Dentro de registerScannerIpc(mainWindow):
    ipcMain.handle("dialog:open-directory", async (_event, targetPath) => {
      if (!targetPath || typeof targetPath !== "string") {
        return { opened: false, error: "Nenhum diretório carregado." };
      }
      const errMsg = await shell.openPath(targetPath);
      return { opened: !errMsg, error: errMsg || null };
    });

    ipcMain.handle("scanner:get-modes", () => {
      return this.promptBuilder.getModesList();
    });

    ipcMain.handle("scanner:scan-folder", async (_event, folderPath) => {
      if (!folderPath || typeof folderPath !== "string") {
        throw new Error("Caminho de pasta inválido.");
      }
      this.projectScanner.setIgnorePatterns(this.store.config.ignorePatterns);
      const result = this.projectScanner.scan(folderPath);

      this._pushHistory({
        type: "scan",
        projectName: result.projectName,
        rootPath: result.rootPath,
        totalFiles: result.summary.totalFiles,
        readableFiles: result.summary.readableFiles,
      });

      return result;
    });

    ipcMain.handle("prompt:generate", async (_event, payload) => {
      const {
        rootPath,
        projectName,
        mode,
        userGoal,
        treeText,
        selectedPaths,
        options,
      } = payload || {};

      if (!rootPath) {
        throw new Error("Nenhuma pasta carregada.");
      }

      const loadedFiles = this.projectScanner.readSelectedFiles(
        selectedPaths || [],
        rootPath,
      );

      const mergedOptions = {
        splitByFolder: Boolean(this.store.config.splitByFolder),
        ...(options || {}),
      };

      const built = this.promptBuilder.build({
        projectName: projectName || path.basename(rootPath),
        mode,
        userGoal,
        treeText,
        files: loadedFiles,
        options: mergedOptions,
      });

      this._pushHistory({
        type: "prompt",
        projectName: projectName || path.basename(rootPath),
        rootPath,
        mode,
        filesCount: loadedFiles.length,
        approxTokens: built.approxTokens,
      });

      return built;
    });

    ipcMain.handle(
      "file:save-prompt",
      async (_event, { content, defaultName = "rimuscan-prompt.md" }) => {
        const result = await dialog.showSaveDialog(mainWindow, {
          defaultPath: defaultName,
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });

        if (result.canceled || !result.filePath) {
          return { saved: false };
        }

        fs.writeFileSync(result.filePath, content || "", "utf8");
        return { saved: true, filePath: result.filePath };
      },
    );

    ipcMain.handle("file:save-bundle", async (_event, { files = [] }) => {
      if (!Array.isArray(files) || files.length === 0) {
        return { saved: false };
      }

      switch (files.length) {
        case 1: {
          const single = files[0];
          const result = await dialog.showSaveDialog(mainWindow, {
            defaultPath: single.fileName,
            filters: [{ name: "Markdown", extensions: ["md"] }],
          });
          if (result.canceled || !result.filePath) return { saved: false };
          fs.writeFileSync(result.filePath, single.content || "", "utf8");
          return { saved: true, count: 1, targetPath: result.filePath };
        }

        default: {
          const dirResult = await dialog.showOpenDialog(mainWindow, {
            title: "Escolha a pasta onde os arquivos separados serão salvos",
            properties: ["openDirectory", "createDirectory"],
          });
          if (dirResult.canceled || dirResult.filePaths.length === 0) {
            return { saved: false };
          }

          const targetDir = dirResult.filePaths[0];
          for (const file of files) {
            const fullPath = path.join(targetDir, file.fileName);
            fs.writeFileSync(fullPath, file.content || "", "utf8");
          }
          return { saved: true, count: files.length, targetPath: targetDir };
        }
      }
    });

    ipcMain.handle("config:get", () => {
      return this.store.config;
    });

    ipcMain.handle("config:save", (_event, newConfig) => {
      const patterns = Array.isArray(newConfig?.ignorePatterns)
        ? newConfig.ignorePatterns.map((p) => p.trim()).filter(Boolean)
        : this.store.config.ignorePatterns;

      this.store.config = {
        ...this.store.config,
        ...newConfig,
        ignorePatterns: patterns,
      };
      this.projectScanner.setIgnorePatterns(this.store.config.ignorePatterns);
      this._saveStore();
      return this.store.config;
    });

    ipcMain.handle("config:reset", () => {
      this.store.config = this._defaultStore().config;
      this.projectScanner.setIgnorePatterns(this.store.config.ignorePatterns);
      this._saveStore();
      return this.store.config;
    });

    ipcMain.handle("history:get", () => {
      return this.store.history;
    });

    ipcMain.handle("history:clear", () => {
      this.store.history = [];
      this._saveStore();
      return [];
    });
  }
}

export default ScannerIPC;
