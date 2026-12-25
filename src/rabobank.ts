import type {Transaction} from "./types";

export type BankState = {
  ready?: boolean;
  accounts?: string[];
  until?: string;
  error?: string;
  batches?: { rows: Transaction[]; start: string; today: string; gap: boolean }[];
};
declare global {
  interface Window {
    rabobank?: {call: (command: string, since?: Record<string,string>) => Promise<BankState>};
  }
}
export const ownIban = (t:Transaction) => (t.raw?.["IBAN/BBAN"] || t.raw?.IBAN || "").replace(/\s/g,"").toUpperCase();
const norm = (s:string) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
const api = (t:Transaction) => t.raw?.bron==="Rabobank API";
const group = (t:Transaction) => [ownIban(t),t.date,Math.round(t.amount*100)].join("|");
function matches(a:Transaction,b:Transaction) {
  const x = norm(a.counterpartyIban), y=norm(b.counterpartyIban);
  if (x && y) return x===y;
  return !!((norm(a.counterparty) && norm(a.counterparty)===norm(b.counterparty)) ||
    (norm(a.description) && norm(a.description)===norm(b.description)));
}

export function uniqueBookings(existing:Transaction[], incoming:Transaction[]) {
  const ids = new Set(existing.map(t=>t.id));
  const groups = new Map<string,Transaction[]>();
  for (const t of existing) {
    if (!ownIban(t).includes("RABO")) continue;
    const k=group(t);
    if(!groups.has(k)) groups.set(k,[]);
    groups.get(k)!.push(t);
  }
  return incoming.filter(t=>{
    const candidates=groups.get(group(t)) || [];
    const exact=candidates.findIndex(b=>b.id===t.id);
    if (exact>=0) candidates.splice(exact,1);
    if(ids.has(t.id)) return false;
    ids.add(t.id);
    const i=candidates.findIndex(b=>api(t)!==api(b) && matches(t,b));
    if(i<0) return true;
    candidates.splice(i,1);
    return false;
  });
}
