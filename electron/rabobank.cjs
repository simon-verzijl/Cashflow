const {app, BrowserWindow, ipcMain, dialog, safeStorage} = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const client = require("./enable.cjs");
const redirect = "https://localhost:8743/callback";
const file = () => path.join(app.getPath("userData"), "rabobank.enc");
function save(data) {
  if (!safeStorage.isEncryptionAvailable()) throw Error("Ontgrendel de sleutelhanger.");
  fs.writeFileSync(file()+".tmp", safeStorage.encryptString(JSON.stringify(data)), {mode:0o600});
  fs.renameSync(file()+".tmp",file());
}
function load() {
  return fs.existsSync(file()) ? JSON.parse(safeStorage.decryptString(fs.readFileSync(file()))) : null;
}
function authorize(parent, url, state) {
  if (new URL(url).protocol !== "https:") throw Error("Onveilige banklink.");
  return new Promise((resolve,reject) => {
    const popup = new BrowserWindow({parent,width:720,height:850,title:"Rabobank via Enable Banking",
      webPreferences:{partition:"bank-"+state,nodeIntegration:false,contextIsolation:true,sandbox:true}});
    const timer = setTimeout(()=>popup.destroy(), 600000);
    popup.webContents.setWindowOpenHandler(()=>({action:"deny"}));
    popup.once("closed",()=>{
      clearTimeout(timer);
      reject(Error("Bankkoppeling geannuleerd of verlopen."));
    });
    popup.webContents.session.webRequest.onBeforeRequest((details, callback)=>{
      const target = new URL(details.url);
      if (target.origin !== "https://localhost:8743") return callback({});
      callback({cancel:true});
      const params = target.searchParams;
      if (details.resourceType === "mainFrame" && target.pathname === "/callback" &&
          params.get("state") === state && params.get("code")) resolve(params.get("code"));
      else reject(Error("Geen geldige banktoestemming ontvangen."));
      popup.destroy();
    });
    popup.loadURL(url).catch(()=>{if(!popup.isDestroyed()) popup.destroy()});
  });
}
// After local midnight Rabobank can still reject the Dutch date as future.
const utcDay = ms => new Date(ms).toISOString().slice(0,10);
async function manualHeaders(win) {
  try {
    const response = await fetch("https://api64.ipify.org?format=json", {
      redirect:"error", signal:AbortSignal.timeout(8000), cache:"no-store"
    });
    if (!response.ok) throw Error();
    const {ip} = await response.json();
    if (!require("node:net").isIP(ip)) throw Error();
    return {"Psu-Ip-Address":ip, "Psu-User-Agent":win.webContents.getUserAgent()};
  } catch {
    throw Error("Publiek IP-adres niet beschikbaar via ipify. Probeer later opnieuw.");
  }
}
async function download(api, account, since, psu) {
  const iban = account.iban;
  const now = Date.now();
  const today = utcDay(now);
  const floor = utcDay(now-89*86400000);
  const last = since[iban];
  const from = last && last >= floor && last <= today
    ? utcDay(Date.parse(last)-2*86400000) : floor;
  const start = from < floor ? floor : from;
  const rows = [];
  let cursor;
  const seen = new Set();
  do {
    const params = new URLSearchParams({date_from:start,date_to:today,transaction_status:"BOOK"});
    if (cursor) params.set("continuation_key",cursor);
    const page = await api("accounts/"+encodeURIComponent(account.uid)+"/transactions?"+params, undefined, "GET", psu);
    for (const t of page.transactions) {
      if (t.status !== "BOOK") continue;
      const credit = t.credit_debit_indicator === "CRDT";
      const party = credit ? "debtor" : "creditor";
      const amount = Math.abs(Number(t.transaction_amount.amount)) * (credit ? 1 : -1);
      const date = t.booking_date || t.value_date || t.transaction_date;
      if (!date || !Number.isFinite(amount) || t.transaction_amount.currency !== "EUR" ||
          !["CRDT","DBIT"].includes(t.credit_debit_indicator)) throw Error("Onbekende boeking of valuta. Synchronisatie gestopt.");
      if (date < start || date > today) continue;
      const counterparty = t[party]?.name || "";
      const counterpartyIban = t[party+"_account"]?.iban || "";
      const description = (t.remittance_information || []).join(" ") || t.reference_number || t.note || "";
      const ref = t.entry_reference || "";
      const key = JSON.stringify([iban,date,amount,ref || [counterpartyIban,counterparty,description]]);
      const id = "rabo-"+crypto.createHash("sha256").update(key).digest("hex");
      rows.push({id,date,amount,bookingDate:t.value_date || date,currency:"EUR",counterparty,
        counterpartyIban,description,code:t.bank_transaction_code?.code || "",
        balance:null,raw:{"IBAN/BBAN":iban,bron:"Rabobank API",entry_reference:ref},
        categoryId:null,suggestedCategoryId:null,status:"pending",suggestionSource:"onbekend",
        direction:credit?"income":"expense"});
    }
    cursor = page.continuation_key;
    if (cursor && seen.has(cursor)) throw Error("Onvolledige bankgegevens. Probeer later opnieuw.");
    seen.add(cursor);
  } while(cursor);
  const counts = new Map();
  for(const row of rows) {
    const n = counts.get(row.id) || 0;
    counts.set(row.id,n+1);
    if (!row.raw.entry_reference) row.id += "-"+n;
  }
  return {rows,start,today,gap:Boolean(last && last<floor)};
}

async function action(win, command, since) {
  let data = load();
  const status = () => ({ready:!!data, accounts:data?.accounts?.map(a=>a.iban) || [], until:data?.until});
  if (command==="status") return status();
  if (command==="connect" && !data) {
    const result = await dialog.showOpenDialog(win,{title:"Kies de Enable Banking-sleutel",defaultPath:app.getPath("downloads"),
      properties:["openFile"],filters:[{name:"Enable Banking",extensions:["pem"]}]});
    if (result.canceled) return status();
    const id = path.basename(result.filePaths[0],".pem");
    if (!/^[\da-f-]{36}$/i.test(id)) throw Error("Gebruik het oorspronkelijke PEM-bestand met applicatie-ID.");
    data = {id,pem:fs.readFileSync(result.filePaths[0],"utf8")};
  }
  if (!data) throw Error("Koppel eerst Rabobank.");
  const api = client(data);
  if (command==="disconnect") {
    if(data.session) {
      try { await api("sessions/"+encodeURIComponent(data.session),null,"DELETE"); }
      catch(e) { if (![404,410].includes(e.status)) throw e; }
    }
    fs.unlinkSync(file());
    data=null;
    return status();
  }
  if (command==="connect") {
    const application = await api("application");
    if (!application.redirect_urls.includes(redirect) || application.environment!=="PRODUCTION")
      throw Error("Controleer de Production-app en de redirect-URL.");
    save(data);
    if (!application.active) throw Error("Kies eerst Activate by linking accounts bij Enable Banking.");
    const bank = (await api("aspsps?country=NL")).aspsps.find(b=>b.name==="Rabobank");
    if (!bank) throw Error("Rabobank is momenteel niet beschikbaar.");
    const state = crypto.randomUUID();
    const until = new Date(Date.now()+(Math.min(bank.maximum_consent_validity || 7776000,15552000)-300)*1000).toISOString();
    const auth = await api("auth",{access:{valid_until:until},aspsp:{name:bank.name,country:"NL"},
      redirect_url:redirect,state,psu_type:"personal"});
    const code = await authorize(win,auth.url,state);
    const session = await api("sessions",{code});
    const accounts = session.accounts.map(a=>({iban:a.account_id?.iban,uid:a.uid}))
      .filter(a=>a.uid && /^NL\d{2}RABO\d{10}$/.test(a.iban));
    if (!accounts.length) throw Error("Geen gekoppelde Rabobank-betaalrekening gevonden.");
    save({...data,session:session.session_id,accounts,until:session.access?.valid_until || until});
    data=load();
    return status();
  }
  if(!["sync","manual-sync"].includes(command) || !data.session || Date.parse(data.until)<=Date.now()) throw Error("Vernieuw de banktoestemming.");
  const psu = command==="manual-sync" ? await manualHeaders(win) : {};
  const batches=[];
  for(const account of data.accounts) batches.push(await download(api,account,since,psu));
  return {...status(),batches};
}
module.exports = win => {
  let busy=false;
  ipcMain.handle("rabo",async(event,command,since)=>{
    if(event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame ||
       !event.senderFrame.url.startsWith("file:") || busy) return {error:"Bankkoppeling bezet."};
    busy=true;
    try{return await action(win,command,since);}
    catch(e){return {error:e.status===429 ? "De banklimiet is bereikt. Probeer later opnieuw." :
      e.status===401 || e.status===403 ? "Controleer je toestemming bij Enable Banking en koppel opnieuw." :
      e.code || e.name!=="Error" ? "Controleer je verbinding, sleutel en sleutelhanger." : e.message};}
    finally{busy=false;}
  });
  win.once("closed",()=>ipcMain.removeHandler("rabo"));
};
