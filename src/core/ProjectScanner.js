import fs from "fs";
import path from "path";
import crypto from "crypto";

export const DEFAULT_IGNORE_PATTERNS = [
  "node_modules",
  ".git",
  ".DS_Store",
  "Thumbs.db",
  ".env",
  ".next",
  "dist",
  "build",
  "coverage",
  "package-lock.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  ".vercel",
  "*.log",
];

class ProjectScanner {
  constructor(options = {}) {
    this.ignorePatterns = options.ignorePatterns || [
      ...DEFAULT_IGNORE_PATTERNS,
    ];

    this.textExtensions = options.textExtensions || [
      ".txt",
      ".js",
      ".mjs",
      ".cjs",
      ".json",
      ".html",
      ".css",
      ".md",
      ".xml",
      ".yml",
      ".yaml",
      ".ts",
      ".jsx",
      ".tsx",
      ".ejs",
      ".c",
      ".h",
      ".cpp",
      ".py",
      ".sql",
      ".sh",
    ];

    this.maxContentSizeBytes = (options.maxContentSizeKB || 300) * 1024;
  }

  setIgnorePatterns(patterns) {
    this.ignorePatterns =
      Array.isArray(patterns) && patterns.length > 0
        ? patterns
        : [...DEFAULT_IGNORE_PATTERNS];
  }

  shouldIgnore(name) {
    return this.ignorePatterns.some((pattern) => {
      if (!pattern) return false;
      if (pattern.startsWith("*")) {
        return name.endsWith(pattern.slice(1));
      }
      return name === pattern;
    });
  }

  isTextFile(fileName) {
    return this.textExtensions.includes(path.extname(fileName).toLowerCase());
  }

  estimateTokens(text) {
    if (!text) return 0;
    return Math.ceil(text.length / 4);
  }

  computeContentHash(content) {
    if (typeof content !== "string") return null;
    return crypto.createHash("sha256").update(content, "utf8").digest("hex");
  }

  scan(rootPath) {
    const rootStats = fs.statSync(rootPath);
    if (!rootStats.isDirectory()) {
      throw new Error("O caminho selecionado não é um diretório válido.");
    }

    const items = [];
    const tree = this._walk(rootPath, rootPath, items, 0);
    const files = items.filter((item) => item.type === "file");

    return {
      rootPath,
      projectName: path.basename(rootPath),
      treeText: this.generateTreeView(tree),
      items,
      files,
      summary: {
        totalFiles: files.length,
        readableFiles: files.filter((f) => f.isReadable).length,
      },
    };
  }

  _walk(rootPath, currentPath, itemsList, depth) {
    const name = path.basename(currentPath);
    if (this.shouldIgnore(name)) {
      return null;
    }

    const stats = fs.statSync(currentPath);
    const relativePath = path.relative(rootPath, currentPath) || ".";

    if (stats.isFile()) {
      const ext = path.extname(name).toLowerCase();
      const isText = this.isTextFile(name);
      const tooLarge = stats.size > this.maxContentSizeBytes;
      const isReadable = isText && !tooLarge;

      let approxTokens = 0;
      let contentHash = null;
      if (isReadable) {
        try {
          const content = fs.readFileSync(currentPath, "utf8");
          approxTokens = this.estimateTokens(content);
          contentHash = this.computeContentHash(content);
        } catch {
          approxTokens = 0;
          contentHash = null;
        }
      }

      const fileEntry = {
        type: "file",
        id: relativePath.replace(/\\/g, "/"),
        name,
        path: relativePath.replace(/\\/g, "/"),
        depth,
        extension: ext || "none",
        size: stats.size,
        isText,
        tooLarge,
        isReadable,
        approxTokens,
        contentHash,
      };

      itemsList.push(fileEntry);

      return {
        type: "file",
        name,
        path: fileEntry.path,
      };
    }

    if (stats.isDirectory()) {
      let entries = [];
      try {
        entries = fs.readdirSync(currentPath);
      } catch {
        return null;
      }

      const normPath = relativePath.replace(/\\/g, "/");
      if (normPath !== ".") {
        itemsList.push({
          type: "directory",
          id: normPath,
          name,
          path: normPath,
          depth,
        });
      }

      const children = [];
      const sortedEntries = entries.sort((a, b) => a.localeCompare(b));
      for (const entry of sortedEntries) {
        const child = this._walk(
          rootPath,
          path.join(currentPath, entry),
          itemsList,
          depth + 1,
        );
        if (child) {
          children.push(child);
        }
      }

      children.sort((a, b) => {
        if (a.type !== b.type) return a.type === "directory" ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

      return {
        type: "directory",
        name,
        path: normPath,
        children,
      };
    }

    return null;
  }

  readSelectedFiles(selectedPaths, rootPath, forcedPaths = []) {
    const normalizedRoot = path.resolve(rootPath);
    const forcedSet = new Set(
      Array.isArray(forcedPaths) ? forcedPaths : Array.from(forcedPaths || []),
    );
    const loaded = [];

    for (const relPath of selectedPaths) {
      const resolvedFile = path.resolve(normalizedRoot, relPath);
      if (
        !resolvedFile.startsWith(normalizedRoot + path.sep) &&
        resolvedFile !== normalizedRoot
      ) {
        continue;
      }

      if (!fs.existsSync(resolvedFile)) continue;
      const stats = fs.statSync(resolvedFile);
      if (!stats.isFile()) continue;

      const name = path.basename(resolvedFile);
      const ext = path.extname(name).toLowerCase();

      if (!this.isTextFile(name)) {
        loaded.push({
          path: relPath,
          extension: ext.replace(".", "") || "text",
          skippedReason:
            "Arquivo binário ou extensão não suportada como texto.",
          content: null,
          tokens: 0,
          contentHash: null,
        });
        continue;
      }

      if (stats.size > this.maxContentSizeBytes && !forcedSet.has(relPath)) {
        loaded.push({
          path: relPath,
          extension: ext.replace(".", "") || "text",
          skippedReason: `Arquivo excede o limite de ${Math.round(this.maxContentSizeBytes / 1024)} KB.`,
          content: null,
          tokens: 0,
          contentHash: null,
        });
        continue;
      }

      try {
        const content = fs.readFileSync(resolvedFile, "utf8");
        loaded.push({
          path: relPath,
          extension: ext.replace(".", "") || "text",
          skippedReason: null,
          content,
          tokens: this.estimateTokens(content),
          contentHash: this.computeContentHash(content),
        });
      } catch (err) {
        loaded.push({
          path: relPath,
          extension: ext.replace(".", "") || "text",
          skippedReason: `Erro de leitura: ${err.message}`,
          content: null,
          tokens: 0,
          contentHash: null,
        });
      }
    }

    return loaded;
  }

  generateTreeView(node, prefix = "", isLast = true, lines = []) {
    if (!node) return "";
    const connector = isLast ? "└── " : "├── ";
    lines.push(`${prefix}${connector}${node.name}`);

    if (node.type === "directory" && Array.isArray(node.children)) {
      const nextPrefix = prefix + (isLast ? "    " : "│   ");
      node.children.forEach((child, idx) => {
        const childIsLast = idx === node.children.length - 1;
        this.generateTreeView(child, nextPrefix, childIsLast, lines);
      });
    }

    return lines.join("\n");
  }
}

export default ProjectScanner;
