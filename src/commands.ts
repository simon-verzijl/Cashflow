import {isValidPattern,ruleMatchesTransaction} from "./categorize";
import {saveCategories,saveRules,saveTransactions} from "./storage";
import type {Category,Rule,Transaction} from "./types";

type Args = {
  regex?:boolean;
  id?:string; zoek?:string; van?:string; tot?:string; offset?:number; limiet?:number;
  naam?:string; kleur?:string; uitgesloten?:boolean; categorie?:string;
  veld?:Rule["field"]; waarde?:string; minimum?:number|null; maximum?:number|null;
  actief?:boolean; prioriteit?:number; keuzes?:{id:string; categorie:string}[];
};
export type Command = {tool:string; args:Args};
type State = {
  categories:Category[]; transactions:Transaction[]; rules:Rule[];
  setCategories:(rows:Category[])=>void; setRules:(rows:Rule[])=>void;
  setTransactions:(update:(rows:Transaction[])=>Transaction[])=>void;
  saveBackup?:()=>Promise<string>;
  write:boolean;
};
const norm=(s:string)=>s.trim().toLowerCase();
function check(ok:unknown,message:string):asserts ok {
  if(!ok) throw Error(message);
}
// Bank transaction ids can contain IBANs and descriptions. Expose opaque references only.
const refs = new Map<string,string>();
function ref(id:string){
  if(!refs.has(id)) refs.set(id,crypto.randomUUID());
  return refs.get(id)!;
}
export async function execute({tool,args:a}:Command,s:State){
  if(/^regex_regel_(voorbeeld|toevoegen|wijzigen)$/.test(tool)) tool=tool.slice(6);
  const {transactions,categories,rules}=s;
  const name=(id?:string|null)=>categories.find(c=>c.id===id)?.name;
  const category=(label?:string)=>{
    const matches=categories.filter(c=>label && norm(c.name)===norm(label));
    check(matches.length===1,"Kies een bestaande, unieke categorienaam.");
    return matches[0].id;
  };
  const search=(text:string)=>!a.zoek || norm(text).includes(norm(a.zoek));
  function page<T>(items:T[]){
    const start=Math.max(0,a.offset??0);
    return {aantal:items.length,items:items.slice(start,start+Math.min(50,a.limiet??50))};
  }
  function bookings(rows:Transaction[]){
    const result=page(rows.sort((x,y)=>y.date.localeCompare(x.date)));
    return {...result,netto:rows.reduce((n,t)=>n+Math.round(t.amount*100),0)/100,
      items:result.items.map(t=>({id:ref(t.id),datum:t.date,naam:t.counterparty,
        omschrijving:t.description,bedrag:t.amount,status:t.status,categorie:name(t.categoryId),
        voorstel:name(t.suggestedCategoryId)}))};
  }
  if(tool==="categorieen") return page(categories.filter(c=>search(c.name)));
  if(tool==="regels") return page(rules.filter(r=>
    (!a.categorie || norm(name(r.categoryId)??"")===norm(a.categorie)) &&
    search([r.value,r.description,r.counterpartyIban,name(r.categoryId)].join(" "))
  ).map(r=>({...r,categorie:name(r.categoryId)})));
  if(tool==="te_beoordelen") return bookings(transactions.filter(t=>t.status==="pending" &&
    (!a.van||t.date>=a.van)&&(!a.tot||t.date<=a.tot)&&search([t.counterparty,t.description,t.counterpartyIban].join(" "))));
  if(tool==="backup") {
    check(s.saveBackup,"Backupfunctie is niet beschikbaar.");
    return {bestand:await s.saveBackup()};
  }
  check(tool==="regel_voorbeeld"||s.write,"Zet ‘MCP-toegang’ aan in Cashflow.");
  if(tool==="bevestigen"){
    check(Array.isArray(a.keuzes)&&a.keuzes.length>0&&a.keuzes.length<=50,"Kies 1 tot 50 transacties.");
    const pending=new Map(transactions.filter(t=>t.status==="pending").map(t=>[ref(t.id),t]));
    const updates=new Map<string,Transaction>();
    for(const choice of a.keuzes){
      const t=pending.get(choice.id);
      check(t&&!updates.has(t.id),"Selectie is verouderd of dubbel. Vraag de lijst opnieuw op.");
      const categoryId=category(choice.categorie);
      updates.set(t.id,{...t,categoryId,suggestedCategoryId:categoryId,status:"confirmed",suggestionSource:"handmatig"});
    }
    await saveTransactions([...updates.values()]);
    s.setTransactions(rows=>rows.map(t=>updates.get(t.id)??t));
    return {bevestigd:updates.size};
  }
  if(tool==="transactie_categorie_wijzigen"){
    const t=transactions.find(row=>row.id===a.id);
    check(t,"Transactie niet gevonden. Gebruik het id uit transacties.");
    const categoryId=category(a.categorie);
    const updated:Transaction={...t,categoryId,suggestedCategoryId:categoryId,
      suggestionSource:"handmatig",status:t.status==="pending"?"confirmed":t.status};
    await saveTransactions([updated]);
    s.setTransactions(rows=>rows.map(row=>row.id===updated.id?updated:row));
    return {gewijzigd:1,id:updated.id,categorie:a.categorie};
  }
  if(tool==="categorie_toevoegen"||tool==="categorie_wijzigen"){
    const old=tool==="categorie_wijzigen"?categories.find(c=>c.id===a.id):undefined;
    check(old||tool==="categorie_toevoegen","Categorie niet gevonden.");
    const label=(a.naam??old?.name??"").trim();
    check(label && label.length<=160 && norm(label)!=="niet gecategoriseerd" &&
      !categories.some(c=>c.id!==old?.id&&norm(c.name)===norm(label)),"Ongeldige of dubbele categorienaam.");
    check(a.uitgesloten===undefined||typeof a.uitgesloten==="boolean","Ongeldige uitsluiting.");
    const c={...old,id:old?.id??"cat-"+crypto.randomUUID(),name:label,color:a.kleur??old?.color??"#3b82f6",
      excludeFromSummary:a.uitgesloten??old?.excludeFromSummary??false};
    check(/^#[a-f0-9]{6}$/i.test(c.color),"Gebruik een hexkleur.");
    const next=old?categories.map(v=>v===old?c:v):[...categories,c];
    await saveCategories(next);
    s.setCategories(next);
    return c;
  }
  if(tool==="regel_verwijderen"){
    const remaining=rules.filter(r=>r.id!==a.id);
    check(a.id && remaining.length===rules.length-1,"Regel niet gevonden of niet uniek.");
    const next=[...remaining].sort((a,b)=>(a.priority??0)-(b.priority??0))
      .map((r,i)=>({...r,priority:i+1}));
    await saveRules(next);
    s.setRules(next);
    return {verwijderd:1,id:a.id};
  }
  check(["regel_voorbeeld","regel_wijzigen","regel_toevoegen"].includes(tool),"Onbekende actie.");
  const old=tool==="regel_toevoegen"?undefined:rules.find(r=>r.id===a.id);
  check(old||(!a.id&&tool!=="regel_wijzigen"),"Regel niet gevonden.");
  const rule:Rule=old?{...old}:{id:"rule-"+crypto.randomUUID(),enabled:true,categoryId:"",
    priority:Math.max(0,...rules.map(r=>r.priority??0))+1};
  if(a.categorie!==undefined)rule.categoryId=category(a.categorie);
  check(rule.categoryId||tool==="regel_voorbeeld","Categorie ontbreekt.");
  if(a.waarde!==undefined || a.veld!==undefined){
    const value=(a.waarde??rule.value??"").trim();
    const field=a.veld??rule.field??"counterparty";
    check(value&&value.length<=250&&["counterparty","description","counterpartyIban"].includes(field),"Ongeldige zoekvoorwaarde.");
    delete rule.description;
    delete rule.counterpartyIban;
    delete rule.matchMode;
    Object.assign(rule,{field,value,regex:rule.regex??false});
  }
  if(a.regex!==undefined){
    check(typeof a.regex==="boolean","Ongeldige regex-instelling.");
    rule.regex=a.regex;
  }
  if(rule.regex) check([rule.value,rule.description,rule.counterpartyIban]
    .every(p=>!p||isValidPattern(p)),"Ongeldige reguliere expressie.");
  check(rule.value||rule.description||rule.counterpartyIban,"Geef een zoekwaarde.");
  if(a.actief!==undefined)rule.enabled=a.actief;
  if(a.minimum!==undefined)rule.minAmount=a.minimum??undefined;
  if(a.maximum!==undefined)rule.maxAmount=a.maximum??undefined;
  check(typeof rule.enabled==="boolean" && [rule.minAmount,rule.maxAmount].every(n=>n==null||(Number.isFinite(n)&&n>=0)) &&
    (rule.minAmount??0)<=(rule.maxAmount??Infinity),"Controleer status en bedraggrenzen.");
  if(tool==="regel_voorbeeld"){
    const active={...rule,enabled:true};
    return bookings(transactions.filter(t=>ruleMatchesTransaction(t,active)));
  }
  const key=(r:Rule)=>JSON.stringify([r.field,r.regex?r.value:norm(r.value??""),r.description,r.counterpartyIban,r.matchMode,!!r.regex,r.minAmount,r.maxAmount]);
  check(!rule.enabled||!rules.some(r=>r!==old&&r.enabled&&key(r)===key(rule)),"Er is al een actieve regel met deze voorwaarden.");
  let next=old?rules.map(r=>r===old?rule:r):[...rules,rule];
  if(a.prioriteit!==undefined){
    check(Number.isInteger(a.prioriteit)&&a.prioriteit>0&&a.prioriteit<=next.length,"Ongeldige prioriteit.");
    next=next.filter(r=>r!==rule).sort((x,y)=>(x.priority??0)-(y.priority??0));
    next.splice(a.prioriteit-1,0,rule);
    next=next.map((r,i)=>({...r,priority:i+1}));
  }
  await saveRules(next);
  s.setRules(next);
  return next.find(r=>r.id===rule.id);
}
