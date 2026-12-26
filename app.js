{
const $=s=>document.querySelector(s),app=$('#app'),nav=$('#nav'),dlg=$('#dlg');
const esc=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const eur=v=>Number(v).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const nf=v=>(Math.round(v*100)/100).toLocaleString('de-DE');
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const day=(s,o={weekday:'long',day:'numeric',month:'short'})=>{const [y,m,d]=s.split('-');return new Date(+y,m-1,+d).toLocaleDateString('de-DE',o)};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const DEF={budget:50,portions:2,diet:'alles',noPork:false,allergies:[],dislikes:[],maxTime:0,deal:1,oven:true,blender:true,apps:[],cuisines:[],goals:[],markets:['aldisued','lidl'],lunch:false,prep:0,kinder:{},ohne:[],prof:null};
const APPS={lidl:'Lidl Plus',kaufland:'Kaufland Card XTRA',penny:'Penny App',norma:'Norma Plus App',edeka:'Edeka App'};
const PROF={on:true,kcal:2200,p:110,c:275,f:73,share:40,v:'aus'};
/* Ältere gespeicherte Einstellungen kennen nur einen Markttyp */
const fix=s=>{const r={...DEF,...s};if(!s?.markets)r.markets={supermarkt:['rewe','edeka'],bio:['bio']}[s?.store]||DEF.markets;r.markets=[...new Set(r.markets.map(m=>m==='aldi'?'aldisued':m))].filter(m=>MARKETS[m]);if(!r.markets.length)r.markets=DEF.markets;delete r.store;if(!Array.isArray(s?.apps))r.apps=s?.app?Object.keys(APPS):[];r.apps=r.apps.filter(m=>APPS[m]);delete r.app;const ki=r.kinder&&typeof r.kinder==='object'?r.kinder:{};r.kinder=Object.fromEntries(Object.keys(ALTER).filter(k=>k!=='baby'&&ki[k]>0).map(k=>[k,Math.min(9,Math.round(ki[k]))]));r.ohne=Array.isArray(r.ohne)?r.ohne.filter(x=>typeof x==='string'):[];return K?{...r,...K.regeln(),prof:null}:r};
/* K: geöffneter Haushalt aus konto.js, sonst null. Dort gelten die gemeinsamen Regeln, und jede Portion zählt für den Einkauf einfach. Eigene Ziele (ich) ändern nur die Anzeige. */
let K=null;const ich=s=>K?{...s,prof:K.ziele()}:s;
/* Angemeldet ohne Haushalt gilt das eigene Profil zusätzlich zu dem, was beim Planen gewählt wurde. Es kommt erst beim Rechnen dazu (mit), damit es nie im lokalen Stand landet. */
const mitKonto=typeof KONTO==='object'&&KONTO.an,eigen=()=>mitKonto&&!K?KONTO.eigen():null;
function mit(s){const e=eigen();if(!e)return s;const st=['alles','fisch','veggie','vegan'],r=e.regeln;return {...s,allergies:[...new Set([...s.allergies,...r.allergies])],dislikes:[...new Set([...s.dislikes,...r.dislikes])],diet:st[Math.max(st.indexOf(s.diet),st.indexOf(r.diet))]||'vegan',noPork:s.noPork||r.noPork}}
let DATA={},OFFER={o:[],maerkte:{},stand:''},byShop=true,oq='Joghurt',ow=null,omine=false,oapp=false;
const INFO={lidl:['Wird einmal pro Woche aus dem Prospekt abgelesen.','https://www.lidl.de/c/online-prospekte/s10005610'],aldisued:['Obst und Gemüse zum Tagespreis fehlen.','https://www.aldi-sued.de/angebote'],rewe:['Lehnt automatische Abrufe ab.','https://www.rewe.de/angebote/nationale-angebote/'],edeka:['Angebote der eingestellten Filiale, meist erst ab Wochenbeginn.','https://www.edeka.de/angebote/'],netto:['Angebote gibt es nur je Filiale.','https://www.netto-online.de/filialangebote'],kaufland:['Je nach Filiale können Angebote abweichen.','https://filiale.kaufland.de/angebote/uebersicht.html'],penny:['Je nach Region können Angebote abweichen.','https://www.penny.de/angebote'],norma:['','https://www.norma-online.de/de/angebote/']};
const DIET={alles:'Ich esse alles',veggie:'Vegetarisch',vegan:'Vegan',fisch:'Pescetarisch'};
const GOAL={schnell:'Schnell gekocht',protein:'Viel Eiweiß',leicht:'Weniger Kalorien',fleischarm:'Wenig Fleisch'};
let S={...DEF},P=null,I={},H={},view='wiz',step=0,W=null,q='',qd='',qh='',rf='alle',touched=false,cook=null,tick=null;
/* I: Einzelwerte {art-id:{k,id,v}} für Haken, Preise, Favoriten, eigene Artikel. H: frühere Pläne */
const vals=k=>Object.values(I).filter(x=>x.k===k);
const nums=k=>Object.fromEntries(vals(k).filter(x=>Number.isFinite(x.v)).map(x=>[x.id,x.v]));
/* o.a = Preis mit App, o.x = Angebot gibt es nur mit App */
const offP=(o,apps=S.apps)=>o.a&&apps.includes(o.m)?o.a:o.p,offOk=(o,apps=S.apps)=>!o.x||apps.includes(o.m),isApp=(o,apps=S.apps)=>!!(o.x||o.a&&apps.includes(o.m));
/* Angebote nach Zutat, die spätestens zwei Tage nach dem ersten Kochtag starten und dann noch gelten */
function offers(days,apps=S.apps){const r={};if(!days.length)return r;const a=[...days].sort(),t=iso(new Date()),from=a[0]<t?t:a[0],dd=from.split('-'),lim=iso(new Date(+dd[0],dd[1]-1,+dd[2]+2)),to=lim<a.at(-1)?lim:a.at(-1);for(const o of OFFER.o)if(o.z&&offOk(o,apps)&&o.v<=to&&o.b>=from)for(const id of o.z){const size=o.e==='Stück'?o.p/o.g*ING[id].g:o.p/o.g*1000;(r[id]??=[]).push({...o,p:offP(o,apps),app:isApp(o,apps),size})}return r}
const own=(days=P?.slots.map(x=>x.d)||[],apps=S.apps)=>({any:nums('price'),mine:nums('mp'),data:DATA,off:offers(days,apps)});
const favs=()=>vals('fav').map(x=>x.id);
/* Bewertungen: 1 gern wieder, 0 war okay, -1 nie wieder */
const bew=n=>vals('bew').filter(x=>x.v===n).map(x=>x.id),geschmack=()=>({favs:favs(),gern:bew(1),nie:bew(-1)});
/* Speicher: sofort im Browser, dazu in der Datenbank der Seite */
let db=null,ready=false;const queue=new Map(),busy=new Set();
const ls=()=>{if(K)return;try{localStorage.setItem('wochentopf',JSON.stringify({S,P,I,H}))}catch{}};
function put(path,val){queue.set(path,val);ls();flush()}
async function flush(){if(!db||!ready)return;for(const [p,v] of [...queue]){if(busy.has(p))continue;busy.add(p);queue.delete(p);
 (async()=>{try{v===null?await db.doc(p).delete():await db.doc(p).set(v)}catch{toast('Nur auf diesem Gerät gespeichert.')}busy.delete(p);if(queue.has(p))flush()})()}}
const setI=(k,id,v)=>{const key=k+'-'+id;if(v==null){delete I[key];put('items/'+key,null)}else{I[key]={k,id,v};put('items/'+key,I[key])}};
/* Der Preis wird gemerkt, solange der Plan läuft, damit später ein Vergleich möglich ist */
const keepC=()=>{if(OFFER.o.length&&P.slots.some(x=>x.d>=iso(new Date())))P.c=total()};
const saveP=()=>{keepC();put('app/plan',P)},saveS=()=>put('app/settings',S);
const okPlan=p=>p&&Array.isArray(p.slots)&&p.s?{...p,s:fix(p.s),have:p.have||[],slots:ordne(p.slots.filter(x=>x&&x.d&&(!x.id||RBY[x.id])))}:null;
/* Reste gibt es nur, wenn am Tag davor auch gekocht wird */
function ordne(l){const v=kochslots(l);l.forEach((x,i)=>{if(!x.rest)return;const k=l[v[i]];if(v[i]===i||!k.id)delete x.rest;else x.id=k.id});return l}
/* Alle Slots, für die mit Slot i zusammen gekocht wird */
const topf=i=>{const v=kochslots(P.slots);return P.slots.flatMap((_,j)=>v[j]===v[i]?[j]:[])};
const skip=p=>queue.has(p)||busy.has(p);
async function connect(d){if(d)db=d;else try{db=await window.claude?.use?.('db')}catch{}if(!db)return;
 let got=0;const first=()=>{if(++got===3){ready=true;flush()}};
 const sub=(c,fn)=>{let f=false;db.collection(c).onSnapshot(s=>{if(s.metadata?.fromCache&&!s.docs.length)return;fn(s.docs);if(!f){f=true;first()}ls();refresh()},()=>{})};
 sub('app',ds=>{for(const d of ds){if(d.id==='settings'&&!skip('app/settings'))S=fix(structuredClone(d.data()));
   if(d.id==='plan'){const r=okPlan(structuredClone(d.data()));if(!skip('app/plan')){P=r;if(P&&view==='wiz'&&!touched)view='plan'}else if(!ready&&r&&P&&r.id!==P.id){H[r.id]=r;put('plans/'+r.id,r)}}}});
 sub('items',ds=>{const n={};for(const d of ds)if(!skip('items/'+d.id))n[d.id]=d.data();for(const k in I)if(skip('items/'+k))n[k]=I[k];I=n});
 sub('plans',ds=>{const n={};for(const d of ds)n[d.id]=okPlan(structuredClone(d.data()));for(const k in H)if(skip('plans/'+k))n[k]=H[k];H=n})}
const refresh=()=>{if(!(view==='wiz'&&touched))neu()};
/* Neu zeichnen, ohne beim Tippen zu stören: Eingabe, Cursor und Fokus bleiben. Während einer laufenden Zeicheneingabe (Akzente, Wischen) wird gewartet. */
let tippt=false,offenNeu=false;
function neu(){if(tippt){offenNeu=true;return}const a=document.activeElement,drin=app.contains(a),feld=drin&&a.tagName==='INPUT'&&a.id,x=feld&&{v:a.value,s:a.selectionStart,e:a.selectionEnd,l:a.scrollLeft},d=drin&&a.dataset;render();
 if(feld){const n=document.getElementById(feld);if(n){if(n.value!==x.v)n.value=x.v;n.focus({preventScroll:true});if(x.s!=null)n.setSelectionRange(x.s,x.e);n.scrollLeft=x.l}}
 else if(d?.a)app.querySelector(`[data-a="${d.a}"]`+(d.v!=null?`[data-v="${CSS.escape(d.v)}"]`:''))?.focus({preventScroll:true})}
document.addEventListener('compositionstart',()=>tippt=true);document.addEventListener('compositionend',()=>{tippt=false;if(offenNeu){offenNeu=false;setTimeout(refresh)}});
/* Haushalt öffnen (h) oder zurück zum lokalen Stand (null) */
function haus(h,dialog){K=h;db=null;ready=false;queue.clear();busy.clear();W=null;touched=false;step=0;P=null;I={};H={};S=fix(h?{portions:Math.min(6,h.anzahl()||1)}:{});if(!dialog)dlg.close();if(h){if(view==='wiz')view='plan';connect(h.db)}else{lokal();view=P?'plan':'wiz'}render()}
function regelnNeu(){S=fix(S);if(P)P.s=fix(P.s);for(const x of Object.values(H))if(x)x.s=fix(x.s);if(W)Object.assign(W,K.regeln());neu()}
/* Im Haushalt entsteht ein neuer Plan nur mit frisch geholten Regeln, sonst gar nicht */
let prueft=false;
const frisch=fn=>K||mitKonto&&KONTO.angemeldet()?frischH(fn):fn();
async function frischH(fn){if(prueft)return;prueft=true;const k=K,WT='Einen Moment, die Allergien werden geprüft.',z=setTimeout(()=>toast(WT,true),500),x=await KONTO.regelnFrisch();clearTimeout(z);if($('#toast').textContent===WT)$('#toast').textContent='';prueft=false;if(K!==k||x==='weg')return;
 if(x)return show(`<div class="rb"><h2>Gerade geht kein neuer Plan</h2><p>${x==='version'?`${k?'Im Haushalt':'In deinem Profil'} ist eine Allergie eingetragen, die diese Version der App nicht kennt. Lade die Seite neu.`:`Ohne Verbindung lassen sich die Allergien ${k?'in eurem Haushalt':'aus deinem Profil'} nicht prüfen. Deshalb bleibt alles, wie es ist.`}</p>${close}</div>`);fn()}
const passt=x=>!(K||eigen())||safe(RBY[x.id],mit(P.s));
function hausBox(){const E=eigen();if(!(K||E)||!P)return '';const n=P.slots.filter(x=>x.id&&!passt(x)).length,o=[];
 if(K?.konflikt())o.push(`<div class="box hin"><h3>Der Plan wurde gleichzeitig geändert</h3><p>Du siehst den neuen Stand. Deine eigene Änderung ist nicht im Plan, aber noch hier.</p><div class="row">${btn('sec','kneu','Neuen Stand behalten')}${btn('sec','kmein','Meine Fassung nehmen')}</div></div>`);
 if(!(K||E).bekannt()){if(K||E.fehlt())o.push(`<div class="box hin"><h3>Allergien nicht geprüft</h3><p>Die Angaben aus ${K?'eurem Haushalt':'deinem Profil'} konnten nicht geladen werden. Prüfe die Gerichte selbst, bis die Verbindung wieder da ist.</p></div>`)}
 else if(n)o.push(`<div class="box hin"><h3>${n===1?'Ein Gericht passt':n+' Gerichte passen'} nicht mehr</h3><p>${n===1?'Es verträgt':'Sie vertragen'} sich nicht mit den Allergien oder der Ernährung ${K?'in eurem Haushalt':'aus deinem Profil'}.</p><div class="row">${btn('go','ersetz',n===1?'Gericht ersetzen':'Gerichte ersetzen')}</div></div>`);return o.join('')}
let tt;const toast=(t,bleibt)=>{const e=$('#toast');if(mitKonto)(dlg.open?dlg:document.body).append(e);e.textContent=t;clearTimeout(tt);if(!bleibt)tt=setTimeout(()=>e.textContent='',3200)};

/* Teller: aus den Farben und Formen der Zutaten gezeichnet */
const plates={};
function plate(id){if(plates[id])return plates[id];const r=RBY[id];let h=7;for(const c of id)h=(h*31+c.charCodeAt(0))>>>0;const R=()=>((h=(h*1103515245+12345)>>>0)>>>8)/16777216;
 const z=Object.keys(r.z).map(x=>ING[x]).filter(x=>x.sh);const carb=z.find(x=>x.sh==='n'||x.sh==='g')||z[0],sauce=z.find(x=>x.sh==='s');
 let o=`<ellipse cx="53" cy="57" rx="45" ry="43" fill="#2b1226" opacity=".2"/><circle cx="50" cy="50" r="45" fill="#fffaf0"/><circle cx="50" cy="50" r="36.5" fill="#efe3cf"/><circle cx="50" cy="50" r="34" fill="${(sauce||carb).col}"/><path d="M18 40A34 34 0 0 1 50 16A36 36 0 0 0 18 40Z" fill="#fff" opacity=".35"/>`;
 const at=(m,f)=>{for(let i=0;i<m;i++){const a=R()*6.283,d=Math.sqrt(R())*26;o+=f(50+Math.cos(a)*d,50+Math.sin(a)*d,R()*360|0)}};
 const N=v=>v.toFixed(1);
 if(carb.sh==='n')at(20,(x,y,a)=>`<path d="M-11 0Q-4 -9 3 -1T12 1" transform="translate(${N(50+(x-50)*.8)} ${N(50+(y-50)*.8)}) rotate(${a})" fill="none" stroke="${a%3?carb.col:'#d99b2c'}" stroke-width="2.6" stroke-linecap="round"/>`);
 if(carb.sh==='g'){o+=`<path d="M22 58Q20 28 46 24Q60 34 52 56Q42 74 22 58Z" fill="${carb.col}"/>`;for(let i=0;i<26;i++)o+=`<ellipse cx="${N(27+R()*22)}" cy="${N(32+R()*28)}" rx="1.7" ry=".8" fill="#2b1226" opacity=".16"/>`}
 const F={
 c:(c,x,y,a)=>`<g transform="translate(${x} ${y}) rotate(${a%90})"><rect x="-4.5" y="-3.5" width="10" height="9" rx="2" fill="#2b1226" opacity=".25"/><rect x="-5" y="-5" width="10" height="9" rx="2" fill="${c}"/><rect x="-4" y="-4" width="8" height="2.4" rx="1" fill="#fff" opacity=".3"/></g>`,
 d:(c,x,y,a)=>`<g transform="translate(${x} ${y})"><circle cx=".7" cy="1.4" r="6" fill="#2b1226" opacity=".25"/><circle r="6" fill="${c}"/><circle r="4.2" fill="#fff" opacity=".28"/></g>`,
 b:(c,x,y,a)=>`<g transform="translate(${x} ${y}) rotate(${a})"><ellipse cx=".5" cy="1" rx="4.4" ry="3.1" fill="#2b1226" opacity=".25"/><ellipse rx="4.3" ry="3" fill="${c}"/><ellipse cx="-1" cy="-1" rx="1.8" ry=".8" fill="#fff" opacity=".4"/></g>`,
 l:(c,x,y,a)=>`<g transform="translate(${x} ${y}) rotate(${a})"><path d="M-7 0Q0 -6 7 0Q0 6 -7 0Z" fill="${c}"/><path d="M-6 0H6" stroke="#fff" stroke-width=".7" opacity=".5"/></g>`,
 k:(c,x,y,a)=>`<g transform="translate(${x} ${y}) rotate(${a%60-30})"><rect x="-2" y="0" width="4" height="8" rx="1.5" fill="#b9d08a"/><circle cx="-4" r="4.4" fill="${c}"/><circle cx="4" r="4.4" fill="${c}"/><circle cy="-4" r="5" fill="${c}"/><circle cx="-1" cy="-5" r="1.8" fill="#fff" opacity=".25"/></g>`};
 const tops=z.filter(x=>x!==carb&&x!==sauce&&F[x.sh]).slice(0,4);if(F[carb.sh])tops.unshift(carb);
 for(const x of tops)at(tops.length<3?9:6,(X,Y,a)=>F[x.sh](x.col,N(X),N(Y),a));
 return plates[id]=`<svg class="pl" viewBox="2 2 98 100" aria-hidden="true">${o}</svg>`}

const chip=(a,v,l,on)=>`<button data-a="${a}" data-v="${esc(v)}" aria-pressed="${!!on}">${esc(l)}</button>`;
const btn=(c,a,l,x='')=>`<button class="${c}" data-a="${a}" ${x}>${l}</button>`;
const amt=(id,v)=>{const g=ING[id];if((g.u==='g'||g.u==='ml')&&v>=1000)return nf(v/1000)+(g.u==='g'?' kg':' l');return nf(g.u==='g'||g.u==='ml'?Math.round(v):Math.round(v*4)/4)+' '+(g.u==='Zehen'&&v<=1?'Zehe':g.u==='Prise'&&v>1?'Prisen':g.u)};
const pids=p=>p.slots.filter(x=>x.id).map(x=>x.id);
const total=()=>cost(pids(P),P.s,P.have,own());

/* Tage */
function dates(scope){const t=new Date(),wd=(t.getDay()+6)%7,out=[],from=scope==='next'?7-wd:0,to=scope==='next'?13-wd:6-wd;for(let i=from;i<=to;i++)out.push(iso(new Date(t.getFullYear(),t.getMonth(),t.getDate()+i)));return out}
function startW(scope='this'){W={...structuredClone(S),scope,days:dates(scope),have:[]};step=S.prof||K?1:0;if(!W.prof)W.prof={...PROF,on:false};anteil=anteile(W.prof);view='wiz';q=qd=qh=''}
/* Ziele: ein Wert ändert die anderen mit. Beim Tippen bleiben Feld und Cursor unberührt. */
let anteil=null;const zielChips=(a,g)=>[...Object.entries(MAKRO).map(([k,v])=>[k,v[0]]),['eig','Eigene Verteilung']].map(([k,l])=>chip(a,k,l,MAKRO[g.v]?g.v===k:k==='eig')).join('');
function zielTippen(g,pre,t,a,wo){const k=t.id.slice(pre.length);zielSetzen(g,k,Math.min(9999,parseInt(t.value.replace(/\D/g,''))||0),a);
 for(const x of ['kcal','p','c','f'])if(x!==k)wo.querySelector('#'+pre+x).value=g[x]||'';
 for(const b of wo.querySelectorAll('[data-a=verteilung],[data-a=k-verteilung]'))b.setAttribute('aria-pressed',MAKRO[g.v]?g.v===b.dataset.v:b.dataset.v==='eig');
 const m=wo.querySelector('#mk,#kzt');if(m)m.innerHTML=macroTxt(g);return k==='kcal'?a:anteile(g)}
/* Wer isst mit? Im Haushalt zählen die angelegten Kinder, die nicht abgewählt sind, sonst die eingetragene Zahl je Altersgruppe. */
const wKinder=()=>K?hKinder(W.ohne):W.kinder;const hKinder=ohne=>{const r={};for(const k of K.kinder())if(k.gruppe!=='baby'&&ALTER[k.gruppe]&&!ohne.includes(k.id))r[k.gruppe]=(r[k.gruppe]||0)+1;return r};
/* Kommt ein Kind dazu oder wird älter, passt der laufende Plan nicht mehr zu den Mengen */
const esserNeu=()=>K&&P&&P.slots.some(x=>x.id&&x.d>=iso(new Date()))&&K.bekannt()&&esser({...P.s,kinder:hKinder(P.s.ohne)})!==esser(P.s);
const esserBox=()=>esserNeu()?`<div class="box hin"><h3>Bei euch essen jetzt andere mit</h3><p>Der Plan rechnet für ${wer(P.s)}. Jetzt müsste er für ${wer({...P.s,kinder:hKinder(P.s.ohne)})} reichen.</p>${btn('sec','esserneu','Mengen anpassen')}</div>`:'';
const wer=s=>{const n=kinderZahl(s);return n?`${s.portions} ${s.portions===1?'Erwachsenen':'Erwachsene'} und ${n} ${n===1?'Kind':'Kinder'}`:`${s.portions} ${s.portions===1?'Person':'Personen'}`};
const pz=v=>nf(Math.round(v*10)/10);
function kinderTeil(){const n=esser({portions:W.portions,kinder:wKinder()}),z=kinderZahl({kinder:wKinder()}),txt=z?`<p class="dim" style="margin-top:8px">Zusammen etwa ${pz(n)} normale Portionen je Gericht. Kinder bekommen je nach Alter weniger.</p>`:'';
 if(K){const l=K.kinder().filter(k=>ALTER[k.gruppe]),b=l.filter(k=>k.gruppe==='baby');return `<div><h3>Kinder</h3><div class="chips">${l.filter(k=>k.gruppe!=='baby').map(k=>chip('kid',k.id,k.name,!W.ohne.includes(k.id))).join('')}</div>${btn('lnk','k-kind',l.length?'Weiteres Kind anlegen':'Kind anlegen')}${txt}${b.length?`<p class="dim" style="margin-top:8px">Für ${b.map(k=>esc(k.name)).join(' und ')} plant die App unter 1 Jahr keine Portion. Die Rezepte enthalten Salz und teils Honig.</p>`:''}</div>`}
 const an=z>0||W.kz;return `<div><h3>Kinder</h3><div class="chips">${chip('kz','0','Keine Kinder',!an)}${chip('kz','1','Kinder essen mit',an)}</div>${an?`<div class="krows">${Object.entries(ALTER).filter(([k])=>k!=='baby').map(([k,v])=>`<div class="row sp"><span>${v[0]}</span><span class="row">${btn('sec','kn','−',`data-v="${k}" data-p="-1" aria-label="${v[0]}: ein Kind weniger"`)}<b class="num" style="min-width:1.2em;text-align:center">${W.kinder[k]||0}</b>${btn('sec','kn','+',`data-v="${k}" data-p="1" aria-label="${v[0]}: ein Kind mehr"`)}</span></div>`).join('')}</div>${txt}<p class="dim" style="margin-top:8px">Unter 1 Jahr plant die App keine Portion. Die Rezepte enthalten Salz und teils Honig. Allergien von Kindern trägst du im nächsten Schritt mit ein.</p>`:''}</div>`}
const paare=()=>Math.min(W.prep||0,maxReste([...W.days].sort()));
const toggle=(a,v)=>a.includes(v)?a.filter(x=>x!==v):[...a,v];

const pickList=(a,sel,query)=>{const t=query.trim().toLowerCase();return Object.values(ING).filter(x=>x.a!==6&&(sel.includes(x.id)||!t||x.n.toLowerCase().includes(t))).sort((x,y)=>sel.includes(y.id)-sel.includes(x.id)||x.n.localeCompare(y.n,'de')).map(x=>chip(a,x.id,x.n.replace(/ \(.*/,''),sel.includes(x.id))).join('')||'<p>Nichts gefunden.</p>'};
function wizard(){if(!W)startW();const nr=paare(),mx=maxReste([...W.days].sort()),slots=(W.days.length-nr)*(W.lunch?2:1),g0=mit(W),fit=REC.filter(r=>matches(r,g0)).length,warm=REC.some(r=>r.auf&&matches(r,g0));
 const g=W.prof,num=(k,l,u)=>`<label class="fld" for="k_${k}">${l}<span><input id="k_${k}" inputmode="numeric" value="${g[k]||''}">${u}</span></label>`;
 const pages=[()=>`<div class="hero">${plate('shakshuka')}${plate('rotescurry')}${plate('taboule')}</div>
  <div><h1>Dein Profil</h1><p style="margin-top:10px">Mit Tageszielen wählt die App passende Gerichte und berechnet deine Portionsgröße.</p></div>
  <div class="chips">${chip('pon','1','Mit Zielen planen',g.on)}${chip('pon','0','Ohne Ziele',!g.on)}</div>
  ${g.on?`<div><h3>Mein Tagesziel</h3><div class="chips" style="margin-bottom:14px">${zielChips('verteilung',g)}</div><div class="flds">${num('kcal','Kalorien','kcal')}${num('p','Eiweiß','g')}${num('c','Kohlenhydrate','g')}${num('f','Fett','g')}</div><p id="mk" style="margin-top:10px">${macroTxt(g)}</p></div>
  <div><h3>Anteil für die geplanten Mahlzeiten</h3><div class="chips">${[30,40,50,60,70,80].map(n=>chip('share',n,n+' %',g.share===n)).join('')}</div><p class="dim" id="tg" style="margin-top:8px">${tgTxt()}</p></div>`:''}`,
 ()=>`<h1>Was darf ${W.scope==='next'?'die nächste Woche':'der Rest der Woche'} kosten?</h1>
  <div><div class="bud">${btn('','bud','−','data-v="-5" aria-label="5 Euro weniger"')}<label><input id="budget" inputmode="numeric" value="${W.budget}" aria-label="Budget in Euro"><span>€</span></label>${btn('','bud','+','data-v="5" aria-label="5 Euro mehr"')}</div><p class="dim" id="per" style="margin-top:8px;text-align:center">${perTxt()}</p></div>
  <div><h3>Zeitraum</h3><div class="chips">${chip('scope','this','Rest dieser Woche',W.scope==='this')}${chip('scope','next','Nächste Woche',W.scope==='next')}</div><div class="chips" style="margin-top:8px">${dates(W.scope).map(d=>chip('day',d,day(d,{weekday:'short',day:'numeric'}),W.days.includes(d))).join('')}</div></div>
  <div><h3>Mahlzeiten am Tag</h3><div class="chips">${chip('lunch','0','Eine warme Mahlzeit',!W.lunch)}${chip('lunch','1','Mittag und Abend',W.lunch)}</div></div>
  ${mx?`<div><h3>An wie vielen Tagen willst du kochen?</h3><div class="chips">${Array.from({length:mx+1},(_,k)=>chip('prep',k,k?`An ${W.days.length-k} ${W.days.length-k===1?'Tag':'Tagen'}`:'Jeden Tag',nr===k)).join('')}</div>${nr?`<p class="dim" style="margin-top:8px">${warm?`Du kochst ${nr===1?'einmal':nr+'-mal'} für 2 Tage. Am Tag danach gibt es dasselbe noch einmal. Dafür nimmt die App nur Gerichte, die dann noch schmecken.`:'Von den passenden Rezepten eignet sich keins für 2 Tage. Deshalb wird jeden Tag gekocht.'}</p>`:''}</div>`:''}
  <div><h3>Erwachsene, die mitessen</h3><div class="chips">${[1,2,3,4,5,6].map(n=>chip('por',n,n,W.portions===n)).join('')}</div></div>
  ${kinderTeil()}
  <div><h3>Wo kaufst du normalerweise ein?</h3><div class="chips">${Object.entries(MARKETS).map(([k,v])=>chip('mkt',k,v[0],W.markets.includes(k))).join('')}</div><p class="dim" style="margin-top:8px">Für jede Zutat zählt das günstigste Prospektangebot aus diesen Märkten.</p></div>
  ${W.markets.some(m=>APPS[m])?`<div><h3>Welche Apps und Karten hast du?</h3><div class="chips">${Object.entries(APPS).filter(([k])=>W.markets.includes(k)).map(([k,v])=>chip('app',k,v,W.apps.includes(k))).join('')}</div><p class="dim" style="margin-top:8px">Nur mit ausgewählter App zählt der günstigere App-Preis. Persönliche Coupons sind nicht enthalten.</p></div>`:''}`,
 ()=>K?`<h1>Das gilt für euch</h1><p>Die App plant nur Gerichte, die zu allen im Haushalt passen.</p>${K.bekannt()?`<div class="box"><ul class="kr"><li><b>Ernährung:</b> ${W.diet==='alles'?'keine Einschränkung':DIET[W.diet]}${W.noPork?', kein Schwein':''}</li><li><b>Allergien:</b> ${W.allergies.map(a=>ALLERG[a]).join(', ')||'keine'}</li><li><b>Mag jemand nicht:</b> ${W.dislikes.filter(d=>Object.hasOwn(ING,d)).map(cut).join(', ')||'nichts angegeben'}</li></ul></div>`:'<p><b>Eure Angaben sind noch nicht geladen.</b> Ohne sie entsteht kein Plan.</p>'}<p class="dim">Gefiltert wird nach typischen Zutaten. Prüfe bei Allergien immer die Packung, auch auf Spuren.</p><div>${btn('sec','k-profil','Meine Angaben ändern')}</div>`:`<h1>Wie isst du?</h1>${eigen()?`<div class="box"><p><b>Dein Profil gilt immer mit.</b> ${KONTO.profilText()}</p>${btn('lnk','k-profil','Profil ändern')}</div>`:''}<div><h3>Ernährung</h3><div class="chips">${Object.entries(DIET).map(([k,v])=>chip('diet',k,v,W.diet===k)).join('')}${chip('pork','1','Kein Schwein',W.noPork)}</div></div>
  <div><h3>Allergien und Unverträglichkeiten</h3><div class="chips">${Object.entries(ALLERG).map(([k,v])=>chip('alg',k,v,W.allergies.includes(k))).join('')}</div><p class="dim" style="margin-top:8px">Gefiltert wird nach typischen Zutaten. Prüfe bei Allergien immer die Packung, auch auf Spuren.</p></div>
  <div><h3>Mag ich nicht</h3><input id="qd" type="search" placeholder="Zutat suchen" aria-label="Zutat suchen, die du nicht magst" value="${esc(qd)}"><div class="chips pick" id="ld">${pickList('dis',W.dislikes,qd)}</div></div>`,
 ()=>`<h1>Worauf hast du Lust?</h1><div><h3>Küche</h3><div class="chips">${Object.entries(CUISINE).map(([k,v])=>chip('cui',k,v,W.cuisines.includes(k))).join('')}</div></div>
  <div><h3>Nach Angeboten kochen</h3><div class="chips">${['Egal','Gern','So viel wie möglich'].map((v,k)=>chip('deal',k,v,W.deal===k)).join('')}</div></div>
  <div><h3>Wichtig ist mir</h3><div class="chips">${Object.entries(GOAL).map(([k,v])=>chip('goal',k,v,W.goals.includes(k))).join('')}</div></div>
  <div><h3>Kochzeit höchstens</h3><div class="chips">${[[20,'20 Min.'],[30,'30 Min.'],[45,'45 Min.'],[0,'Egal']].map(([k,v])=>chip('time',k,v,W.maxTime===k)).join('')}</div></div>
  <div><h3>In meiner Küche gibt es</h3><div class="chips">${chip('oven','1','Backofen',W.oven)}${chip('blend','1','Pürierstab',W.blender)}</div></div>`,
 ()=>`<h1>Was ist noch da?</h1><p>Diese Zutaten kosten dich nichts und werden bevorzugt verkocht. Öl, Gewürze und Mehl setzen wir voraus.</p><div><input id="qh" type="search" placeholder="Zutat suchen" aria-label="Vorhandene Zutat suchen" value="${esc(qh)}"><div class="chips pick" id="lh" style="max-height:340px">${pickList('have',W.have,qh)}</div></div>`];
 return `<div class="wz"><div class="steps"${K?' style="grid-template-columns:repeat(4,auto)"':''}>${['Profil','Budget','Ernährung','Geschmack','Vorräte'].map((l,i)=>K&&!i?'':`<button data-a="jump" data-v="${i}" class="${i<=step?'on':''}" ${i===step?'aria-current="step"':''}>${l}</button>`).join('')}</div>${pages[step]()}
 <div><p id="fit" style="margin-bottom:10px;font-weight:600">${!slots?'Wähle mindestens einen Tag.':fit?`${fit} von ${REC.length} Rezepten passen zu ${K?'euch':'dir'}.`+(fit<slots?' Manche Gerichte kommen deshalb mehrmals vor.':''):K||eigen()?REC.some(r=>matches(r,{...g0,maxTime:0,oven:true,blender:true}))?'Kein Rezept passt. Erlaubt unter „Geschmack“ mehr Kochzeit oder weitere Küchengeräte.':K?'Zu euren Angaben zusammen passt kein Rezept. Ändern lässt sich das nur in euren Profilen, zum Beispiel mit weniger Zutaten unter „Mag ich nicht“.':'Zu deinem Profil und dieser Auswahl passt kein Rezept. Streiche zum Beispiel Zutaten unter „Mag ich nicht“.':'Kein Rezept passt zu dieser Auswahl. Lockere einen Filter.'}</p>
 <div class="row">${step>(K?1:0)||P?btn('sec','back',step>(K?1:0)?'Zurück':'Abbrechen'):''}${step<4?btn('go','next','Weiter',slots?'':'disabled'):''}${step===4||step>1&&fit?btn(step===4?'go':'sec','make','Plan erstellen',slots&&fit?'':'disabled'):''}</div></div></div>`}
function macroTxt(g){const k=kcalAus(g),[p,c,f]=anteile(g).map(Math.round);if(g.kcal&&g.kcal<1200)return '<b>Unter 1.200 kcal am Tag plant die App nicht.</b> So niedrige Ziele gehören in ärztliche Begleitung.';if(!g.kcal)return '<b>Trage ein Kalorienziel ein.</b>';if(!k)return 'Ohne Makros zählen nur die Kalorien.';return `Das sind ${p} % Eiweiß, ${c} % Kohlenhydrate und ${f} % Fett.${Math.abs(k-g.kcal)>g.kcal*.08?` Die Makros ergeben ${k.toLocaleString('de-DE')} kcal, das passt nicht zum Kalorienziel. Ändere einen Wert, dann rechnet die App neu.`:''}${p>=30?' Bei Nierenproblemen kläre viel Eiweiß vorher ärztlich ab.':''}`}
function tgTxt(){const t=target(W);return t?`Je geplanter Mahlzeit: ${Math.round(t.kcal)} kcal${t.p?`, ${Math.round(t.p)} g Eiweiß`:''}${t.c?`, ${Math.round(t.c)} g Kohlenhydrate`:''}${t.f?`, ${Math.round(t.f)} g Fett`:''}. Der Rest bleibt für Frühstück und Snacks. Weitere Personen bekommen normale Portionen.`:''}
const badProf=()=>W.prof.on&&!(W.prof.kcal>=1200);
function perTxt(){const n=W.days.length*(W.lunch?2:1)*esser({portions:W.portions,kinder:wKinder()});return n?`Das sind ${eur(W.budget/n)} pro Portion.`:'Wähle mindestens einen Tag.'}

const mine=(id,s)=>{const f=portion(id,ich(s)),n=RBY[id].nut,o={x:f};for(const m in n)o[m]=Math.round(n[m]*f);return o};
function goalBox(){const t=target(ich(P.s)),l=pids(P).map(i=>mine(i,P.s));if(!t||!l.length)return '';return `<div class="box"><h3>Deine Portion im Schnitt</h3><div class="gl">${[['kcal','Kalorien','kcal'],['p','Eiweiß','g'],['c','Kohlenhydrate','g'],['f','Fett','g']].filter(x=>t[x[0]]).map(([k,n,u])=>{const a=l.reduce((s,x)=>s+x[k],0)/l.length;const z=t[k],mx=Math.max(a,z),d=Math.round(a)-Math.round(z);return `<div><b>${n}</b><span class="num">${Math.round(a).toLocaleString('de-DE')} <small>von ${Math.round(z).toLocaleString('de-DE')} ${u}</small></span><div class="meter"><i style="width:${Math.min(a,z)/mx*100}%"></i>${a>z?`<i class="ov" style="width:${(a-z)/mx*100}%"></i>`:''}</div><small class="dim">${Math.abs(d)<=z*.05?'passt':d>0?`${d} ${u} mehr`:`${-d} ${u} weniger`}</small></div>`}).join('')}</div></div>`}
/* Frühere Pläne: gleiche Gerichte nur einmal, der jüngste zählt */
function archive(){const k=new Set(P?[P.id]:[]);return Object.values(H).filter(x=>x&&!k.has(x.id)&&pids(x).length).sort((a,z)=>z.at-a.at).filter(x=>{const s=pids(x).sort().join()+esser(x.s);return k.has(s)?false:k.add(s)})}
let aw=null,as='neu',an0=10;
const wdIdx=d=>{const [y,m,t]=d.split('-');return (new Date(+y,m-1,+t).getDay()+6)%7};
/* Alten Plan auf diese (0) oder nächste Woche (1) legen: Gerichte, Portionen und Ziele von damals, Märkte, Apps, Allergien und Ernährungsform von heute. Unpassende Gerichte werden ersetzt. */
function recheck(h,w,grob){const src=h.slots.filter(x=>x.id),days=dates(w?'next':'this');let slots;if(w)slots=src.map(x=>({d:days[wdIdx(x.d)],id:x.id,...(x.lunch?{lunch:true}:{}),...(x.rest?{rest:true}:{})}));
 else{const per=h.s.lunch?2:1,f=days.flatMap(d=>per===2?[{d,lunch:true},{d}]:[{d}]);if(f.length<src.length)return null;slots=src.map((x,i)=>({...f[i],id:x.id,...(x.rest&&!!x.lunch===!!f[i].lunch?{rest:true}:{})}))}
 slots.sort((a,b)=>a.d.localeCompare(b.d)||!!b.lunch-!!a.lunch);ordne(slots);
 const s={...structuredClone(h.s),markets:[...S.markets],apps:[...S.apps],allergies:[...S.allergies],dislikes:[...S.dislikes],diet:S.diet,noPork:S.noPork},X=own(slots.map(x=>x.d),S.apps);
 const g=mit(s),bad=slots.filter(x=>!safe(RBY[x.id],g)).length;
 if(bad&&!grob){let z=7;const ids=makePlan(slots.map(x=>({...x,lock:safe(RBY[x.id],g)})),g,{own:X,...geschmack(),rnd:()=>((z=(z*1103515245+12345)>>>0)>>>8)/16777216});if(!ids)return null;slots.forEach((x,i)=>x.id=ids[i])}
 const n=needs(slots.map(x=>x.id),s),deals=[];let c=0;
 for(const id in n)if(ING[id].a!==6){const q=buy(id,n[id],s,X);c+=q.total;if(q.src==='off')deals.push({id,q})}
 return {slots,s,c:Math.round(c*100)/100,deals,bad}}
const range=h=>{const d=h.slots.map(x=>x.d).sort(),f={day:'numeric',month:'short'};return d[0]===d.at(-1)?day(d[0],f):`${day(d[0],f)} bis ${day(d.at(-1),f)}`};
const weekChips=()=>`<div class="chips">${chip('aw','0','Diese Woche',!aw)}${chip('aw','1','Nächste Woche',aw)}</div>`;
const nowTxt=r=>r?`<b class="num" style="font-size:24px">${eur(r.c)}</b><small class="dim">${r.deals.length===1?'1 Zutat':r.deals.length+' Zutaten'} im Angebot</small>`:'<small class="dim">Nicht übernehmbar</small>';
function archView(){if(aw==null)aw=(new Date().getDay()+6)%7>=4?1:0;/* Im Haushalt können es bis zu 500 Pläne sein: sortiert wird nach dem Preis ohne Ersatzgerichte, genau gerechnet nur, was zu sehen ist */
 const alle=archive(),n=mitKonto?an0:40;let l=alle.map(h=>({h,r:!mitKonto||as==='preis'?recheck(h,aw,mitKonto):null}));if(as==='preis')l.sort((a,b)=>(a.r?a.r.c/pids(a.h).length/esser(a.h.s):1e9)-(b.r?b.r.c/pids(b.h).length/esser(b.h.s):1e9));l=l.slice(0,n);if(mitKonto)l=l.map(({h})=>({h,r:recheck(h,aw)}));
 return `<div class="top"><h1>Frühere Pläne</h1><p>Alle Preise sind neu gegen die Angebote der gewählten Woche gerechnet, mit deinen jetzigen Märkten und Apps.</p>${weekChips()}<div class="chips">${chip('as','neu','Neueste zuerst',as==='neu')}${chip('as','preis','Günstigste pro Portion',as==='preis')}</div></div>
 ${l.length?`<div class="grid">${l.map(({h,r})=>`<button class="old" data-a="old" data-v="${esc(h.id)}"><span class="row sp"><b>${range(h)}</b><small class="dim">${pids(h).length} ${pids(h).length===1?'Gericht':'Gerichte'}, ${wer(h.s)}</small></span><span class="mini">${pids(h).slice(0,7).map(plate).join('')}</span><span class="dim">${pids(h).map(i=>RBY[i].n).join(', ')}</span><span class="was">${nowTxt(r)}${h.c?`<small class="dim">damals ${eur(h.c)}</small>`:''}</span></button>`).join('')}</div>${mitKonto&&alle.length>n?`<div class="row" style="margin-top:14px">${btn('sec','amehr','Weitere anzeigen')}</div>`:''}`:'<p>Noch keine früheren Pläne. Sobald du einen neuen Plan erstellst, landet der alte hier.</p>'}<div class="row" style="margin-top:18px">${btn('sec','nav','Zum aktuellen Plan','data-v="plan"')}</div>`}
function oldSheet(id){const h=H[id];if(!h)return;const r=recheck(h,aw),d=r&&h.c?r.c-h.c:0;
 show(`<div class="rb"><div><h2>Plan vom ${range(h)}</h2><p class="dim" style="margin-top:4px">Übernommen wird er für ${wer(h.s)}${h.s.lunch?', mittags und abends':''}.</p></div>${weekChips()}
 ${r?`<section class="win"><p>${aw?'Nächste':'Diese'} Woche kostet er</p><p class="num wp">${eur(r.c)}</p><p>${h.c?Math.abs(d)<.5?'Etwa so viel wie damals.':`${eur(Math.abs(d))} ${d<0?'weniger':'mehr'} als damals (${eur(h.c)}).`:'Von damals ist kein Preis gespeichert.'}${r.c>r.s.budget+.004?` Das Budget von ${eur(r.s.budget)} reicht nicht ganz.`:''}</p></section>${r.bad?`<p><b>${r.bad===1?'Ein Gericht wurde':r.bad+' Gerichte wurden'} ersetzt,</b> weil ${r.bad===1?'es':'sie'} nicht mehr zu deinen Allergien oder deiner Ernährung ${r.bad===1?'passt':'passen'}.</p>`:''}`:`<p><b>Dieser Plan lässt sich nicht übernehmen.</b> Entweder sind zu wenige Tage übrig oder kein Gericht passt zu deinen Angaben.</p>`}
 <div class="row">${r?btn('go','again','Plan übernehmen',`data-v="${esc(id)}"`):''}${btn('sec','olddel','Löschen',`data-v="${esc(id)}"`)}</div>
 <div><h3>Gerichte</h3>${(r?r.slots:h.slots.filter(x=>x.id)).map(x=>`<button class="alt" data-a="rec" data-v="${x.id}" data-p="${esser(h.s)}"><span>${plate(x.id)}</span><span><b>${RBY[x.id].n}</b><br><span class="dim">${day(x.d,{weekday:'long'})}${h.s.lunch?x.lunch?', mittags':', abends':''}</span></span><span class="dim">${RBY[x.id].t} Min.</span></button>`).join('')}</div>
 ${r?`<div><h3>Gerade im Angebot</h3>${r.deals.length?r.deals.sort((a,b)=>b.q.total-a.q.total).map(({id,q})=>`<div class="of"><span><b>${ING[id].n.replace(/ \(.*/,'')}</b><br><small class="dim">${MARKETS[q.m][0]}: ${esc(q.o.n)}${q.o.app?`, nur mit ${APPS[q.m]}`:''}</small></span><b class="pr">${eur(q.total)}</b></div>`).join(''):'<p class="dim">Für diese Woche ist keine Zutat im Prospekt.</p>'}</div>`:''}${close}</div>`)}
const lefts=()=>basket(pids(P),P.s,P.have,own());
const cut=id=>ING[id].n.replace(/ \(.*/,'');
function saveBox(){if(!pids(P).length)return '';const k=lefts();return `<div class="box two"><div><h3>${k.deals===1?'1 Zutat':k.deals+' Zutaten'} im Angebot</h3><p class="dim">${k.save>=.5?`Spart etwa ${eur(k.save)} gegenüber dem üblichen Preis.`:'Die Prospekte helfen bei diesem Plan kaum.'}</p>${(P.s.deal??1)<2?btn('lnk','dealmix','Mehr Angebote nutzen'):''}</div>
 <div><h3>Das bleibt übrig</h3><p class="dim">${k.left.length?k.left.slice(0,6).map(x=>`${cut(x.id)} ${amt(x.id,x.rest)}`).join(', ')+'.':'Fast alles Frische wird aufgebraucht.'}</p>${k.left.length?btn('lnk','rest','Reste mit einplanen'):''}</div></div>`}
/* Gerichte, die Reste dieses Plans aufbrauchen: Tausch gegen das Gericht, das dabei am meisten spart */
function restSheet(){tausch=stand();const g=mit(P.s),o=own(),k0=lefts(),left=new Set(k0.left.map(x=>x.id)),L=[];
 const nie=bew(-1);P.slots.forEach((x,i)=>{if(!x.id||x.lock||x.rest)return;const t=topf(i),ids=pids({slots:P.slots.filter((_,j)=>!t.includes(j))});for(const r of REC){if(!matches(r,g)||t.length>1&&!r.auf||nie.includes(r.i)||P.slots.some(y=>y.id===r.i))continue;const u=Object.keys(r.z).filter(z=>left.has(z)&&!(z in RBY[x.id].z&&!ids.some(q=>z in RBY[q].z)));if(!u.length)continue;const k=basket([...ids,...t.map(()=>r.i)],P.s,P.have,o);if(k.w<k0.w-.4&&k.c<=Math.max(P.s.budget,k0.c)+.004)L.push({i,r,u,dw:k0.w-k.w,dc:k.c-k0.c,v:(k0.w-k.w)*1.5-(k.c-k0.c)-6*(miss(r.i,P.s)-miss(x.id,P.s))})}});
 L.sort((a,b)=>b.v-a.v);const seen=new Set(),top=L.filter(x=>!seen.has(x.r.i)&&seen.add(x.r.i)).slice(0,8);
 show(`<div class="rb"><h2>Reste mit einplanen</h2><p>Diese Gerichte brauchen auf, was sonst übrig bleibt.</p><div>${top.map(x=>`<button class="alt" data-a="swapto" data-v="${x.i}" data-p="${x.r.i}"><span>${plate(x.r.i)}</span><span><b>${x.r.n}</b><br><span class="dim">statt ${RBY[P.slots[x.i].id].n}, nutzt ${x.u.map(cut).join(', ')}</span></span><b class="pr">${x.dc>=.005?'+':''}${eur(Math.abs(x.dc)<.005?0:x.dc)}</b></button>`).join('')||'<p class="dim">Kein Tausch würde hier spürbar etwas bringen. Dein Plan ist schon gut abgestimmt.</p>'}</div>${close}</div>`)}
function planView(){if(!P)return `<h1>Noch kein Plan</h1><p style="margin:12px 0 18px">Gib dein Budget und deinen Geschmack an, der Rest entsteht automatisch.</p>${btn('go','new','Plan erstellen')}`;
 const c=total(),b=P.s.budget,over=c>b+.004,ds=P.slots.map(x=>x.d).sort(),n=P.slots.filter(x=>x.id&&!x.rest).length,nr=P.slots.filter(x=>x.rest).length,rest=ds.at(-1)<iso(new Date()),hist=archive();
 return `<div class="top"><h1>${ds.length?`${day(ds[0],{weekday:'long'})}${ds[0]!==ds.at(-1)?' bis '+day(ds.at(-1),{weekday:'long'}):''}`:'Dein Plan'}</h1>
 ${rest?'<p><b>Dieser Plan ist vorbei.</b> Zeit für einen neuen.</p>':''}
 <div class="row sp" style="align-items:end"><p><span class="num big">${eur(c)}</span> von ${eur(b)}</p><b>${over?eur(c-b)+' drüber':eur(b-c)+' übrig'}</b></div><div class="meter"><i style="width:${Math.min(100,c/b*100||0)}%"></i></div>
 ${over?`<p><b>Dieser Plan liegt über deinem Budget.</b> Mische neu, tausche oder streiche ein Gericht. Bleibt es dabei, ist das Budget für deine Vorgaben zu knapp.</p>`:''}
 <p class="dim">${n} ${n===1?'Gericht':'Gerichte'} für ${wer(P.s)}${nr?`, dazu ${nr===1?'einmal':nr+'-mal'} Reste vom Vortag`:''}. Angebote zählen mit dem Prospektpreis, alles andere mit einem Richtpreis.</p>
 ${hausBox()}${esserBox()}${bewBox()}${goalBox()}${saveBox()}
 <div class="row">${btn('go','list','Zur Einkaufsliste')}${btn('sec','mix','Neu mischen')}${btn('sec','new','Von vorn planen')}</div></div>
 <div class="grid">${P.slots.map((x,i)=>{const lab=day(x.d,{weekday:'long',day:'numeric',month:'numeric'})+(P.s.lunch?x.lunch?', mittags':', abends':'');if(!x.id)return `<article class="meal"><div class="open"><span class="day">${lab}</span><h3>Kein Kochen geplant</h3></div><div class="act">${btn('','swap','Gericht wählen',`data-v="${i}"`)}</div></article>`;const r=RBY[x.id],my=mine(x.id,P.s),zwei=!x.rest&&topf(i).length>1;
  if(x.rest)return `<article class="meal">${btn('open','rec',`<span class="day">${lab}</span><h3>Reste: ${r.n}</h3>${passt(x)?'':`<b class="wn">Passt nicht zu ${K?'euren':'deinen'} Angaben</b>`}<span class="dim">Schon gekocht, ${my.kcal} kcal, ${my.p} g Eiweiß</span>`,`data-v="${r.i}"`)}<div class="pic">${plate(r.i)}</div><div class="act">${btn('','swap','Frisch kochen',`data-v="${i}"`)}${btn('','drop','Streichen',`data-v="${i}"`)}</div></article>`;
  return `<article class="meal">${btn('open','rec',`<span class="day">${lab}</span><h3>${r.n}</h3>${passt(x)?'':`<b class="wn">Passt nicht zu ${K?'euren':'deinen'} Angaben</b>`}<span class="dim">${r.t} Min., ${my.kcal} kcal, ${my.p} g Eiweiß${my.x!==1?`<br>Deine Portion: ${nf(my.x)}-fach`:''}${zwei?'<br><b>Gleich für 2 Tage kochen</b>':''}</span>`,`data-v="${r.i}"${zwei?` data-p="${r2(esser(P.s)*2)}"`:''}`)}<div class="pic">${plate(r.i)}</div><div class="act">${btn('','swap','Tauschen',`data-v="${i}"`)}${btn('','lock',x.lock?'Bleibt':'Behalten',`data-v="${i}" aria-pressed="${!!x.lock}"`)}${btn('','drop','Streichen',`data-v="${i}"`)}</div></article>`}).join('')}</div>
 ${hist.length?`<section class="box row sp" style="margin-top:28px"><div style="flex:1 1 240px"><h2>Frühere Pläne</h2><p class="dim">${hist.length===1?'Ein Plan':hist.length+' Pläne'} zum Ansehen und Wiederholen, mit aktuellen Angeboten.</p></div>${btn('go','arch','Ansehen')}</section>`:''}`}

function rows(){const n=needs(pids(P),P.s),o=own();return Object.keys(n).map(id=>{const g=ING[id],h=P.have.includes(id),qt=buy(id,n[id],P.s,o);return {id,g,need:n[id],h,qt,k:qt.k,pr:g.a===6||h?0:qt.total,on:I['chk-'+id]?.v===P.id}})}
/* Artikel ohne Angebot auf die Märkte verteilen, die wegen Angeboten ohnehin dran sind: kleine Stopps zuerst auffüllen, teurere Märkte seltener */
function spread(l){const n={},o=own();for(const x of l)if(x.qt.m)n[x.at=x.qt.m]=(n[x.qt.m]||0)+1;const u=Object.keys(n);if(!u.length)u.push(P.s.markets[0]);
 const cost=(x,m)=>{const d=o.data[x.id]?.[m==='aldisued'?'aldi':m]?.[0],e=x.g.price*MARKETS[m][1];return x.k*(d&&d<e*1.3?d:e)};
 for(const x of [...l].filter(x=>!x.qt.m).sort((a,b)=>a.g.a-b.g.a||a.id.localeCompare(b.id))){const c=u.map(m=>cost(x,m)),lo=Math.min(...c);x.at=u.map((m,i)=>[(n[m]||0)+(c[i]-lo)*8,m]).sort((a,b)=>a[0]-b[0])[0][1];n[x.at]=(n[x.at]||0)+1}return l}
const groupsOf=l=>{spread(l);const g=(byShop?Object.keys(MARKETS).map(m=>[MARKETS[m][0],l.filter(x=>x.at===m)]).sort((a,b)=>b[1].length-a[1].length):AISLES.map((a,i)=>[a,l.filter(x=>x.g.a===i)])).filter(x=>x[1].length);for(const x of g)x[1].sort((x,y)=>x.on-y.on||(byShop?!x.qt.m-!y.qt.m:0)||x.g.a-y.g.a||x.g.n.localeCompare(y.g.n,'de'));return g};
const packTxt=x=>{const g=x.g;if(x.qt.src==='off')return `${x.k} × ${x.qt.o.q.replace(/^(je|z\. ?B\.) /,'')||'Stück'}`;return g.u==='g'||g.u==='ml'?`${x.k} × ${amt(g.id,g.pack)}`:g.pack===1?`${x.k} ${g.u}`:`${x.k} × ${g.pack}er-Packung`};
const wd=d=>day(d,{weekday:'short',day:'numeric',month:'numeric'});
const span=o=>o.v===o.b?`nur ${wd(o.v)}`:`${wd(o.v)} bis ${wd(o.b)}`;
/* Welche Märkte haben Angebote für diese Liste? */
function dealBox(R){const o=own(),l=Object.keys(MARKETS).map(m=>{const s={...P.s,markets:[m]};const h=R.filter(x=>x.g.a!==6&&!x.h).map(x=>[x,buy(x.id,x.need,s,o)]).filter(x=>x[1].src==='off');return {m,h}}).filter(x=>x.h.length).sort((a,b)=>b.h.length-a.h.length);
 return `<section class="box" style="margin-bottom:16px"><h2>Wer hat Angebote für deine Liste?</h2>${l.length?`<p style="margin:6px 0 10px">Tippe auf einen Markt, um ihn mit einzuplanen oder wegzulassen.</p>${l.map(x=>`<button class="cmp" data-a="lmkt" data-v="${x.m}" aria-pressed="${P.s.markets.includes(x.m)}"><b class="tick">${P.s.markets.includes(x.m)?'✓':''}</b><span><b>${MARKETS[x.m][0]}: ${x.h.length} ${x.h.length===1?'Angebot':'Angebote'}</b><br><small class="dim">${x.h.map(([y,q])=>`${y.g.n.replace(/ \(.*/,'')} ${eur(q.p)}`).join(', ')}</small></span></button>`).join('')}`:'<p style="margin-top:6px">Für diese Tage liegen noch keine passenden Angebote vor. Die Prospekte der nächsten Woche erscheinen meist ab Freitag.</p>'}</section>`}
/* Angebotssuche */
function wk(){const t=new Date(),d=(t.getDay()+6)%7;if(ow==null)ow=d>=4?1:0;const a=x=>iso(new Date(t.getFullYear(),t.getMonth(),t.getDate()-d+x));return ow?[a(7),a(13)]:[iso(t),a(6)]}
const SYN=[['joghurt','yoghurt','froop'],['möhre','karotte'],['hackfleisch','hack'],['brokkoli','broccoli'],['frühlingszwiebel','lauchzwiebel'],['lachs','lachsfilet'],['nudeln','pasta','spaghetti'],['kaffee','caffè','caffe','crema']];
function find(){const [a,b]=wk(),q=oq.trim().toLowerCase();if(q.length<2)return [];const st=q.replace(/(?<=.{4})(en|n|s)$/,''),w=[...new Set([st,...SYN.filter(x=>x.some(y=>y.startsWith(st)||st.startsWith(y))).flat()])];
 return OFFER.o.filter(o=>MARKETS[o.m]&&offOk(o)&&o.v<=b&&o.b>=a&&(!omine||S.markets.includes(o.m))&&w.some(x=>o.n.toLowerCase().includes(x))&&(q.includes('gummi')||!/gummi/i.test(o.n))).map(o=>{const p=offP(o);return {...o,pp:p,gg:o.g*p/o.p}})}
const per=o=>`${eur(o.gg)} je ${o.e==='l'?'Liter':o.e}`;
function offRes(){const l=find(),us={};for(const o of l)us[o.e]=(us[o.e]||0)+1;const u=Object.keys(us).sort((a,b)=>us[b]-us[a])[0];l.sort((a,b)=>(a.e!==u)-(b.e!==u)||a.gg-b.gg);
 if(!OFFER.o.length)return '<p>Die Angebote konnten nicht geladen werden.</p>';if(oq.trim().length<2)return '<p>Gib ein Produkt ein.</p>';
 const have=Object.keys(OFFER.maerkte).filter(m=>MARKETS[m]&&(ow?OFFER.maerkte[m].next:true)&&(!omine||S.markets.includes(m)));
 if(!l.length)return `<div class="box"><h2>Kein Angebot für „${esc(oq.trim())}“</h2><p style="margin-top:6px">Durchsucht: ${have.map(m=>MARKETS[m][0]).join(', ')||'keine Prospekte'}.</p></div>`;
 const w=l[0],best=[];for(const o of l)if(o.e===w.e&&!best.some(x=>x.m===o.m))best.push(o);const mx=Math.max(...best.map(o=>o.gg)),no=have.filter(m=>!best.some(o=>o.m===m));
 return `<section class="win"><p>Am günstigsten ${ow?'nächste':'diese'} Woche</p><h2>${MARKETS[w.m][0]}</h2><p class="num wp">${eur(w.pp)}</p><p><b>${esc(w.n)}</b>, ${esc(w.q)}<br>${per(w)}, gültig ${span(w)}${isApp(w)?`<br><b>Nur mit ${APPS[w.m]}</b>`:''}</p></section>
 <section class="box"><h3>Bestes Angebot je Markt</h3>${best.map(o=>`<div class="bm"><span class="row sp"><b>${MARKETS[o.m][0]}</b><b class="pr">${per(o)}</b></span><span class="meter"><i style="width:${o.gg/mx*100}%"></i></span><small class="dim">${esc(o.n)}, ${esc(o.q)} für ${eur(o.pp)}${isApp(o)?`, <b>nur mit ${APPS[o.m]}</b>`:''}</small></div>`).join('')}${no.length?`<p class="dim" style="margin-top:8px">Kein Treffer: ${no.map(m=>MARKETS[m][0]).join(', ')}.</p>`:''}</section>
 <section class="box"><h3>Alle ${l.length} Treffer</h3>${l.slice(0,60).map(o=>`<div class="of"><span><b>${esc(o.n)}</b><br><small class="dim">${MARKETS[o.m][0]}, ${esc(o.q)}, ${span(o)}${isApp(o)?`<br><b>nur mit ${APPS[o.m]}</b>`:o.a?`<br>mit ${APPS[o.m]} ${eur(o.a)}`:''}</small></span><span class="pr">${eur(o.pp)}<br><small class="dim">${per(o)}</small></span></div>`).join('')}</section>`}
function offView(){wk();const s=OFFER.stand?new Date(OFFER.stand):null;return `<div class="top"><h1>Wo ist es im Angebot?</h1><input id="oq" type="search" placeholder="z. B. Joghurt" aria-label="Produkt suchen" value="${esc(oq)}"><div class="chips">${['Joghurt','Butter','Käse','Hackfleisch','Hähnchen','Kartoffeln','Tomaten','Kaffee'].map(x=>chip('oqs',x,x,oq===x)).join('')}</div>
 <div class="chips">${chip('ow','0','Diese Woche',!ow)}${chip('ow','1','Nächste Woche',ow)}</div><div class="chips">${chip('omine','1','Nur meine Märkte',omine)}</div><p><b>Meine Apps und Karten</b></p><div class="chips">${Object.entries(APPS).map(([k,v])=>chip('oapp',k,v,S.apps.includes(k))).join('')}</div></div><div id="or" class="ors">${offRes()}</div>
 <section class="box" style="margin-top:16px"><h3>Welche Prospekte sind dabei?</h3><p class="dim" style="margin:4px 0 8px">${s?`Stand ${s.toLocaleString('de-DE',{weekday:'short',day:'numeric',month:'numeric',hour:'2-digit',minute:'2-digit'})} Uhr. `:''}Verglichen wird der Preis je Kilo, Liter oder Stück.</p>${Object.keys(INFO).sort((a,b)=>!!OFFER.maerkte[b]-!!OFFER.maerkte[a]).map(m=>{const x=OFFER.maerkte[m];return `<div class="of"><span><b>${MARKETS[m][0]}</b><br><small class="dim">${x?`${x.n} Angebote${x.ok?'':', letzter Abruf fehlgeschlagen'}. `:'Nicht dabei. '}${INFO[m][0]}</small></span><a href="${INFO[m][1]}">Prospekt</a></div>`}).join('')}<p class="dim" style="margin-top:8px">Richtpreise für Zutaten ohne Angebot stammen teils aus <a href="https://prices.openfoodfacts.org">Open Prices</a> von Open Food Facts (ODbL). Alle Angaben ohne Gewähr, es gilt der Preis im Markt.</p></section>`}
function listView(){if(!P)return planView();const R=rows(),lst=R.filter(x=>x.g.a!==6&&!x.h),c=total(),done=lst.filter(x=>x.on),oi=vals('own');
 const note=x=>{const q=x.qt;if(q.src==='off'){const full=q.o.v<=iso(new Date())||P.slots.every(y=>y.d>=q.o.v);return `<b class="day">Angebot${byShop?'':' '+MARKETS[q.m][0]}:</b> ${esc(q.o.n)}${q.o.app?`, <b>nur mit ${APPS[q.m]}</b>`:''}${full?'':`, <b>${q.o.v===q.o.b?'nur':'erst ab'} ${wd(q.o.v)}</b>`}`}return q.src==='own'?`${byShop?'':MARKETS[q.m][0]+', '}dein Preis`:q.src==='any'?'dein Preis':'Preis geschätzt'};
 const line=x=>{const t=note(x);return `<div class="it ${x.on?'on':''}">${btn('ck','chk',`<b>${x.on?'✓':''}</b>`,`data-v="${x.id}" role="checkbox" aria-checked="${x.on}" aria-label="${x.g.n}"`)}${btn('nm','ing',`${x.g.n.replace(/ \(.*/,'')}<small>${packTxt(x)}</small>${t?`<small>${t}</small>`:''}`,`data-v="${x.id}"`)}<span class="pr">${eur(x.pr)}</span></div>`};
 const sum=l=>l.reduce((t,x)=>t+x.pr,0),cnt=l=>{const k=l.filter(x=>x.qt.src==='off').length;return `${l.length} Artikel, ${k} im Angebot`};
 const groups=groupsOf(lst);
 return `<div class="top"><h1>Einkaufsliste</h1><div class="row sp" style="align-items:end"><p><span class="num big">${eur(c)}</span> von ${eur(P.s.budget)}</p><b>${done.length} von ${lst.length} im Wagen</b></div><div class="meter"><i style="width:${lst.length?done.length/lst.length*100:0}%"></i></div><div class="chips">${chip('grp','1','Nach Markt',byShop)}${chip('grp','0','Nach Regal',!byShop)}</div></div>
 ${byShop?`<div class="stops">${groups.map(([n,l],i)=>`<button data-a="hop" data-v="${i}"><b>${n}</b><span class="num">${eur(sum(l))}</span><small>${l.every(x=>x.on)?'erledigt':cnt(l)}</small></button>`).join('')}</div>`:''}
 ${hausBox()?`<div class="top">${hausBox()}</div>`:''}<div class="lists">${groups.map(([n,l],i)=>`<section class="box ais" id="g${i}"><div class="gh"><h2>${n}</h2><b class="pr">${eur(sum(l))}</b></div><div class="its">${l.map(line).join('')}</div></section>`).join('')}
 <section class="box ais"><div class="gh"><h2>Eigene Artikel</h2></div>${oi.length?`<div class="its">${oi.map(x=>`<div class="it ${x.v.on?'on':''}">${btn('ck','ownchk',`<b>${x.v.on?'✓':''}</b>`,`data-v="${esc(x.id)}" role="checkbox" aria-checked="${!!x.v.on}" aria-label="${esc(x.v.n)}"`)}<span class="nm">${esc(x.v.n)}</span>${btn('lnk','owndel','Löschen',`data-v="${esc(x.id)}"`)}</div>`).join('')}</div>`:''}<form id="ownf" class="row" style="flex-wrap:nowrap;margin-top:10px;max-width:480px"><input id="ownn" placeholder="z. B. Kaffee" aria-label="Eigener Artikel" maxlength="60" autocomplete="off"><button class="sec" style="min-height:48px">Dazu</button></form></section>
 ${R.some(x=>x.h)?`<section class="box ais"><div class="gh"><h2>Haben wir schon</h2></div>${R.filter(x=>x.h).map(x=>`<div class="row sp"><span>${x.g.n}, ${amt(x.id,x.need)}</span>${btn('lnk','unhave','Doch kaufen',`data-v="${x.id}"`)}</div>`).join('')}</section>`:''}
 <section class="box ais"><div class="gh"><h2>Im Vorrat prüfen</h2></div><p class="dim">Nicht im Betrag enthalten.</p><p style="margin-top:6px">${R.filter(x=>x.g.a===6).map(x=>x.g.n).sort((a,b)=>a.localeCompare(b,'de')).join(', ')}</p></section></div>
 <div style="margin-top:16px">${dealBox(R)}</div><div class="row">${btn('go','copy','Liste kopieren')}${done.length?btn('sec','unchk','Haken entfernen'):''}</div>`}

const recs=()=>{const g=mit(S),t=q.trim().toLowerCase(),f=favs();return REC.filter(r=>(!t||r.n.toLowerCase().includes(t)||Object.keys(r.z).some(x=>ING[x].n.toLowerCase().includes(t)))&&(rf==='alle'||rf==='fav'&&f.includes(r.i)||rf==='fit'&&matches(r,g)&&!bew(-1).includes(r.i)||rf==='gern'&&bew(1).includes(r.i)||rf==='nie'&&bew(-1).includes(r.i)||rf===r.k))};
const recGrid=()=>recs().map(r=>`<article class="meal">${btn('open','rec',`<h3>${r.n}</h3><span class="dim">${r.t} Min., ${r.nut.kcal} kcal</span><span class="dim">${CUISINE[r.k]}${r.vegan?', vegan':r.veg?', vegetarisch':''}${favs().includes(r.i)?', Favorit':''}</span>`,`data-v="${r.i}"`)}<div class="pic">${plate(r.i)}</div></article>`).join('')||'<p>Kein Rezept gefunden.</p>';
const recView=()=>`<div class="top"><h1>Rezepte</h1><input id="q" type="search" placeholder="Gericht oder Zutat suchen" aria-label="Rezepte durchsuchen" value="${esc(q)}"><div class="chips">${chip('rf','alle','Alle',rf==='alle')}${chip('rf','fit',K?'Passt zu uns':'Passt zu mir',rf==='fit')}${chip('rf','fav','Favoriten',rf==='fav')}${bew(1).length||rf==='gern'?chip('rf','gern','Gern wieder',rf==='gern'):''}${bew(-1).length||rf==='nie'?chip('rf','nie','Nie wieder',rf==='nie'):''}${Object.entries(CUISINE).map(([k,v])=>chip('rf',k,v,rf===k)).join('')}</div></div><div class="grid" id="rg">${recGrid()}</div>`;

const NAV={wiz:'Start',plan:'Plan',liste:'Einkauf',angebote:'Angebote',rezepte:'Rezepte'};
function render(){const ow0=$('#ownn')?.value;zeichne();if(ow0&&$('#ownn'))$('#ownn').value=ow0}
function zeichne(){if(K&&!ready){nav.hidden=true;app.innerHTML=`<h1>Einen Moment</h1><p style="margin:12px 0 18px">${K.stoerung()?'Die Daten eures Haushalts lassen sich gerade nicht laden.':'Die Daten eures Haushalts werden geholt.'}</p>${K.stoerung()?btn('go','k-laden','Noch einmal versuchen'):''}`;return}
 const wz=view==='wiz';nav.hidden=wz&&!P;nav.innerHTML=Object.entries(NAV).map(([k,v])=>`<button data-a="nav" data-v="${k}" ${view===k?'aria-current="page"':''}>${v}</button>`).join('');
 app.innerHTML=({wiz:wizard,plan:planView,liste:listView,angebote:offView,rezepte:recView,archiv:archView})[view]()}
const go=v=>{view=v;render();scrollTo(0,0)};

/* Dialoge */
function show(h){if(dlg.contains($('#toast')))document.body.append($('#toast'));dlg.innerHTML=h;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
const close='<button class="sec" data-a="close">Schließen</button>';
/* Hinweise, wenn kleinere Kinder mitessen */
function kinderTipp(r,s){const n=k=>s.kinder?.[k]||0,klein=n('klein')+n('vorschule'),l=[];if(!kinderZahl(s))return '';
 if(['chili','currypaste'].some(x=>Object.hasOwn(r.z,x)))l.push('Nimm die Kinderportion ab, bevor du schärfst.');
 if(klein&&Object.hasOwn(r.z,'cashew'))l.push('Hacke Nüsse für kleine Kinder fein, an ganzen können sie sich verschlucken.');
 if(klein&&r.i==='carbonara')l.push('Gare das Ei für kleine Kinder ganz durch.');
 return l.length?'<b>Für die Kinder:</b> '+l.join(' '):''}
/* Bewerten: nach dem Kochen, im Rezept und im Plan am Tag danach */
let recP=0;const BEW=[[1,'Gern wieder'],[0,'War okay'],[-1,'Nie wieder']];
const bewChips=id=>`<div class="chips">${BEW.map(([v,l])=>btn('','bew',l,`data-v="${v}" data-p="${id}" aria-pressed="${I['bew-'+id]?.v===v}"`)).join('')}</div>`;
const bewText=()=>K?'Die Bewertung gilt für euren Haushalt.':'„Gern wieder“ kommt öfter in deine Pläne, „Nie wieder“ gar nicht mehr.';
function bewBox(){const t=iso(new Date()),x=[...P.slots].reverse().find(x=>x.id&&x.d<t&&!x.rest&&!I['bew-'+x.id]);return x?`<div class="box"><h3 style="margin-bottom:10px">Wie war ${RBY[x.id].n}?</h3>${bewChips(x.id)}</div>`:''}
function bewSheet(id){show(`<div class="rb" data-bew="1"><h2>Wie hat es geschmeckt?</h2><p>${RBY[id].n}</p>${bewChips(id)}<p class="dim">${bewText()}</p>${close}</div>`)}
function bewerte(v,id){const weg=I['bew-'+id]?.v===+v;setI('bew',id,weg?null:+v);if(dlg.open&&!dlg.querySelector('[data-bew]')){recipe(id,recP);dlg.querySelector(`[data-a=bew][data-v="${v}"]`)?.focus()}else if(dlg.open)dlg.close();render();toast(weg?'Bewertung entfernt.':+v>0?'Kommt öfter in den Plan.':+v<0?'Kommt nicht mehr in neue Pläne.':'Danke, gemerkt.')}
function recipe(id,por){const r=RBY[id],ps=P?.s||S,p0=esser(ps),p=por||p0,f=favs().includes(id),my=mine(id,ps),mal=p>=p0&&Math.abs(p/p0-Math.round(p/p0))<.01?Math.round(p/p0):1,kt=kinderTipp(r,ps),e=K?p:p+(my.x-1)*mal,oy=dlg.open&&recP&&dlg.querySelector('.rh')?dlg.scrollTop:0;recP=p;
 show(`<div class="rh"><div><h2 style="font-size:30px">${r.n}</h2><p style="margin-top:8px">${r.t} Minuten${r.o?', Backofen':''}${r.m?', Pürierstab':''}</p></div>${plate(id)}</div><div class="rb">
 <div class="row">${btn('go','cook','Jetzt kochen',`data-v="${id}" data-p="${p}"`)}${btn('sec','fav',f?'Favorit entfernen':'Als Favorit',`data-v="${id}" data-p="${p}"`)}</div>
 <div class="nut"><div><b>${my.kcal}</b>kcal</div><div><b>${my.p} g</b>Eiweiß</div><div><b>${my.c} g</b>Kohlenh.</div><div><b>${my.f} g</b>Fett</div></div>${(K||eigen())&&!safe(r,mit(S))?`<p class="wn">Passt nicht zu den Allergien oder der Ernährung ${K?'in eurem Haushalt':'aus deinem Profil'}.</p>`:''}<p class="dim">${K&&my.x!==1?`Für dein Tagesziel nimmst du etwa das ${nf(my.x)}-Fache einer normalen Portion. Die Mengen im Rezept gelten für alle gleich. Werte`:my.x!==1?`Deine Portion ist ${nf(my.x)}-mal so groß wie eine normale. Bei ${pz(p)} ${p===1?'Portion':'Portionen'} gehören ${Math.round(my.x*mal/e*100)} % des Gerichts dir${mal>1?`, verteilt auf ${mal} Mahlzeiten`:''}. Werte`:'Pro Portion,'} aus Durchschnittswerten berechnet.</p>
 ${P&&P.slots.some((x,i)=>x.id===id&&!x.rest&&topf(i).length>1)?`<p><b>Reicht für 2 Tage.</b> Koche ${pz(p0*2)} Portionen, lass den Rest zügig abkühlen und stell ihn abgedeckt in den Kühlschrank. Warme Gerichte am nächsten Tag gut durcherhitzen.</p>`:''}
 ${kt?`<p>${kt}</p>`:''}
 <div><div class="row sp"><h3>Zutaten</h3><div class="row">${btn('sec','rp','−',`data-v="${id}" data-p="${Math.max(1,Math.ceil(p)-1)}" aria-label="Eine Portion weniger"`)}<b>${pz(p)} ${p===1?'Portion':'Portionen'}</b>${btn('sec','rp','+',`data-v="${id}" data-p="${Math.min(24,Math.floor(p)+1)}" aria-label="Eine Portion mehr"`)}</div></div>${kinderZahl(ps)&&Math.abs(p-p0*mal)<.01?`<p class="dim">Für ${wer(ps)}${mal>1?`, ${mal} Mahlzeiten`:''}.</p>`:''}
 <table style="margin-top:8px">${Object.entries(r.z).map(([x,v])=>`<tr><td>${ING[x].n}</td><td>${amt(x,v*e/2)}</td></tr>`).join('')}</table></div>
 <div><h3 style="margin-bottom:10px">Zubereitung</h3><ol>${r.s.map(x=>`<li>${x}</li>`).join('')}</ol></div>
 <div><h3 style="margin-bottom:10px">Wie schmeckt es ${K?'euch':'dir'}?</h3>${bewChips(id)}<p class="dim" style="margin-top:8px">${bewText()}</p></div>
 ${r.al.length?`<p class="dim">Enthält typischerweise: ${r.al.map(a=>ALLERG[a]).join(', ')}.</p>`:''}${close}</div>`);dlg.scrollTop=oy}
function cookView(){const r=RBY[cook.id],s=r.s[cook.n],m=[...s.matchAll(/(?:(\d+) bis )?(\d+) Minuten/g)].map(x=>+x[2]);
 show(`<div class="cook"><div style="display:grid;gap:14px"><div class="row sp"><b>${r.n}</b>${btn('sec','rec','Zum Rezept',`data-v="${r.i}" data-p="${cook.p}"`)}</div><div class="prog" role="img" aria-label="Schritt ${cook.n+1} von ${r.s.length}">${r.s.map((_,i)=>`<i class="${i<=cook.n?'on':''}"></i>`).join('')}</div><p class="st">${s}</p></div>
 <div style="display:grid;gap:16px"><p id="tm" class="num big" aria-live="off"></p><div class="row">${[...new Set(m)].map(x=>btn('sec','timer',`Timer ${x} Min.`,`data-v="${x}"`)).join('')}</div>
 <div class="row">${cook.n?btn('sec','cs','Zurück','data-v="-1"'):''}${cook.n<r.s.length-1?btn('go','cs','Nächster Schritt','data-v="1"'):btn('go','fertig','Fertig, guten Appetit')}</div></div></div>`);showT()}
function showT(){const e=$('#tm');if(!e||!cook)return;if(!cook.end){e.textContent='';return}const l=Math.ceil((cook.end-Date.now())/1000);if(l<=0){e.textContent='Zeit ist um';clearInterval(tick);return}e.textContent=(l/60|0)+':'+String(l%60).padStart(2,'0')}
function swap(i){tausch=stand();const x=P.slots[i],t=x.rest?[i]:topf(i),nie=bew(-1),ids=pids({slots:P.slots.filter((_,j)=>!t.includes(j))}),o=own(),now=total(),f=favs(),g=mit(P.s);
 const alt=REC.filter(r=>matches(r,g)&&(t.length<2||r.auf)&&!nie.includes(r.i)&&!P.slots.some(y=>y.id===r.i)).map(r=>({r,d:cost([...ids,...t.map(()=>r.i)],P.s,P.have,o)-now,s:taste(r,P.s,P.have,f)})).sort((a,b)=>(b.s-b.d*.8-(now+b.d>P.s.budget?20:0))-(a.s-a.d*.8-(now+a.d>P.s.budget?20:0))).slice(0,12);
 show(`<div class="rb"><h2>${x.id?RBY[x.id].n+' tauschen':'Gericht wählen'}</h2><p class="dim">Der Betrag zeigt, wie sich dein Einkauf ändert.${t.length>1?' Das neue Gericht gilt für beide Tage.':''}</p><div>${alt.map(a=>`<button class="alt" data-a="swapto" data-v="${i}" data-p="${a.r.i}"><span>${plate(a.r.i)}</span><span><b>${a.r.n}</b><br><span class="dim">${a.r.t} Min., ${mine(a.r.i,P.s).kcal} kcal, ${mine(a.r.i,P.s).p} g Eiweiß${now+a.d>P.s.budget+.004?', über Budget':''}</span></span><b class="pr">${a.d>=.005?'+':''}${eur(Math.abs(a.d)<.005?0:a.d)}</b></button>`).join('')||'<p>Kein weiteres Rezept passt zu deinen Vorgaben.</p>'}</div>${close}</div>`)}
function ingSheet(id){const x=rows().find(y=>y.id===id);if(!x)return;const o=own(),l=(o.off[id]||[]).sort((a,b)=>a.p/a.size-b.p/b.size),mn=Object.keys(MARKETS).filter(m=>o.mine[m+'.'+id]!=null),any=o.any[id];
 show(`<div class="rb"><h2>${x.g.n}</h2><p>Für ${[...new Set(pids(P).filter(i=>id in RBY[i].z).map(i=>RBY[i].n))].join(', ')}. Gebraucht: ${amt(id,x.need)}.</p>
 <div><h3>Angebote für deinen Zeitraum</h3>${l.length?l.map(q=>`<div class="of"><span><b>${MARKETS[q.m][0]}</b>${P.s.markets.includes(q.m)?'':' (nicht ausgewählt)'}<br><small class="dim">${esc(q.n)}, ${esc(q.q)}, ${span(q)}${q.app?`, <b>nur mit ${APPS[q.m]}</b>`:''}</small></span><span class="pr">${eur(q.p)}<br><small class="dim">${eur(q.e==='Stück'?q.p/(q.size/ING[id].g):q.p/q.size*1000)} je ${q.e==='l'?'Liter':q.e}</small></span></div>`).join(''):`<p class="dim">Kein Angebot gefunden. Gerechnet wird mit ${eur(x.qt.p)} als Richtpreis.</p>`}</div>
 ${mn.length||any!=null?`<div><h3>Von dir eingetragen</h3>${mn.map(m=>`<p class="row sp">${MARKETS[m][0]}: ${eur(o.mine[m+'.'+id])} ${btn('lnk','prdel','Löschen',`data-v="${m}.${id}"`)}</p>`).join('')}${any!=null?`<p class="row sp">Ohne Markt: ${eur(any)} ${btn('lnk','prdel','Löschen',`data-v="any.${id}"`)}</p>`:''}</div>`:''}
 <form id="pf" data-v="${id}"><h3>Preis eintragen${x.g.pack>1?` für ${amt(id,x.g.pack)}`:''}</h3><div class="flds" style="margin-top:8px"><select id="pm" aria-label="Markt">${Object.entries(MARKETS).map(([k,v])=>`<option value="${k}" ${P.s.markets[0]===k?'selected':''}>${v[0]}</option>`).join('')}</select><input id="pp" inputmode="decimal" placeholder="1,99" aria-label="Preis in Euro"></div><button class="go" style="margin-top:10px">Speichern</button></form>
 <div class="row">${btn('sec','have','Haben wir schon',`data-v="${id}"`)}${close}</div></div>`)}

function mix(){const act=P.slots.filter(x=>x.id),ids=makePlan(act,mit(P.s),{have:P.have,own:own(),...geschmack(),avoid:pids(P)});if(!ids)return K||eigen()?zuStreng():toast('Kein passendes Rezept.');act.forEach((x,i)=>x.id=ids[i]);saveP();render();toast('Neu gemischt.')}
/* Kein Ersatz möglich: sagen, woran es liegt, und einen Ausweg anbieten, der ohne neues Gericht auskommt */
function zuStreng(){const n=P.slots.filter(x=>x.id&&!passt(x)).length;show(`<div class="rb"><h2>Kein passendes Rezept</h2><p>${K?'Eure Angaben und die Einstellungen dieses Plans sind zusammen':'Dein Profil und die Einstellungen dieses Plans sind zusammen'} zu streng.</p><p>Plane neu mit mehr Kochzeit oder streiche in ${K?'euren Profilen':'deinem Profil'} Zutaten unter „Mag ich nicht“. Allergien bleiben immer eingerechnet.</p><div class="row">${n?btn('go','unpassend',n===1?'Gericht streichen':n+' Gerichte streichen'):''}${btn('sec','k-profil','Mein Profil ansehen')}${close}</div></div>`)}
/* Nur Gerichte austauschen, die nicht mehr zu Allergien oder Ernährung passen */
function ersetze(){const act=P.slots.filter(x=>x.id);if(act.every(passt))return true;const ids=makePlan(act.map(x=>({...x,lock:passt(x)})),mit(P.s),{have:P.have,own:own(),...geschmack()});if(!ids){zuStreng();return false}act.forEach((x,i)=>x.id=ids[i]);return true}
/* Der Dialog kann offen sein, während jemand anderes den Plan ändert. Dann gilt die Auswahl nicht mehr. */
let tausch='';const stand=()=>P?P.id+JSON.stringify(P.slots.map(x=>[x.d,x.id,!!x.rest])):'';
function tauschen(v,p){if((K||eigen())&&(stand()!==tausch||!matches(RBY[p],mit(P.s)))){dlg.close();render();return toast('Der Plan oder eure Angaben haben sich geändert. Wähle bitte neu.')}const x=P.slots[v],t=x.rest?[+v]:topf(+v);delete x.rest;for(const j of t)P.slots[j].id=p;x.lock=true;saveP();dlg.close();render()}
function create(){touched=true;const {scope,days,have,kz,...w}=structuredClone(W);w.kinder=wKinder();const s=fix(w);
 const g=mit(s),tage=[...days].sort(),re=REC.some(r=>r.auf&&matches(r,g))?restetage(tage,Math.min(s.prep||0,maxReste(tage))):new Set,slots=tage.flatMap(d=>{const x=re.has(d)?{rest:true}:{};return s.lunch?[{d,lunch:true,...x},{d,...x}]:[{d,...x}]});
 const ids=makePlan(slots,g,{have,own:own(days,s.apps),...geschmack(),avoid:P?pids(P):[]});if(!ids)return K||eigen()?render():undefined;
 if(P){H[P.id]=P;put('plans/'+P.id,P)}S=s;saveS();
 P={id:uid(),at:Date.now(),s,have,slots:slots.map((x,i)=>({...x,id:ids[i]}))};saveP();W=null;go('plan')}

const A={
 nav:v=>{if(v==='wiz'){if(view==='wiz'){step=K?1:0;return go('wiz')}return A.new()}if(view==='wiz'){W=null;touched=false}go(v)},jump:v=>{step=+v;go('wiz')},new:()=>{touched=true;startW(P&&P.slots.length&&P.slots[0].d>dates('this').at(-1)?'next':'this');go('wiz')},list:()=>go('liste'),
 bud:v=>{W.budget=Math.min(999,Math.max(5,W.budget+ +v));$('#budget').value=W.budget;$('#per').textContent=perTxt()},
 scope:v=>{W.scope=v;W.days=dates(v);render()},day:v=>{W.days=toggle(W.days,v);render()},lunch:v=>{W.lunch=v==='1';render()},por:v=>{W.portions=+v;render()},kid:v=>{W.ohne=toggle(W.ohne,v);render()},kz:v=>{W.kz=v==='1';if(!W.kz)W.kinder={};render()},kn:(v,p)=>{const n=Math.min(9,Math.max(0,(W.kinder[v]||0)+ +p));W.kz=true;W.kinder={...W.kinder,[v]:n};if(!n)delete W.kinder[v];render();app.querySelector(`[data-a=kn][data-v="${v}"][data-p="${p}"]`)?.focus({preventScroll:true})},mkt:v=>{const n=toggle(W.markets,v);if(!n.length)return toast('Mindestens ein Markt muss bleiben.');W.markets=n;render()},lmkt:v=>{const n=toggle(P.s.markets,v);if(!n.length)return toast('Mindestens ein Markt muss bleiben.');P.s.markets=n;S={...S,markets:n};saveS();saveP();render()},grp:v=>{byShop=v==='1';render()},pon:v=>{W.prof.on=v==='1';render()},share:v=>{W.prof.share=+v;render()},verteilung:v=>{zielSetzen(W.prof,'v',v);anteil=anteile(W.prof);render()},prep:v=>{W.prep=+v;render()},
 diet:v=>{W.diet=v;render()},pork:()=>{W.noPork=!W.noPork;render()},alg:v=>{W.allergies=toggle(W.allergies,v);render()},cui:v=>{W.cuisines=toggle(W.cuisines,v);render()},deal:v=>{W.deal=+v;render()},goal:v=>{W.goals=toggle(W.goals,v);render()},time:v=>{W.maxTime=+v;render()},oven:()=>{W.oven=!W.oven;render()},blend:()=>{W.blender=!W.blender;render()},
 dis:v=>{W.dislikes=toggle(W.dislikes,v);qd='';render()},have:v=>{if(view==='wiz'){W.have=toggle(W.have,v);qh='';render()}else{P.have=[...new Set([...P.have,v])];saveP();dlg.close();render()}},unhave:v=>{P.have=P.have.filter(x=>x!==v);saveP();render()},
 back:()=>{if(step){step--;go('wiz')}else{W=null;touched=false;go('plan')}},next:()=>{if(badProf())return toast('Bitte ein Ziel ab 1.200 kcal eintragen.');step++;go('wiz')},make:()=>{if(badProf()){step=0;go('wiz');return toast('Bitte ein Ziel ab 1.200 kcal eintragen.')}frisch(()=>{if(W)create()})},
 rest:()=>frisch(()=>{if(P)restSheet()}),dealmix:()=>frisch(()=>{if(!P)return;P.s.deal=2;S={...S,deal:2};saveS();mix()}),
 mix:()=>frisch(()=>{if(P)mix()}),
 esserneu:()=>{if(!K||!P)return;P.s.kinder=hKinder(P.s.ohne);saveP();render();toast('Die Mengen sind angepasst.')},
 unpassend:()=>{for(const x of P.slots)if(x.id&&!passt(x)){x.id=null;x.lock=false;delete x.rest}saveP();dlg.close();render();toast('Unpassende Gerichte sind gestrichen.')},
 ersetz:()=>frisch(()=>{if(P&&ersetze()){saveP();render();toast('Unpassende Gerichte sind ersetzt.')}}),
 kneu:()=>{K.konfliktWeg();render()},kmein:()=>frisch(()=>{const m=okPlan(structuredClone(K.konflikt()));if(!m)return;if(P&&P.id!==m.id){H[P.id]=P;put('plans/'+P.id,P)}const alt=P;P=m;if(!ersetze()){P=alt;return}K.konfliktWeg();saveP();render()}),
 lock:v=>{const x=P.slots[v];x.lock=!x.lock;saveP();render()},drop:v=>{const x=P.slots[v];if(!x.rest)for(const j of topf(+v))delete P.slots[j].rest;x.id=null;x.lock=false;delete x.rest;saveP();render()},swap:v=>frisch(()=>{if(P?.slots[v])swap(+v)}),swapto:(v,p)=>frisch(()=>tauschen(v,p)),
 arch:()=>{an0=10;go('archiv')},amehr:()=>{an0+=10;render()},aw:v=>{aw=+v;const o=dlg.open&&dlg.dataset.old;render();if(o)oldSheet(o)},as:v=>{as=v;render()},old:v=>{oldSheet(v);dlg.dataset.old=v},olddel:v=>{const knopf=dlg.querySelector('[data-a=olddel]');if(knopf&&!knopf.dataset.sure){knopf.dataset.sure=1;knopf.textContent='Wirklich löschen?';return}const h=H[v],k=pids(h).sort().join()+esser(h.s);for(const x of Object.values(H))if(x&&x.id!==P?.id&&pids(x).sort().join()+esser(x.s)===k){delete H[x.id];put('plans/'+x.id,null)}dlg.close();render();toast('Plan gelöscht.')},
 again:v=>frisch(()=>{const h=H[v],r=h&&recheck(h,aw);if(!r)return;touched=true;if(P){H[P.id]=P;put('plans/'+P.id,P)}P={id:uid(),at:Date.now(),s:r.s,have:[],slots:r.slots};saveP();dlg.close();go('plan');toast('Plan übernommen und neu berechnet.')}),
 rec:(v,p)=>{cook=null;clearInterval(tick);recipe(v,+p)},rp:(v,p)=>recipe(v,+p),bew:bewerte,fertig:()=>{const id=cook.id;cook=null;clearInterval(tick);bewSheet(id)},fav:(v,p)=>{setI('fav',v,favs().includes(v)?null:1);recipe(v,+p);render()},
 cook:(v,p)=>{cook={id:v,n:0,p};cookView()},cs:v=>{cook.n+= +v;cookView()},timer:v=>{cook.end=Date.now()+v*6e4;clearInterval(tick);tick=setInterval(showT,500);showT()},close:()=>dlg.close(),
 hop:v=>$('#g'+v)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'start'}),
 chk:v=>{setI('chk',v,I['chk-'+v]?.v===P.id?null:P.id);render()},unchk:()=>{for(const x of vals('chk'))setI('chk',x.id,null);render()},ing:v=>ingSheet(v),prdel:v=>{const [m,id]=v.split('.');setI(m==='any'?'price':'mp',m==='any'?id:v,null);render();ingSheet(id)},
 ownchk:v=>{const x=I['own-'+v];setI('own',v,{...x.v,on:!x.v.on});render()},owndel:v=>{setI('own',v,null);render()},
 rf:v=>{rf=v;render()},oqs:v=>{oq=v;render()},ow:v=>{ow=+v;render()},omine:()=>{omine=!omine;render()},oapp:v=>{S={...S,apps:toggle(S.apps,v)};saveS();render()},app:v=>{W.apps=toggle(W.apps,v);render()},
 copy:async()=>{const b=rows().filter(x=>x.g.a!==6&&!x.h);const t=groupsOf(b).map(([a,l])=>a+'\n'+l.map(x=>`- ${x.g.n}: ${packTxt(x)}${x.qt.src==='off'?` (${x.qt.o.n}, ${eur(x.qt.p)}${x.qt.o.app?`, nur mit ${APPS[x.qt.m]}`:''})`:''}`).join('\n')).concat(vals('own').length?['Außerdem\n'+vals('own').map(x=>'- '+x.v.n).join('\n')]:[]).join('\n\n');try{await navigator.clipboard.writeText(t);toast('Liste kopiert.')}catch{toast('Kopieren wurde vom Browser blockiert.')}}
};
document.addEventListener('click',e=>{if(e.target===dlg)return dlg.close();const b=e.target.closest('[data-a]');if(!b||b.disabled)return;if(view==='wiz')touched=true;const {a,v,p}=b.dataset,pk=b.closest('.pick')?.scrollTop;A[a]?.(v,p);
 if(!dlg.open&&v!=null){const n=app.querySelector(`[data-a="${a}"][data-v="${CSS.escape(v)}"]`);if(n){if(pk!=null&&n.closest('.pick'))n.closest('.pick').scrollTop=pk;n.focus({preventScroll:true})}}});
document.addEventListener('input',e=>{const t=e.target,v=t.value;if(view==='wiz')touched=true;
 if(t.id==='budget'){const n=parseInt(v.replace(/\D/g,''))||0;W.budget=Math.min(999,n);$('#per').textContent=perTxt()}
 if(t.id.startsWith('k_')){anteil=zielTippen(W.prof,'k_',t,anteil,app);$('#tg').textContent=tgTxt()}
 if(t.id==='qd'){qd=v;$('#ld').innerHTML=pickList('dis',W.dislikes,qd)}if(t.id==='qh'){qh=v;$('#lh').innerHTML=pickList('have',W.have,qh)}
 if(t.id==='oq'){oq=v;$('#or').innerHTML=offRes()}
 if(t.id==='q'){q=v;$('#rg').innerHTML=recGrid()}});
document.addEventListener('change',e=>{if(e.target.id==='budget'){W.budget=Math.max(5,W.budget);e.target.value=W.budget;$('#per').textContent=perTxt()}});
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='ownf'){const n=$('#ownn').value.trim();if(n){$('#ownn').value='';setI('own',uid(),{n,on:false});render();$('#ownn').focus()}}
 if(e.target.id==='pf'){const n=parseFloat($('#pp').value.replace(',','.'));if(!(n>=0&&n<1000))return toast('Bitte einen Preis wie 1,99 eingeben.');const id=e.target.dataset.v;setI('mp',$('#pm').value+'.'+id,Math.round(n*100)/100);render();ingSheet(id);toast(K?'Preis eingetragen.':'Preis gespeichert.')}});
dlg.addEventListener('close',()=>{if(!dlg.open)document.body.append($('#toast'));delete dlg.dataset.old;clearInterval(tick);cook=null});

function lokal(){try{const l=JSON.parse(localStorage.getItem('wochentopf')||'null');if(l){S=fix(l.S);P=okPlan(l.P);I=l.I||{};H=Object.fromEntries(Object.entries(l.H||{}).map(([k,v])=>[k,okPlan(v)]).filter(x=>x[1]))}}catch{}}
function start(d){lokal();
 view=P?'plan':'wiz';if(d?.view){view=d.view;if(d.W){W=d.W;step=d.step|0;touched=true}}render();if(typeof KONTO==='object'&&KONTO.an)KONTO.start({haus,regelnNeu,refresh,show,dlg,toast,esc,chip,btn,pickList,fix,DIET,PROF,A,zielChips,zielTippen,macroTxt});else connect();loadPrices();loadOffers()}
/* preise.json und angebote.json erneuert der GitHub-Workflow */
async function loadPrices(){try{const r=await fetch('preise.json');if(!r.ok)return;const j=await r.json();const d={};for(const id in j.p)if(ING[id])for(const m in j.p[id]){const x=j.p[id][m];if(MARKETS[m]&&x[0]>0&&/^\d{4}-\d\d-\d\d/.test(x[1]))(d[id]??={})[m]=[+x[0],String(x[1]),String(x[2]||'')]}DATA=d;refresh()}catch{}}
async function loadOffers(){try{const r=await fetch('angebote.json',{cache:'no-cache'});if(!r.ok)return;const j=await r.json(),D=/^\d{4}-\d\d-\d\d$/;OFFER={stand:String(j.stand||''),maerkte:j.maerkte||{},o:(j.o||[]).filter(o=>MARKETS[o.m]&&o.p>0&&o.g>0&&D.test(o.v)&&D.test(o.b)).map(o=>({...o,n:String(o.n),q:String(o.q||''),e:['kg','l'].includes(o.e)?o.e:'Stück',z:(o.z||[]).filter(i=>ING[i])}))};refresh()}catch{}}
window.claude?.hot?.snapshot?.(()=>({view,W,step}));
if(window.claude?.hot?.ready)window.claude.hot.ready(start);else start(window.claude?.hot?.data);
}
