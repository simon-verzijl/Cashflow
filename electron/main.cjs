const { app, BrowserWindow, Menu, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

ipcMain.handle("cashflow-save-backup", (_event, contents, filename) => {
  if (typeof contents !== "string" || typeof filename !== "string") throw new Error("Ongeldige backup");
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const target = path.join(app.getPath("downloads"), safeName);
  fs.writeFileSync(target, contents, {encoding:"utf8", mode:0o600});
  return target;
});

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1024,
    minHeight: 700,
    title: "Cashflow",
    backgroundColor: "#111a17",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.once("ready-to-show", () => window.show());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  require("./access.cjs")(window);
  require("./rabobank.cjs")(window);
  window.webContents.on("will-navigate", event => event.preventDefault());
  window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
