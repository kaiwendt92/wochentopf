// Liest die Wochenangebote von den öffentlichen Angebotsseiten der Märkte und schreibt angebote.json.
// Übernommen werden nur Fakten: Name, Menge, Preis, Grundpreis, Gültigkeit. Keine Bilder, keine Werbetexte.
// Jede Seite wird höchstens ein paar Mal pro Woche gelesen. robots.txt wird vorher geprüft, Sperren werden respektiert.
import fs from 'node:fs';import vm from 'node:vm';import {match} from './match.mjs';
const root=new URL('../',import.meta.url),ctx={module:{}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(new URL('data.js',root),'utf8'),ctx);const ING=ctx.ING;
const UA='Wochentopf/1.0 (+https://github.com/kaiwendt92/wochentopf)';
const nap=ms=>new Promise(r=>setTimeout(r,ms));
const get=async u=>{await nap(1200);const r=await fetch(u,{headers:{'User-Agent':UA,'Accept-Language':'de-DE'},signal:AbortSignal.timeout(40000)});if(!r.ok)throw Error('HTTP '+r.status+' '+u);return r.text()};
const robots={};
async function allowed(u){const {origin,pathname}=new URL(u);if(!(origin in robots)){await nap(500);const r=await fetch(origin+'/robots.txt',{headers:{'User-Agent':UA}}).catch(()=>null);if(!r||r.status>=500||r.status===401||r.status===403)robots[origin]=null;else robots[origin]=r.ok?await r.text():''}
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
 const n=s.match(/(\d+)\s*(?:er|stück|stk)/);if(n)return [Math.round(p/+n[1]*100)/100,'Stück'];
 return /stück|bund|kopf/.test(s)?[p,'Stück']:null}
function offer(m,name,q,p,b,v,e,ap){name=txt(name);q=txt(q);if(!name||!(p>0))return;const g=base(txt(b),q,p);const o={m,n:name.slice(0,90),q:q.slice(0,60),p,v,b:e};if(g){o.g=g[0];o.e=g[1]}if(ap>0&&ap<p)o.a=ap;
 const kg=g&&g[1]!=='Stück'&&g[0]?p/g[0]*1000:0;const clean=name.replace(/^[A-ZÄÖÜ0-9'’&.\- ]{3,}(?=\s[A-ZÄÖÜ][a-zäöü])/,'').trim();
 const hit=new Map();for(const nm of new Set([name,clean]))for(const [id,x] of match({type:'PRODUCT',name:nm,q:kg?Math.round(kg):0,cats:[],price:p},ING))if(!hit.has(id))hit.set(id,x);if(hit.size)o.z=Object.fromEntries(hit);return o}

const M={
async kaufland(){const h=await page('https://filiale.kaufland.de/angebote/uebersicht.html');const i=h.indexOf('{"component":"OfferTemplate"');if(i<0)throw Error('Datenblock fehlt');
 let d=0,s=false,j=i;for(;j<h.length;j++){const c=h[j];if(s){if(c==='\\')j++;else if(c==='"')s=false}else if(c==='"')s=true;else if(c==='{')d++;else if(c==='}'&&!--d)break}
 const r=[],seen=new Set();for(const cy of JSON.parse(h.slice(i,j+1)).props.offerData.cycles)for(const c of cy.categories){if(/Drogerie|Elektro|Heim|Bekleidung|Feuerwerk/i.test(c.name+c.displayName))continue;for(const o of c.offers||[]){if(seen.has(o.offerId))continue;seen.add(o.offerId);r.push(offer('kaufland',[o.title,o.subtitle].filter(Boolean).join(' '),o.unit,+o.price||num(o.formattedPrice),o.basePrice||'',o.salesFrom||o.dateFrom,o.salesTo||o.dateTo,num(o.loyaltyFormattedPrice)))}}return r},
async aldi(){const r=[];for(const u of ['angebote.html','angebote-vorschau.html']){const h=await page('https://www.aldi-nord.de/'+u);const nd=h.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);if(!nd)throw Error('Datenblock fehlt');
  const find=o=>{if(!o||typeof o!=='object')return;if(typeof o.apiData==='string')return o.apiData;for(const k in o){const x=find(o[k]);if(x)return x}};
  const res=JSON.parse(find(JSON.parse(nd[1]))).find(x=>x[0]==='OFFER_GET')?.[1].res;for(const x of Object.values(res?.algoliaDataMap||{})){const c=JSON.stringify(x.hierarchicalCategories||'');if(/Haushalt|Drogerie|Garten|Mode|Technik|Tier|Spiel|Wohnen|Blumen|Pflanzen/i.test(c))continue;
   for(const pr of x.promotionPrices?.length?x.promotionPrices:[]){const g=pr.basePrice?.[0];r.push(offer('aldi',[x.brandName,x.name].filter(Boolean).join(' '),x.salesUnit||'',pr.priceValue,g?`1 ${g.basePriceScale} = ${g.basePriceValue}`:'',pr.validFromLocalDate,pr.validUntilLocalDate))}}}return r},
async penny(){const h=await page('https://www.penny.de/angebote'),r=[];for(const s of [mon,next]){const [y,w]=week(s),k=y+'-'+String(w).padStart(2,'0');const cats=[...new Set([...h.matchAll(new RegExp(k+'/([a-z0-9-]+)','g'))].map(m=>m[1]))].filter(c=>!/haushalt|sport|multimedia|drogerie|pflanzen|feuerwerk|kochen-und-backen|wohnen/.test(c));
  for(const c of cats){let j;try{j=JSON.parse(await page(`https://www.penny.de/.rest/offers/by-category/${k}/${c}`))}catch(e){if(/robots/.test(e.message))throw e;continue}
   const sat=/^framstag/.test(c);for(const t of j.offerTiles||[]){if(!t.title||!/^\d/.test(t.price||''))continue;const app=/²/.test(t.price),nb=num((t.basePrice||'').replace(/\(.*/,''));const p=app&&nb?nb:num(t.price);r.push(offer('penny',t.title,t.quantity,p,(t.basePrice||'').match(/\(.*/)?.[0]||'',sat?add(s,4):s,add(s,5),app?num(t.price):0))}}}return r},
async rewe(){const h=await page('https://www.rewe.de/angebote/nationale-angebote/'),r=[],seen=new Set();for(const b of h.split('class="sos-offer"').slice(1)){const w=b.match(/data-offer-week="(\d{4})\/(\d+)"/),n=b.match(/data-offer-title="([^"]*)"/),p=b.match(/cor-offer-price__tag-price">([^<]*)</),id=b.match(/data-offer-nan="(\d+)"/)?.[1]+w?.[0],c=b.match(/data-category="([^"]*)"/)?.[1]||'';if(!w||!n||!p||seen.has(id)||/drogerie|tier|freizeit|haushalt/.test(c))continue;seen.add(id);
  const s=[mon,next].find(x=>{const [y,k]=week(x);return y===+w[1]&&k===+w[2]});if(!s)continue;const ad=[...b.matchAll(/cor-offer-information__additional">([^<]*)</g)].map(m=>txt(m[1]));r.push(offer('rewe',n[1],ad.filter(x=>!/=/.test(x)).join(' '),num(txt(p[1])),ad.join(' '),s,add(s,5)))}return r},
async norma(){const h=await page('https://www.norma-online.de/de/angebote/'),r=[],seen=new Set();const urls=[...new Set([...h.matchAll(/href="(\/de\/angebote\/ab-[^"\/]+\/[^"\/?]+-t-\d+\/)/g)].map(m=>m[1]))].filter(u=>!/naechte|kuschel|kfz|feuerwerk|startschuss|mode|werkzeug|haushalt|garten/.test(u)).slice(0,30);
  for(const u of urls){const d=u.match(/ab-[a-z]+,-(\d\d)\.(\d\d)\.(\d\d)/);if(!d)continue;const s=`20${d[3]}-${d[2]}-${d[1]}`;let x;try{x=await page('https://www.norma-online.de'+u)}catch(e){if(/robots/.test(e.message))throw e;continue}
   const e=add(s,5-(new Date(s+'T12:00:00Z').getUTCDay()+6)%7);
   for(const a of x.split('<article').slice(1)){const id=a.match(/id="of_(\d+)"/)?.[1],p=a.match(/produktBox-cont-wrapper-price"[^>]*>([\s\S]*?)<\/li>/);if(!id||!p||seen.has(id)||/Ständig im Sortiment/.test(a))continue;seen.add(id);
    const g=c=>txt(a.match(new RegExp(`class="${c}"[^>]*>([\\s\\S]*?)</(?:strong|h3|li)>`))?.[1]);const bp=[...a.matchAll(/produktBox-txt-price"[^>]*>([\s\S]*?)<\/li>/g)].map(m=>txt(m[1]));r.push(offer('norma',g('supplier')+' '+g('produktBox-txt-headline'),g('produktBox-txt-inh'),num(txt(p[1])),bp[0]||'',s,e))}}return r}};
const file=new URL('angebote.json',root);let old={};try{old=JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
const out={stand:new Date().toISOString(),maerkte:{},o:[]};
for(const [m,f] of Object.entries(M)){let l=[];try{l=(await f()).filter(Boolean).filter(x=>x.v&&x.b&&x.b>=today);if(l.length<10)throw Error('nur '+l.length+' Angebote gefunden');out.maerkte[m]={ok:true,stand:today}}
 catch(e){l=(old.o||[]).filter(x=>x.m===m&&!x.hand&&x.b>=today);out.maerkte[m]={ok:false,stand:old.maerkte?.[m]?.stand||null,grund:String(e.message).slice(0,160)}}
 const k=new Set();for(const x of l){const y=[x.n,x.q,x.p,x.v].join('|');if(!k.has(y)){k.add(y);out.o.push(x)}}
 out.maerkte[m].n=k.size;out.maerkte[m].next=l.some(x=>x.v>=next);console.log(m,JSON.stringify(out.maerkte[m]))}
// Von Hand gelesene Angebote (z. B. aus Prospektbildern): angebote-hand.json, laufen von selbst ab
try{for(const x of JSON.parse(fs.readFileSync(new URL('angebote-hand.json',root),'utf8')))if(x.b>=today){const o=offer(x.m,x.n,x.q,x.p,'',x.v,x.b,x.a);if(o){o.hand=1;out.o.push(o);out.maerkte[x.m]??={ok:true,hand:true,stand:x.stand,n:0,next:true};out.maerkte[x.m].n++}}}catch{}
if(!out.o.length)throw Error('Gar keine Angebote gefunden');
fs.writeFileSync(file,'{"stand":'+JSON.stringify(out.stand)+',"maerkte":'+JSON.stringify(out.maerkte)+',"o":[\n'+out.o.map(x=>JSON.stringify(x)).join(',\n')+'\n]}\n');
