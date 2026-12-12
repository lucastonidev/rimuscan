import { app, dialog, shell } from "electron";
import fs from "fs";
import path from "path";
import { spawn } from "child_process";

const GITHUB_REPO = "lucastonidev/rimuscan";

function isNewerVersion(latest, current) {
  const clean = (v) =>
    String(v || "0.0.0")
      .replace(/^v/i, "")
      .split(".")
      .map((n) => parseInt(n, 10) || 0);

  const a = clean(latest);
  const b = clean(current);

  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if ((a[i] || 0) > (b[i] || 0)) return true;
    if ((a[i] || 0) < (b[i] || 0)) return false;
  }
  return false;
}

export async function checkForPortableUpdates(mainWindow) {
  // Só executa no app empacotado (não em npm start) e no Windows portable
  if (!app.isPackaged || process.platform !== "win32") return;

  const portableExe = process.env.PORTABLE_EXECUTABLE_FILE;
  if (!portableExe) return;

  try {
    const res = await fetch(
      `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
      { headers: { "User-Agent": "rimuscan-updater" } },
    );
    if (!res.ok) return;

    const release = await res.json();
    const latestTag = release.tag_name;
    const currentVersion = app.getVersion();

    if (!isNewerVersion(latestTag, currentVersion)) return;

    const portableAsset = (release.assets || []).find((a) =>
      a.name.toLowerCase().endsWith("-portable.exe"),
    );
    if (!portableAsset) return;

    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "info",
      buttons: ["Atualizar agora", "Depois"],
      defaultId: 0,
      cancelId: 1,
      title: "Atualização disponível — rimuscan",
      message: `Nova versão ${latestTag} disponível (atual: v${currentVersion}).`,
      detail:
        "Deseja baixar e atualizar o executável portátil automaticamente?",
    });

    if (response !== 0) return;

    const downloadRes = await fetch(portableAsset.browser_download_url, {
      headers: { "User-Agent": "rimuscan-updater" },
    });
    if (!downloadRes.ok) {
      shell.openExternal(release.html_url);
      return;
    }

    const tempNewExe = path.join(
      app.getPath("temp"),
      `rimuscan-update-${Date.now()}.exe`,
    );
    const buffer = Buffer.from(await downloadRes.arrayBuffer());
    fs.writeFileSync(tempNewExe, buffer);

    // Script .bat aguarda o encerramento do processo atual, substitui o .exe e reinicia
    const batPath = path.join(
      app.getPath("temp"),
      `rimuscan-replace-${Date.now()}.bat`,
    );
    const batContent = [
      "@echo off",
      "timeout /t 2 /nobreak > nul",
      `:loop`,
      `move /Y "${tempNewExe}" "${portableExe}" > nul 2>&1`,
      `if errorlevel 1 (`,
      `  timeout /t 1 /nobreak > nul`,
      `  goto loop`,
      `)`,
      `start "" "${portableExe}"`,
      `del "%~f0"`,
    ].join("\r\n");

    fs.writeFileSync(batPath, batContent, "utf8");

    spawn("cmd.exe", ["/c", batPath], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    }).unref();

    app.quit();
  } catch {
    // Falha silenciosa se estiver offline ou atingir rate limit da API
  }
}
