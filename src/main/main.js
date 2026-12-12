import { app, BrowserWindow } from "electron";
import path from "path";
import { fileURLToPath } from "node:url";
import ScannerIPC from "./ipc/scanner.ipc.js";
import { checkForPortableUpdates } from "./updater.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class Main {
  constructor() {
    this.mainWindow = null;
    this.scannerIPC = new ScannerIPC();
  }

  configWindowElectron() {
    this.mainWindow.removeMenu();
  }

  createWindow() {
    this.mainWindow = new BrowserWindow({
      width: 1180,
      height: 760,
      minWidth: 920,
      minHeight: 620,
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
      },
    });

    this.scannerIPC.registerScannerIpc(this.mainWindow);
    this.configWindowElectron();
    this.mainWindow.loadFile(
      path.join(__dirname, "../renderer/pages/index.html"),
    );
    this.mainWindow.once("ready-to-show", () => {
      checkForPortableUpdates(this.mainWindow);
    });
  }

  init() {
    app.whenReady().then(() => {
      this.createWindow();

      app.on("activate", () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          this.createWindow();
        }
      });
    });

    app.on("window-all-closed", () => {
      if (process.platform !== "darwin") {
        app.quit();
      }
    });
  }
}

const mainApp = new Main();
mainApp.init();
