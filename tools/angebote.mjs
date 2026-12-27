// Liest die Wochenangebote von den öffentlichen Angebotsseiten der Märkte und schreibt angebote.json.
// Übernommen werden nur Fakten: Name, Menge, Preis, Grundpreis, Gültigkeit. Keine Bilder, keine Werbetexte.
// Jede Seite wird höchstens ein paar Mal pro Woche gelesen. robots.txt wird vorher geprüft, Sperren werden respektiert.
// Edeka: Filialnummer steht im GitHub-Secret EDEKA_MARKT, der Blätterprospekt ist per robots.txt gesperrt und bleibt außen vor.
// Nicht dabei: Rewe (lehnt automatische Abrufe ab) und Netto (nur je Filiale). Lidl kommt aus angebote-hand.json.
import fs from 'node:fs';import vm from 'node:vm';import {matchOffer} from './match.mjs';
const root=new URL('../',import.meta.url),ctx={module:{}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(new URL('data.js',root),'utf8'),ctx);const ING=ctx.ING;
const UA='Wochentopf/1.0 (+https://github.com/kaiwendt92/wochentopf)';
const nap=ms=>new Promise(r=>setTimeout(r,ms));
const get=async u=>{await nap(1200);const r=await fetch(u,{headers:{'User-Agent':UA,'Accept-Language':'de-DE'},signal:AbortSignal.timeout(40000)});if(!r.ok)throw Error('HTTP '+r.status+' '+u);return r.text()};
const robots={};
async function allowed(u){const {origin,pathname:pn,search}=new URL(u),pathname=pn+search;if(!(origin in robots)){await nap(500);const r=await fetch(origin+'/robots.txt',{headers:{'User-Agent':UA}}).catch(()=>null);if(!r||r.status>=500||r.status===401||r.status===403)robots[origin]=null;else robots[origin]=r.ok?await r.text():''}
 if(robots[origin]===null)return false;let on=false,last='',best=['',true];
 for(const l of robots[origin].split('\n')){const m=l.replace(/#.*/,'').match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i);if(!m)continue;const k=m[1].toLowerCase();
  if(k==='user-agent'){const y=m[2]==='*'||m[2].toLowerCase()==='wochentopf';on=last==='user-agent'?on||y:y}
  else if(on&&m[2]){const re=new RegExp('^'+m[2].replace(/[.+?^{}()|[\]\\]/g,'\\$&').replace(/\*/g,'.*').replace(/\\?\$$/,'$'));if(re.test(pathname)&&m[2].length>=best[0].length)best=[m[2],k==='allow']}
  last=k}
 return best[1]}
const page=async u=>{if(!await allowed(u))throw Error('robots.txt erlaubt den Abruf nicht: '+u);return get(u)};
const ent={amp:'&',lt:'<',gt:'>',quot:'"',nbsp:' ',shy:'',ndash:'–',euro:'€',auml:'ä',ouml:'ö',uuml:'ü',Auml:'Ä',Ouml:'Ö',Uuml:'Ü',szlig:'ß',reg:'',eacute:'é'};
const txt=s=>String(s??'').replace(/<[^>]*>/g,' ').replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/&#(\d+);/g,(_,d)=>String.fromCodePoint(+d)).replace(/&(\w+);/g,(m,n)=>ent[n]??m).replace(/[\u00ad®™*]/g,'').replace(/\s+/g,' ').trim();
const num=s=>{const m=String(s??'').replace(/[–-],/,'0,').match(/\d+(?:[.,]\d+)?/);return m?+m[0].replace(',','.'):null};
const iso=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format(d);
const add=(s,n)=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const today=iso(new Date()),dow=(new Date(today+'T12:00:00Z').getUTCDay()+6)%7,mon=add(today,-dow),next=add(mon,7);
const week=s=>{const d=new Date(s+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+3);const y=d.getUTCFullYear(),j=new Date(Date.UTC(y,0,4,12));j.setUTCDate(j.getUTCDate()-(j.getUTCDay()+6)%7+3);return [y,1+Math.round((d-j)/6048e5)]};
// Grundpreis: aus dem Text "1 kg = 4,60", sonst aus Menge und Preis
function base(t,q,p){const m=t.match(/\b(?:1\s*|je\s*)?(kg|l|liter)\s*[-–]?(?:preis)?\s*=\s*(\d+(?:[.,]\d+)?)/i);if(m)return [+m[2].replace(',','.'),/^kg/i.test(m[1])?'kg':'l'];
 const s=q.toLowerCase().replace(/(\d)\.(\d{3})\b/g,'$1$2');
 const x=s.match(/(?:(\d+)\s*x\s*)?(\d+(?:,\d+)?)(?:\s*[-–]\s*\d+(?:,\d+)?)?\s*[-–]?\s*(kg|g|ml|cl|l|liter|i)\b/);
 if(x){const v=+x[2].replace(',','.')*(+x[1]||1),u=x[3],k=u==='g'||u==='ml'?v/1000:u==='cl'?v/100:v;if(k>0)return [Math.round(p/k*100)/100,u==='kg'||u==='g'?'kg':'l']}
 if(/kg[- ]?preis|je kg|^kg$/.test(s))return [p,'kg'];
 const n=s.match(/(\d+)\s*-?\s*(?:er\b|stück|stk|st\b)/);if(n)return [Math.round(p/+n[1]*100)/100,'Stück'];
 return /stück|bund|kopf/.test(s)?[p,'Stück']:null}
function offer(m,name,q,p,b,v,e,ap){name=txt(name);q=txt(q).replace(/(\d)\s*I$/,'$1 l');if(!name||!(p>=.05&&p<=100)||/rabatt|%/i.test(q)||/feuerwerk|\b(comet|weco)\b|pflanze|strauß|klee\b|rose\b|lilie|übertopf|terrarium|futter|spray|reiniger|waschmittel|weichspüler|shampoo|duschgel|zahnpasta|schmierfett/i.test(name))return;const g=base(txt(b),q,p);const o={m,n:name.slice(0,90),q:q.slice(0,60),p,v,b:e};if(g){o.g=g[0];o.e=g[1]}if(ap>0&&ap<p)o.a=ap;
 if(!g)return;const clean=name.replace(/^[A-ZÄÖÜ0-9'’&.\- ]{3,}(?=\s[A-ZÄÖÜ][a-zäöü])/,'').trim();
 const z=matchOffer(clean,q);if(z.length)o.z=z;else if(g[1]==='Stück'&&m==='aldisued')return;return o}

const M={
async kaufland(){const h=await page('https://filiale.kaufland.de/angebote/uebersicht.html');const i=h.indexOf('{"component":"OfferTemplate"');if(i<0)throw Error('Datenblock fehlt');
 let d=0,s=false,j=i;for(;j<h.length;j++){const c=h[j];if(s){if(c==='\\')j++;else if(c==='"')s=false}else if(c==='"')s=true;else if(c==='{')d++;else if(c==='}'&&!--d)break}
 const r=[],seen=new Set();for(const cy of JSON.parse(h.slice(i,j+1)).props.offerData.cycles)for(const c of cy.categories){if(/Drogerie|Elektro|Heim|Bekleidung|Feuerwerk/i.test(c.name+c.displayName))continue;for(const o of c.offers||[]){if(seen.has(o.offerId))continue;seen.add(o.offerId);r.push(offer('kaufland',[o.title,o.subtitle].filter(Boolean).join(' '),o.unit,+o.price||num(o.formattedPrice),o.basePrice||'',o.salesFrom||o.dateFrom,o.salesTo||o.dateTo,num(o.loyaltyFormattedPrice)))}}return r},
async aldisued(){const r=[],B='https://www.aldi-sued.de',h=await page(B+'/angebote');
 const read=async(u,v,e)=>{let n=1;for(let i=1;i<=n&&i<=15;i++){const x=await page(B+u+(i>1?'?page='+i:''));if(i===1)n=Math.max(1,...[...x.matchAll(/[?&;]page=(\d+)/g)].map(m=>+m[1]));
  for(const t of x.split('data-test="product-tile"').slice(1)){const g=k=>txt(t.match(new RegExp('data-test="product-tile__'+k+'"[^>]*>([\\s\\S]*?)</(?:p|div)>'))?.[1]),p=t.match(/base-price__regular[^>]*>\s*<span[^>]*>([^<]*)</),c=g('comparison-price').match(/([\d.,]+) €\/1 (kg|l)\b/);if(!p)continue;
   const d=t.match(/Verfügbar (?:ab|seit) (\d\d)\.(\d\d)\.(\d{4})/),q=g('unit-of-measurement');let nm=g('name').replace(/\s*(ca\.\s*)?\d+([.,]\d+)?\s*(x\s*\d+\s*)?(g|kg|ml|l|er|Stück)\b.*$/i,'').trim()||g('name');
   r.push(offer('aldisued',[g('brandname').replace(/·/g,'').trim()].filter(b=>b&&!nm.toLowerCase().startsWith(b.toLowerCase())).concat(nm).join(' '),q,num(p[1].replace(/\./g,'')),c?`1 ${c[2]} = ${c[1]}`:'',v||(d?`${d[3]}-${d[2]}-${d[1]}`:mon),e))}}};
 const sat=d=>add(d,Math.max(0,5-(new Date(d+'T12:00:00Z').getUTCDay()+6)%7));
 for(const d of [...new Set([...h.matchAll(/\/angebote\/(\d{4}-\d\d-\d\d)/g)].map(m=>m[1]))].filter(d=>d>=mon&&d<=add(next,6)))await read('/angebote/'+d,d,sat(d));
 const w=h.match(/href="(\/produkte\/wochenangebote\/k\/\d+)"/);if(w)await read(w[1],mon,add(mon,5));return r},
async edeka(){const id=process.env.EDEKA_MARKT;if(!/^\d+$/.test(id||''))throw Error('Keine Filiale eingestellt');const h=await page(`https://www.edeka.de/maerkte/${id}/angebote/`),r=[];
 const z=h.replace(/<[^>]*>/g,' ').match(/Gültig vom\s+(\d\d)\.(\d\d)\.(\d{4})\s+bis zum\s+(\d\d)\.(\d\d)\.(\d{4})/);if(!z)throw Error('Gültigkeit fehlt');
 for(const b of h.split('id="dialog-angebot-').slice(1)){const t=b.slice(0,b.indexOf('</dialog')>0?b.indexOf('</dialog'):9000),n=txt(t.match(/<h3[^>]*>([\s\S]*?)<\/h3>/)?.[1]).replace(/^Angebot:\s*/,''),br=txt(t.match(/<\/h3>\s*<span[^>]*text-grey[^>]*>([\s\S]*?)<\/span>/)?.[1]),p=t.match(/preis von ([\d.,]+)\s*€/i)||t.match(/Preis von ([\d.,]+)/),q=txt(t.match(/<span class="inline-block">([\s\S]*?)<\/span>/)?.[1]),g=txt(t).match(/Grundpreis:\s*([^€]*€\s*[\d.,]+)/);if(!n||!p)continue;
  const m=q.match(/(?:\d+\s*x\s*)?\d+(?:[.,]\d+)?(?:-\d+(?:[.,]\d+)?)?\s*(?:kg|g|ml|l)\b|Stück|Bund|je kg/i),app=/APP-Angebot nur gültig/i.test(t);
  const of=offer('edeka',[br&&br.toUpperCase(),n].filter(Boolean).join(' '),m?m[0]:q.slice(0,40),num(p[1]),g?g[1].replace('€',''):'',`${z[3]}-${z[2]}-${z[1]}`,`${z[6]}-${z[5]}-${z[4]}`);if(of){if(app)of.x=1;r.push(of)}}return r},
async penny(){const h=await page('https://www.penny.de/angebote'),r=[];for(const s of [mon,next]){const [y,w]=week(s),k=y+'-'+String(w).padStart(2,'0');const cats=[...new Set([...h.matchAll(new RegExp(k+'/([a-z0-9-]+)','g'))].map(m=>m[1]))].filter(c=>!/haushalt|sport|multimedia|drogerie|pflanzen|feuerwerk|kochen-und-backen|wohnen/.test(c));
  for(const c of cats){let j;try{j=JSON.parse(await page(`https://www.penny.de/.rest/offers/by-category/${k}/${c}`))}catch(e){if(/robots/.test(e.message))throw e;continue}
   const sat=/^framstag/.test(c);for(const t of j.offerTiles||[]){if(!t.title||!/^\d/.test(t.price||'')||/%/.test(t.price))continue;const app=/²/.test(t.price),nb=num((t.basePrice||'').replace(/\(.*/,''));const p=app&&nb?nb:num(t.price);r.push(offer('penny',t.title,t.quantity,p,(t.basePrice||'').match(/\(.*/)?.[0]||'',sat?add(s,4):s,add(s,5),app?num(t.price):0))}}}return r},
async norma(){const h=await page('https://www.norma-online.de/de/angebote/'),r=[],seen=new Set();const urls=[...new Set([...h.matchAll(/href="(\/de\/angebote\/ab-[^"\/]+\/[^"\/?]+-t-\d+\/)/g)].map(m=>m[1]))].filter(u=>!/naechte|kuschel|kfz|feuerwerk|startschuss|mode|werkzeug|haushalt|garten/.test(u)).slice(0,30);
  for(const u of urls){const d=u.match(/ab-[a-z]+,-(\d\d)\.(\d\d)\.(\d\d)/);if(!d)continue;const s=`20${d[3]}-${d[2]}-${d[1]}`;let x;try{x=await page('https://www.norma-online.de'+u)}catch(e){if(/robots/.test(e.message))throw e;continue}
   const e=add(s,5-(new Date(s+'T12:00:00Z').getUTCDay()+6)%7);
   for(const a of x.split('<article').slice(1)){const id=a.match(/id="of_(\d+)"/)?.[1],p=a.match(/produktBox-cont-wrapper-price"[^>]*>([\s\S]*?)<\/li>/);if(!id||!p||seen.has(id)||/Ständig im Sortiment/.test(a))continue;seen.add(id);
    const g=c=>txt(a.match(new RegExp(`class="${c}"[^>]*>([\\s\\S]*?)</(?:strong|h3|li)>`))?.[1]);const bp=[...a.matchAll(/produktBox-txt-price"[^>]*>([\s\S]*?)<\/li>/g)].map(m=>txt(m[1]));r.push(offer('norma',g('supplier')+' '+g('produktBox-txt-headline'),g('produktBox-txt-inh'),num(txt(p[1])),bp[0]||'',s,e,num(a.match(/App\b[^"]*?billiger:\s*([\d,–-]+)/)?.[1])))}}return r}};
const file=new URL('angebote.json',root);let old={};try{old=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
const out={stand:new Date().toISOString(),maerkte:{},o:[]};
for(const [m,f] of Object.entries(M)){let l=[];try{l=(await f()).filter(Boolean).filter(x=>x.v&&x.b&&x.b>=today);if(l.length<(m==='edeka'?1:10))throw Error('nur '+l.length+' Angebote gefunden');out.maerkte[m]={ok:true,stand:today}}
 catch(e){l=(old.o||[]).filter(x=>x.m===m&&!x.hand&&x.b>=today);out.maerkte[m]={ok:false,stand:old.maerkte?.[m]?.stand||null,grund:String(e.message).replace(/https?:\S+/g,'').slice(0,120).trim()}}
 const k=new Set();for(const x of l){const y=[x.n,x.q,x.p,x.v].join('|');if(!k.has(y)){k.add(y);out.o.push(x)}}
 out.maerkte[m].n=k.size;out.maerkte[m].next=l.some(x=>x.v>=next);console.log(m,JSON.stringify(out.maerkte[m]))}
// Von Hand gelesene Angebote (z. B. aus Prospektbildern): angebote-hand.json, laufen von selbst ab
for(const x of JSON.parse(fs.readFileSync(new URL('angebote-hand.json',root),'utf8')))if(x.b>=today){const o=offer(x.m,x.n,x.q,x.p,'',x.v,x.b,x.a);if(o){o.hand=1;out.o.push(o);const k=out.maerkte[x.m]??={ok:true,hand:true,stand:x.stand,n:0,next:false};k.n++;k.next||=x.b>=next}}
if(!out.o.length)throw Error('Gar keine Angebote gefunden');
fs.writeFileSync(file,'{"stand":'+JSON.stringify(out.stand)+',"maerkte":'+JSON.stringify(out.maerkte)+',"o":[\n'+out.o.map(x=>JSON.stringify(x)).join(',\n')+'\n]}\n');
