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
        outputDir: "",
        createScanSubfolder: false,
        overwriteFiles: true,
      },
      history: [],
      snapshots: {},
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
          snapshots:
            parsed.snapshots &&
            typeof parsed.snapshots === "object" &&
            !Array.isArray(parsed.snapshots)
              ? parsed.snapshots
              : {},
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

  _getSnapshotKey(rootPath) {
    return path.resolve(rootPath);
  }

  _getSnapshot(rootPath) {
    const key = this._getSnapshotKey(rootPath);
    const entry = this.store.snapshots?.[key];
    return entry && entry.files && typeof entry.files === "object"
      ? entry
      : { updatedAt: null, files: {} };
  }

  _saveSnapshot(rootPath, loadedFiles) {
    const key = this._getSnapshotKey(rootPath);
    const previous = this._getSnapshot(rootPath);
    const files = { ...previous.files };

    for (const file of loadedFiles) {
      if (file.content !== null && file.contentHash) {
        const normPath = file.path.replace(/\\/g, "/");
        files[normPath] = {
          contentHash: file.contentHash,
          approxTokens: file.tokens || 0,
        };
      }
    }

    if (!this.store.snapshots || typeof this.store.snapshots !== "object") {
      this.store.snapshots = {};
    }

    this.store.snapshots[key] = {
      updatedAt: new Date().toISOString(),
      files,
    };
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

  _resolveTargetDir(configuredDir, projectName) {
    if (!this.store.config.createScanSubfolder) {
      return configuredDir;
    }
    const slug =
      (projectName || "projeto")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-_]+/g, "-")
        .replace(/^-+|-+$/g, "") || "projeto";

    return path.join(configuredDir, `${slug}`);
  }

  _resolveOutputFilePath(targetDir, fileName) {
    const candidate = path.join(targetDir, fileName);
    if (
      this.store.config.overwriteFiles !== false ||
      !fs.existsSync(candidate)
    ) {
      return candidate;
    }
    const ext = path.extname(fileName);
    const base = path.basename(fileName, ext);
    let counter = 2;
    while (fs.existsSync(path.join(targetDir, `${base}-v${counter}${ext}`))) {
      counter += 1;
    }
    return path.join(targetDir, `${base}-v${counter}${ext}`);
  }

  registerScannerIpc(mainWindow) {
    ipcMain.handle("dialog:select-folder", async () => {
      const result = await dialog.showOpenDialog(mainWindow, {
        properties: ["openDirectory"],
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      return result.filePaths[0];
    });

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
      const snapshot = this._getSnapshot(result.rootPath);

      for (const file of result.files) {
        const prev = snapshot.files[file.path];
        file.unchanged = Boolean(
          prev && file.contentHash && prev.contentHash === file.contentHash,
        );
      }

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
        forcedPaths = [],
        options,
      } = payload || {};

      if (!rootPath) {
        throw new Error("Nenhuma pasta carregada.");
      }

      const loadedFiles = this.projectScanner.readSelectedFiles(
        selectedPaths || [],
        rootPath,
        forcedPaths,
      );

      const previousSnapshot = this._getSnapshot(rootPath);
      const filesWithCacheStatus = loadedFiles.map((file) => {
        const normPath = file.path.replace(/\\/g, "/");
        const prev = previousSnapshot.files[normPath];
        const unchanged = Boolean(
          prev && file.contentHash && prev.contentHash === file.contentHash,
        );
        return {
          ...file,
          unchanged,
        };
      });

      const mergedOptions = {
        splitByFolder: Boolean(this.store.config.splitByFolder),
        ...(options || {}),
      };

      const built = this.promptBuilder.build({
        projectName: projectName || path.basename(rootPath),
        mode,
        userGoal,
        treeText,
        files: filesWithCacheStatus,
        options: mergedOptions,
      });

      const ignoreCache = Boolean(mergedOptions.ignoreCache);
      const unchangedCount = filesWithCacheStatus.filter(
        (f) => f.unchanged && f.content !== null,
      ).length;
      const tokensWithCache = built.approxTokens;
      let tokensWithoutCache = tokensWithCache;

      if (!ignoreCache && unchangedCount > 0) {
        const builtWithoutCache = this.promptBuilder.build({
          projectName: projectName || path.basename(rootPath),
          mode,
          userGoal,
          treeText,
          files: filesWithCacheStatus,
          options: { ...mergedOptions, ignoreCache: true },
        });
        tokensWithoutCache = builtWithoutCache.approxTokens;
      }

      const savedTokens = Math.max(0, tokensWithoutCache - tokensWithCache);
      const savedPercent =
        tokensWithoutCache > 0
          ? Math.round((savedTokens / tokensWithoutCache) * 100)
          : 0;

      const cacheStats = {
        tokensWithCache,
        tokensWithoutCache,
        savedTokens,
        savedPercent,
        unchangedCount,
        ignoreCache,
      };

      const hasCompression = Boolean(
        mergedOptions.collapseSpaces || mergedOptions.removeLineBreaks,
      );
      let filterSavedTokens = 0;
      if (hasCompression) {
        const builtUncompressed = this.promptBuilder.build({
          projectName: projectName || path.basename(rootPath),
          mode,
          userGoal,
          treeText,
          files: filesWithCacheStatus,
          options: {
            ...mergedOptions,
            collapseSpaces: false,
            removeLineBreaks: false,
          },
        });
        filterSavedTokens = Math.max(
          0,
          builtUncompressed.approxTokens - built.approxTokens,
        );
      }

      const filterStats = {
        active: hasCompression,
        savedTokens: filterSavedTokens,
      };

      this._saveSnapshot(rootPath, loadedFiles);

      this._pushHistory({
        type: "prompt",
        projectName: projectName || path.basename(rootPath),
        rootPath,
        mode,
        filesCount: loadedFiles.length,
        approxTokens: built.approxTokens,
      });

      return { ...built, cacheStats, filterStats };
    });

    ipcMain.handle(
      "file:save-prompt",
      async (_event, { content, defaultName = "rimuscan-prompt.md" }) => {
        const configuredDir = (this.store.config.outputDir || "").trim();
        if (configuredDir) {
          const targetDir = this._resolveTargetDir(configuredDir, defaultName);
          fs.mkdirSync(targetDir, { recursive: true });
          const fullPath = this._resolveOutputFilePath(targetDir, defaultName);
          fs.writeFileSync(fullPath, content || "", "utf8");
          return { saved: true, count: 1, filePath: fullPath };
        }

        const result = await dialog.showSaveDialog(mainWindow, {
          defaultPath: defaultName,
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });

        if (result.canceled || !result.filePath) {
          return { saved: false };
        }

        fs.writeFileSync(result.filePath, content || "", "utf8");
        return { saved: true, count: 1, filePath: result.filePath };
      },
    );

    ipcMain.handle(
      "file:save-bundle",
      async (_event, { files = [], projectName = "" }) => {
        if (!Array.isArray(files) || files.length === 0) {
          return { saved: false };
        }

        const configuredDir = (this.store.config.outputDir || "").trim();
        if (configuredDir) {
          const targetDir = this._resolveTargetDir(
            configuredDir,
            projectName || files[0]?.fileName,
          );
          fs.mkdirSync(targetDir, { recursive: true });
          const savedPaths = [];
          for (const file of files) {
            const fullPath = this._resolveOutputFilePath(
              targetDir,
              file.fileName,
            );
            fs.writeFileSync(fullPath, file.content || "", "utf8");
            savedPaths.push(fullPath);
          }
          return {
            saved: true,
            count: files.length,
            targetPath: files.length === 1 ? savedPaths[0] : targetDir,
          };
        }

        const defaultName =
          files.length === 1
            ? files[0].fileName || "rimuscan-prompt.md"
            : `${this.promptBuilder.slugify(projectName || "projeto")}-bundle.md`;

        const result = await dialog.showSaveDialog(mainWindow, {
          defaultPath: defaultName,
          filters: [{ name: "Markdown", extensions: ["md"] }],
        });

        if (result.canceled || !result.filePath) {
          return { saved: false };
        }

        const content =
          files.length === 1
            ? files[0].content || ""
            : files
                .map(
                  (f) =>
                    `===== ARQUIVO: ${f.fileName} (~${f.approxTokens || 0} tokens) =====\n\n${f.content || ""}`,
                )
                .join("\n\n\n");

        fs.writeFileSync(result.filePath, content, "utf8");
        return {
          saved: true,
          count: files.length,
          targetPath: result.filePath,
        };
      },
    );

    ipcMain.handle("config:get", () => {
      return this.store.config;
    });

    ipcMain.handle("config:save", (_event, newConfig) => {
      const patterns = Array.isArray(newConfig?.ignorePatterns)
        ? newConfig.ignorePatterns.map((p) => p.trim()).filter(Boolean)
        : this.store.config.ignorePatterns;

      const outputDir =
        typeof newConfig?.outputDir === "string"
          ? newConfig.outputDir.trim()
          : this.store.config.outputDir || "";

      this.store.config = {
        ...this.store.config,
        ...newConfig,
        ignorePatterns: patterns,
        outputDir,
        createScanSubfolder: Boolean(newConfig?.createScanSubfolder),
        overwriteFiles:
          typeof newConfig?.overwriteFiles === "boolean"
            ? newConfig.overwriteFiles
            : this.store.config.overwriteFiles !== false,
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

    ipcMain.handle("cache:clear-project", (_event, rootPath) => {
      if (!rootPath || typeof rootPath !== "string") {
        return { cleared: false };
      }
      const key = this._getSnapshotKey(rootPath);
      if (this.store.snapshots?.[key]) {
        delete this.store.snapshots[key];
        this._saveStore();
        return { cleared: true };
      }
      return { cleared: false };
    });
  }
}

export default ScannerIPC;
