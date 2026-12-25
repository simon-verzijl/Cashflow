const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("cashflowAccess", {
  log: limit => ipcRenderer.send("mcp-log",limit),
  clearLog: () => ipcRenderer.invoke("mcp-log-clear"),
  watch: handle => {
    const listener = (_,count,rows) => handle(count,rows);
    ipcRenderer.on("mcp-count",listener);
    ipcRenderer.on("mcp-log-result",listener);
    return ()=>{
      ipcRenderer.removeListener("mcp-count",listener);
      ipcRenderer.removeListener("mcp-log-result",listener);
    };
  },
  update: data => ipcRenderer.send("cashflow-access", data),
  saveBackup: (contents, filename) => ipcRenderer.invoke("cashflow-save-backup", contents, filename)
});
contextBridge.exposeInMainWorld("rabobank", {
  call: (command, since) => ipcRenderer.invoke("rabo", command, since)
});
contextBridge.exposeInMainWorld("cashflowCommands", {
  listen: handle => {
    const listener = async (_, id, command) => {
      try { ipcRenderer.send("cashflow-result", id, await handle(command)); }
      catch { ipcRenderer.send("cashflow-result", id, {error:"Opslaan mislukt."}); }
    };
    ipcRenderer.on("cashflow-command", listener);
    return () => ipcRenderer.removeListener("cashflow-command", listener);
  }
});
