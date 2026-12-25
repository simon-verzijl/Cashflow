const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const { ipcMain, app } = require("electron");
const query = require("./queries.cjs");
const dir = path.join(app.getPath("home"), "Library", "Application Support", "Cashflow-MCP");
const socketPath = path.join(dir, "app.sock");

module.exports = win => {
  const page = win.webContents;
  const logPath = path.join(app.getPath("userData"), "mcp-calls.jsonl");
  const calls = [];
  if (fs.existsSync(logPath)) {
    for (const line of fs.readFileSync(logPath,"utf8").split("\n")) {
      if (!line) continue;
      try { calls.push(JSON.parse(line)); } catch { /* incomplete line */ }
    }
  }
  function logCall(tool, args) {
    const entry = {at:Date.now(), args, tool:/^[a-z_]{1,60}$/.test(tool) ? tool : "onbekend"};
    fs.appendFileSync(logPath, JSON.stringify(entry)+"\n", {mode:0o600});
    calls.push(entry);
    page.send("mcp-count",calls.length);
  }
  function readLog(event,limit) {
    if(event.sender!==page || event.senderFrame!==page.mainFrame) return;
    event.reply("mcp-log-result",calls.length,limit>0 ? calls.slice(-limit).reverse() : []);
  }
  ipcMain.on("mcp-log",readLog);
  ipcMain.handle("mcp-log-clear",event=>{
    if(event.sender!==page || event.senderFrame!==page.mainFrame ||
       !page.getURL().startsWith("file:")) throw Error("Geen toegang.");
    fs.writeFileSync(logPath,"",{mode:0o600});
    calls.length=0;
    page.send("mcp-log-result",0,[]);
  });
  let data = null;
  let server;
  const waiting = new Map();
  function reply(event,id,result) {
    if (event.sender !== page || event.senderFrame !== page.mainFrame) return;
    waiting.get(id)?.end(JSON.stringify(result));
    waiting.delete(id);
  }
  ipcMain.on("cashflow-result",reply);
  function stop() {
    data = null;
    for (const client of waiting.values()) client.destroy();
    waiting.clear();
    server?.close();
    server = undefined;
  }
  function update(event, next) {
    if (event.sender !== page || event.senderFrame !== page.mainFrame ||
        !page.getURL().startsWith("file:")) return;
    if (!next) return stop();
    data = next;
    if (server) return;
    fs.mkdirSync(dir, {recursive:true, mode:0o700});
    fs.chmodSync(dir, 0o700);
    if (fs.existsSync(socketPath) && fs.lstatSync(socketPath).isSocket()) fs.unlinkSync(socketPath);
    server = net.createServer(client => {
      client.on("error", () => client.destroy());
      client.setTimeout(14000, () => client.destroy());
      client.setEncoding("utf8");
      let request = "";
      client.on("data", chunk => {
        request += chunk;
        if (request.length > 65536 || !data) return client.destroy();
        if (!request.includes("\n")) return;
        client.removeAllListeners("data");
        try {
          const message = JSON.parse(request);
          logCall(String(message.tool), message.args ?? {});
          if (["transacties","overzicht","importhistorie"].includes(message.tool)) {
            client.end(JSON.stringify(query(data,message)));
            return;
          }
          const id = require("node:crypto").randomUUID();
          waiting.set(id, client);
          client.once("close",()=>waiting.delete(id));
          page.send("cashflow-command",id,message);
        }
        catch { client.destroy(); }
      });
    });
    server.on("error", stop);
    server.listen(socketPath);
  }
  ipcMain.on("cashflow-access", update);
  page.on("did-start-loading", stop);
  page.on("render-process-gone", stop);
  win.once("closed", () => {
    ipcMain.removeListener("mcp-log",readLog);
    ipcMain.removeHandler("mcp-log-clear");
    ipcMain.removeListener("cashflow-access", update);
    ipcMain.removeListener("cashflow-result",reply);
    stop();
  });
};
