{
const $=s=>document.querySelector(s),app=$('#app'),nav=$('#nav'),dlg=$('#dlg');
const esc=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const eur=v=>Number(v).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const nf=v=>(Math.round(v*100)/100).toLocaleString('de-DE');
const iso=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const day=(s,o={weekday:'long',day:'numeric',month:'short'})=>{const [y,m,d]=s.split('-');return new Date(+y,m-1,+d).toLocaleDateString('de-DE',o)};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const DEF={budget:50,portions:2,diet:'alles',noPork:false,allergies:[],dislikes:[],maxTime:0,oven:true,blender:true,cuisines:[],goals:[],markets:['aldi','lidl'],lunch:false,prof:null};
const PROF={on:true,kcal:2200,p:120,c:240,f:75,share:40};
/* Ältere gespeicherte Einstellungen kennen nur einen Markttyp */
const fix=s=>{const r={...DEF,...s};if(!s?.markets)r.markets={supermarkt:['rewe','edeka'],bio:['bio']}[s?.store]||DEF.markets;r.markets=r.markets.filter(m=>MARKETS[m]);if(!r.markets.length)r.markets=DEF.markets;delete r.store;return r};
let DATA={},STAND='',byShop=false;
const DIET={alles:'Ich esse alles',veggie:'Vegetarisch',vegan:'Vegan',fisch:'Pescetarisch'};
const GOAL={schnell:'Schnell gekocht',protein:'Viel Eiweiß',leicht:'Weniger Kalorien',fleischarm:'Wenig Fleisch'};
let S={...DEF},P=null,I={},H={},view='wiz',step=0,W=null,q='',qd='',qh='',rf='alle',touched=false,cook=null,tick=null;
/* I: Einzelwerte {art-id:{k,id,v}} für Haken, Preise, Favoriten, eigene Artikel. H: frühere Pläne */
const vals=k=>Object.values(I).filter(x=>x.k===k);
const nums=k=>Object.fromEntries(vals(k).filter(x=>Number.isFinite(x.v)).map(x=>[x.id,x.v]));
const own=()=>({any:nums('price'),mine:nums('mp'),data:DATA});
const favs=()=>vals('fav').map(x=>x.id);
/* Speicher: sofort im Browser, dazu in der Datenbank der Seite */
let db=null,ready=false;const queue=new Map(),busy=new Set();
const ls=()=>{try{localStorage.setItem('wochentopf',JSON.stringify({S,P,I,H}))}catch{}};
function put(path,val){queue.set(path,val);ls();flush()}
async function flush(){if(!db||!ready)return;for(const [p,v] of [...queue]){if(busy.has(p))continue;busy.add(p);queue.delete(p);
 (async()=>{try{v===null?await db.doc(p).delete():await db.doc(p).set(v)}catch{toast('Nur auf diesem Gerät gespeichert.')}busy.delete(p);if(queue.has(p))flush()})()}}
const setI=(k,id,v)=>{const key=k+'-'+id;if(v==null){delete I[key];put('items/'+key,null)}else{I[key]={k,id,v};put('items/'+key,I[key])}};
const saveP=()=>put('app/plan',P),saveS=()=>put('app/settings',S);
const okPlan=p=>p&&Array.isArray(p.slots)&&p.s?{...p,s:fix(p.s),have:p.have||[],slots:p.slots.filter(x=>x&&x.d&&(!x.id||RBY[x.id]))}:null;
const skip=p=>queue.has(p)||busy.has(p);
async function connect(){try{db=await window.claude?.use?.('db')}catch{}if(!db)return;
 let got=0;const first=()=>{if(++got===3){ready=true;flush()}};
 const sub=(c,fn)=>{let f=false;db.collection(c).onSnapshot(s=>{if(s.metadata?.fromCache&&!s.docs.length)return;fn(s.docs);if(!f){f=true;first()}ls();refresh()},()=>{})};
 sub('app',ds=>{for(const d of ds){if(d.id==='settings'&&!skip('app/settings'))S=fix(structuredClone(d.data()));
   if(d.id==='plan'){const r=okPlan(structuredClone(d.data()));if(!skip('app/plan')){P=r;if(P&&view==='wiz'&&!touched)view='plan'}else if(!ready&&r&&P&&r.id!==P.id){H[r.id]=r;put('plans/'+r.id,r)}}}});
 sub('items',ds=>{const n={};for(const d of ds)if(!skip('items/'+d.id))n[d.id]=d.data();for(const k in I)if(skip('items/'+k))n[k]=I[k];I=n});
 sub('plans',ds=>{const n={};for(const d of ds)n[d.id]=okPlan(structuredClone(d.data()));for(const k in H)if(skip('plans/'+k))n[k]=H[k];H=n})}
const refresh=()=>{const a=document.activeElement;if(a&&a.tagName==='INPUT'||view==='wiz'&&touched)return;render()};
let tt;const toast=t=>{$('#toast').textContent=t;clearTimeout(tt);tt=setTimeout(()=>$('#toast').textContent='',3200)};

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
function startW(scope='this'){W={...structuredClone(S),scope,days:dates(scope),have:[]};step=S.prof?1:0;if(!W.prof)W.prof={...PROF,on:false};view='wiz';q=qd=qh=''}
const toggle=(a,v)=>a.includes(v)?a.filter(x=>x!==v):[...a,v];

const pickList=(a,sel,query)=>{const t=query.trim().toLowerCase();return Object.values(ING).filter(x=>x.a!==6&&(sel.includes(x.id)||!t||x.n.toLowerCase().includes(t))).sort((x,y)=>sel.includes(y.id)-sel.includes(x.id)||x.n.localeCompare(y.n,'de')).map(x=>chip(a,x.id,x.n.replace(/ \(.*/,''),sel.includes(x.id))).join('')||'<p>Nichts gefunden.</p>'};
function wizard(){if(!W)startW();const slots=W.days.length*(W.lunch?2:1),fit=REC.filter(r=>matches(r,W)).length;
 const perP=slots?W.budget/(slots*W.portions):0;
 const g=W.prof,num=(k,l,u)=>`<label class="fld" for="k_${k}">${l}<span><input id="k_${k}" inputmode="numeric" value="${g[k]||''}">${u}</span></label>`;
 const pages=[()=>`<div class="hero">${plate('shakshuka')}${plate('rotescurry')}${plate('taboule')}</div>
  <div><h1>Dein Profil</h1><p style="margin-top:10px">Mit Tageszielen wählt die App passende Gerichte und berechnet deine Portionsgröße.</p></div>
  <div class="chips">${chip('pon','1','Mit Zielen planen',g.on)}${chip('pon','0','Ohne Ziele',!g.on)}</div>
  ${g.on?`<div><h3>Mein Tagesziel</h3><div class="flds">${num('kcal','Kalorien','kcal')}${num('p','Eiweiß','g')}${num('c','Kohlenhydrate','g')}${num('f','Fett','g')}</div><p id="mk" style="margin-top:10px">${macroTxt()}</p>${btn('sec','mkset','Kalorien aus Makros übernehmen')}</div>
  <div><h3>Anteil für die geplanten Mahlzeiten</h3><div class="chips">${[30,40,50,60,70,80].map(n=>chip('share',n,n+' %',g.share===n)).join('')}</div><p class="dim" id="tg" style="margin-top:8px">${tgTxt()}</p></div>`:''}`,
 ()=>`<h1>Was darf ${W.scope==='next'?'die nächste Woche':'der Rest der Woche'} kosten?</h1>
  <div><div class="bud">${btn('','bud','−','data-v="-5" aria-label="5 Euro weniger"')}<label><input id="budget" inputmode="numeric" value="${W.budget}" aria-label="Budget in Euro"><span>€</span></label>${btn('','bud','+','data-v="5" aria-label="5 Euro mehr"')}</div><p class="dim" id="per" style="margin-top:8px;text-align:center">${perTxt()}</p></div>
  <div><h3>Zeitraum</h3><div class="chips">${chip('scope','this','Rest dieser Woche',W.scope==='this')}${chip('scope','next','Nächste Woche',W.scope==='next')}</div><div class="chips" style="margin-top:8px">${dates(W.scope).map(d=>chip('day',d,day(d,{weekday:'short',day:'numeric'}),W.days.includes(d))).join('')}</div></div>
  <div><h3>Mahlzeiten am Tag</h3><div class="chips">${chip('lunch','0','Eine warme Mahlzeit',!W.lunch)}${chip('lunch','1','Mittag und Abend',W.lunch)}</div></div>
  <div><h3>Portionen je Gericht</h3><div class="chips">${[1,2,3,4,5,6].map(n=>chip('por',n,n,W.portions===n)).join('')}</div></div>
  <div><h3>Wo kaufst du normalerweise ein?</h3><div class="chips">${Object.entries(MARKETS).map(([k,v])=>chip('mkt',k,v[0],W.markets.includes(k))).join('')}</div><p class="dim" style="margin-top:8px">Für jede Zutat zählt der günstigste bekannte Preis aus diesen Märkten.</p></div>`,
 ()=>`<h1>Wie isst du?</h1><div><h3>Ernährung</h3><div class="chips">${Object.entries(DIET).map(([k,v])=>chip('diet',k,v,W.diet===k)).join('')}${chip('pork','1','Kein Schwein',W.noPork)}</div></div>
  <div><h3>Allergien und Unverträglichkeiten</h3><div class="chips">${Object.entries(ALLERG).map(([k,v])=>chip('alg',k,v,W.allergies.includes(k))).join('')}</div><p class="dim" style="margin-top:8px">Gefiltert wird nach typischen Zutaten. Prüfe bei Allergien immer die Packung, auch auf Spuren.</p></div>
  <div><h3>Mag ich nicht</h3><input id="qd" type="search" placeholder="Zutat suchen" aria-label="Zutat suchen, die du nicht magst" value="${esc(qd)}"><div class="chips pick" id="ld">${pickList('dis',W.dislikes,qd)}</div></div>`,
 ()=>`<h1>Worauf hast du Lust?</h1><div><h3>Küche</h3><div class="chips">${Object.entries(CUISINE).map(([k,v])=>chip('cui',k,v,W.cuisines.includes(k))).join('')}</div></div>
  <div><h3>Wichtig ist mir</h3><div class="chips">${Object.entries(GOAL).map(([k,v])=>chip('goal',k,v,W.goals.includes(k))).join('')}</div></div>
  <div><h3>Kochzeit höchstens</h3><div class="chips">${[[20,'20 Min.'],[30,'30 Min.'],[45,'45 Min.'],[0,'Egal']].map(([k,v])=>chip('time',k,v,W.maxTime===k)).join('')}</div></div>
  <div><h3>In meiner Küche gibt es</h3><div class="chips">${chip('oven','1','Backofen',W.oven)}${chip('blend','1','Pürierstab',W.blender)}</div></div>`,
 ()=>`<h1>Was ist noch da?</h1><p>Diese Zutaten kosten dich nichts und werden bevorzugt verkocht. Öl, Gewürze und Mehl setzen wir voraus.</p><div><input id="qh" type="search" placeholder="Zutat suchen" aria-label="Vorhandene Zutat suchen" value="${esc(qh)}"><div class="chips pick" id="lh" style="max-height:340px">${pickList('have',W.have,qh)}</div></div>`];
 return `<div class="wz"><div class="steps">${['Profil','Budget','Ernährung','Geschmack','Vorräte'].map((l,i)=>`<button data-a="jump" data-v="${i}" class="${i<=step?'on':''}" ${i===step?'aria-current="step"':''}>${l}</button>`).join('')}</div>${pages[step]()}
 <div><p id="fit" style="margin-bottom:10px;font-weight:600">${!slots?'Wähle mindestens einen Tag.':fit?`${fit} von ${REC.length} Rezepten passen zu dir.`+(fit<slots?' Manche Gerichte kommen deshalb mehrmals vor.':''):'Kein Rezept passt zu dieser Auswahl. Lockere einen Filter.'}</p>
 <div class="row">${step||P?btn('sec','back',step?'Zurück':'Abbrechen'):''}${step<4?btn('go','next','Weiter',slots?'':'disabled'):''}${step===4||step>1&&fit?btn(step===4?'go':'sec','make','Plan erstellen',slots&&fit?'':'disabled'):''}</div></div></div>`}
function macroTxt(){const g=W.prof,k=(g.p||0)*4+(g.c||0)*4+(g.f||0)*9;if(g.kcal&&g.kcal<1200)return '<b>Unter 1.200 kcal am Tag plant die App nicht.</b> So niedrige Ziele gehören in ärztliche Begleitung.';if(!g.kcal)return '<b>Trage ein Kalorienziel ein.</b>';return `Deine Makros ergeben ${k.toLocaleString('de-DE')} kcal${g.p&&g.c&&g.f&&Math.abs(k-g.kcal)>g.kcal*.08?', das passt nicht ganz zum Kalorienziel':''}.`}
function tgTxt(){const t=target(W);return t?`Je geplanter Mahlzeit: ${Math.round(t.kcal)} kcal${t.p?`, ${Math.round(t.p)} g Eiweiß`:''}${t.c?`, ${Math.round(t.c)} g Kohlenhydrate`:''}${t.f?`, ${Math.round(t.f)} g Fett`:''}. Der Rest bleibt für Frühstück und Snacks. Weitere Personen bekommen normale Portionen.`:''}
const badProf=()=>W.prof.on&&!(W.prof.kcal>=1200);
function perTxt(){const n=W.days.length*(W.lunch?2:1)*W.portions;return n?`Das sind ${eur(W.budget/n)} pro Portion.`:'Wähle mindestens einen Tag.'}

const mine=(id,s)=>{const f=portion(id,s),n=RBY[id].nut,o={x:f};for(const m in n)o[m]=Math.round(n[m]*f);return o};
function goalBox(){const t=target(P.s),l=pids(P).map(i=>mine(i,P.s));if(!t||!l.length)return '';return `<div class="box"><h3>Deine Portion im Schnitt</h3><div class="gl">${[['kcal','Kalorien','kcal'],['p','Eiweiß','g'],['c','Kohlenhydrate','g'],['f','Fett','g']].filter(x=>t[x[0]]).map(([k,n,u])=>{const a=l.reduce((s,x)=>s+x[k],0)/l.length;return `<div><span class="row sp"><b>${n}</b><span>${Math.round(a)} von ${Math.round(t[k])} ${u}</span></span><div class="meter"><i style="width:${Math.min(100,a/t[k]*100)}%"></i></div></div>`}).join('')}</div></div>`}
function planView(){if(!P)return `<h1>Noch kein Plan</h1><p style="margin:12px 0 18px">Gib dein Budget und deinen Geschmack an, der Rest entsteht automatisch.</p>${btn('go','new','Plan erstellen')}`;
 const c=total(),b=P.s.budget,over=c>b+.004,ds=P.slots.map(x=>x.d).sort(),n=pids(P).length,rest=ds.at(-1)<iso(new Date()),hist=Object.values(H).filter(x=>x&&x.id!==P.id).sort((a,z)=>z.at-a.at);
 return `<div class="top"><h1>${ds.length?`${day(ds[0],{weekday:'long'})}${ds[0]!==ds.at(-1)?' bis '+day(ds.at(-1),{weekday:'long'}):''}`:'Dein Plan'}</h1>
 ${rest?'<p><b>Dieser Plan ist vorbei.</b> Zeit für einen neuen.</p>':''}
 <div class="row sp" style="align-items:end"><p><span class="num big">${eur(c)}</span> von ${eur(b)}</p><b>${over?eur(c-b)+' drüber':eur(b-c)+' übrig'}</b></div><div class="meter"><i style="width:${Math.min(100,c/b*100||0)}%"></i></div>
 ${over?`<p><b>Dieser Plan liegt über deinem Budget.</b> Mische neu, tausche oder streiche ein Gericht. Bleibt es dabei, ist das Budget für deine Vorgaben zu knapp.</p>`:''}
 <p class="dim">${n} ${n===1?'Gericht':'Gerichte'} für ${P.s.portions} ${P.s.portions===1?'Person':'Personen'}. Preise für ganze Packungen.</p>
 ${goalBox()}
 <div class="row">${btn('go','list','Zur Einkaufsliste')}${btn('sec','mix','Neu mischen')}${btn('sec','new','Von vorn planen')}</div></div>
 <div class="grid">${P.slots.map((x,i)=>{const lab=day(x.d,{weekday:'long',day:'numeric',month:'numeric'})+(P.s.lunch?x.lunch?', mittags':', abends':'');if(!x.id)return `<article class="meal"><div class="open"><span class="day">${lab}</span><h3>Kein Kochen geplant</h3></div><div class="act">${btn('','swap','Gericht wählen',`data-v="${i}"`)}</div></article>`;const r=RBY[x.id],my=mine(x.id,P.s);
  return `<article class="meal">${btn('open','rec',`<span class="day">${lab}</span><h3>${r.n}</h3><span class="dim">${r.t} Min., ${my.kcal} kcal, ${my.p} g Eiweiß${my.x!==1?`<br>Deine Portion: ${nf(my.x)}-fach`:''}</span>`,`data-v="${r.i}"`)}<div class="pic">${plate(r.i)}</div><div class="act">${btn('','swap','Tauschen',`data-v="${i}"`)}${btn('','lock',x.lock?'Bleibt':'Behalten',`data-v="${i}" aria-pressed="${!!x.lock}"`)}${btn('','drop','Streichen',`data-v="${i}"`)}</div></article>`}).join('')}</div>
 ${hist.length?`<h2 style="margin:32px 0 12px">Frühere Pläne</h2><div class="box">${hist.slice(0,12).map(h=>`<div class="row sp" style="padding:8px 0;border-top:1px solid var(--line)"><div style="flex:1 1 200px"><b>${h.slots.length?'ab '+day(h.slots[0].d,{day:'numeric',month:'long'}):'Plan'}</b><p class="dim">${pids(h).map(i=>RBY[i].n).join(', ')}</p></div>${btn('sec','again','Nochmal kochen',`data-v="${esc(h.id)}"`)}</div>`).join('')}</div>`:''}`}

function rows(){const n=needs(pids(P),P.s),o=own();return Object.keys(n).map(id=>{const g=ING[id],k=packs(id,n[id]),h=P.have.includes(id),qt=quote(id,P.s,o);return {id,g,need:n[id],k,h,qt,pr:g.a===6||h?0:k*qt.p,on:I['chk-'+id]?.v===P.id}})}
const packTxt=x=>{const g=x.g;return g.u==='g'||g.u==='ml'?`${x.k} × ${amt(g.id,g.pack)}`:g.pack===1?`${x.k} ${g.u}`:`${x.k} × ${g.pack}er-Packung`};
const mon=d=>d?day(d.slice(0,10),{month:'short',year:'numeric'}):'';
const srcTxt=q=>q.src==='own'?`<b>${MARKETS[q.m][0]}</b>, dein Preis`:q.src==='data'?`<b>${MARKETS[q.m][0]}</b>, Preis von ${mon(q.d)}`:q.src==='any'?'dein Preis':'Preis geschätzt';
/* Was derselbe Korb in jedem einzelnen Markt kosten würde */
function compare(buy){const o=own();return Object.keys(MARKETS).map(m=>{let c=0,k=0;for(const x of buy){const q=priceAt(x.id,m,o);c+=x.k*q.p;if(q.m)k++}return {m,c,k}}).sort((a,b)=>a.c-b.c)}
function cmpBox(buy){if(!buy.length)return '';const l=compare(buy),mx=Math.max(...l.map(x=>x.c)),kn=buy.filter(x=>x.qt.m).length;return `<section class="box" style="margin-bottom:16px"><h2>Preisvergleich</h2><p style="margin:6px 0 12px">Dein Einkauf, wenn du alles in einem Markt holst. Tippe auf Märkte, um sie für diese Liste an- oder abzuwählen.</p>${l.map(x=>`<button class="cmp" data-a="lmkt" data-v="${x.m}" aria-pressed="${P.s.markets.includes(x.m)}"><b class="tick">${P.s.markets.includes(x.m)?'✓':''}</b><span><span class="row sp"><b>${MARKETS[x.m][0]}</b><b class="pr">${eur(x.c)}</b></span><span class="meter"><i style="width:${x.c/mx*100}%"></i></span><small class="dim">${x.k} von ${buy.length} Preisen belegt, Rest geschätzt</small></span></button>`).join('')}<p class="dim" style="margin-top:10px">Je weniger Preise belegt sind, desto ungenauer ist die Summe. In deiner Liste haben ${kn} von ${buy.length} Artikeln einen belegten Preis.${STAND?` Quelle: <a href="https://prices.openfoodfacts.org">Open Prices</a> von Open Food Facts (ODbL), abgerufen am ${day(STAND,{day:'numeric',month:'long'})}.`:''}</p></section>`}
function listView(){if(!P)return planView();const R=rows(),buy=R.filter(x=>x.g.a!==6&&!x.h),c=total(),done=buy.filter(x=>x.on),oi=vals('own');
 const line=x=>`<div class="it ${x.on?'on':''}">${btn('ck','chk',`<b>${x.on?'✓':''}</b>`,`data-v="${x.id}" role="checkbox" aria-checked="${x.on}" aria-label="${x.g.n}"`)}${btn('nm','ing',`${x.g.n}<small>${packTxt(x)}, gebraucht ${amt(x.id,x.need)}<br>${srcTxt(x.qt)}</small>`,`data-v="${x.id}"`)}<span class="pr">${eur(x.pr)}</span></div>`;
 return `<div class="top"><h1>Einkaufsliste</h1><div class="row sp" style="align-items:end"><p><span class="num big">${eur(c)}</span> von ${eur(P.s.budget)}</p><b>${done.length} von ${buy.length} im Wagen</b></div><div class="meter"><i style="width:${buy.length?done.length/buy.length*100:0}%"></i></div><p class="dim">Tippe auf einen Artikel, um Preise je Markt zu sehen oder einzutragen.</p><div class="chips">${chip('grp','0','Nach Regal',!byShop)}${chip('grp','1','Nach Markt',byShop)}</div></div>
 <div class="grid" style="align-items:start">${(byShop?[...P.s.markets.map(m=>[MARKETS[m][0],x=>x.qt.m===m]),['Egal in welchem Markt',x=>!x.qt.m]]:AISLES.map((a,i)=>[a,x=>x.g.a===i])).map(([a,fn])=>{const l=buy.filter(fn).sort((x,y)=>x.on-y.on||x.g.a-y.g.a||x.g.n.localeCompare(y.g.n,'de'));return l.length?`<section class="box ais"><h3 class="row sp">${a}${byShop?`<span class="pr">${eur(l.reduce((s,x)=>s+x.pr,0))}</span>`:''}</h3>${l.map(line).join('')}</section>`:''}).join('')}
 <section class="box ais"><h3>Eigene Artikel</h3>${oi.map(x=>`<div class="it ${x.v.on?'on':''}">${btn('ck','ownchk',`<b>${x.v.on?'✓':''}</b>`,`data-v="${esc(x.id)}" role="checkbox" aria-checked="${!!x.v.on}" aria-label="${esc(x.v.n)}"`)}<span class="nm">${esc(x.v.n)}</span>${btn('lnk','owndel','Löschen',`data-v="${esc(x.id)}"`)}</div>`).join('')}<form id="ownf" class="row" style="flex-wrap:nowrap;margin-top:8px"><input id="ownn" placeholder="z. B. Kaffee" aria-label="Eigener Artikel" maxlength="60" autocomplete="off"><button class="sec" style="min-height:48px">Dazu</button></form></section>
 ${R.some(x=>x.h)?`<section class="box ais"><h3>Haben wir schon</h3>${R.filter(x=>x.h).map(x=>`<div class="row sp"><span>${x.g.n}, ${amt(x.id,x.need)}</span>${btn('lnk','unhave','Doch kaufen',`data-v="${x.id}"`)}</div>`).join('')}</section>`:''}
 <section class="box ais"><h3>Im Vorrat prüfen</h3><p class="dim">Nicht im Betrag enthalten.</p><p style="margin-top:6px">${R.filter(x=>x.g.a===6).map(x=>x.g.n).sort((a,b)=>a.localeCompare(b,'de')).join(', ')}</p></section></div>
 <div style="margin-top:16px">${cmpBox(buy)}</div><div class="row">${btn('go','copy','Liste kopieren')}${done.length?btn('sec','unchk','Haken entfernen'):''}</div>`}

const recs=()=>{const t=q.trim().toLowerCase(),f=favs();return REC.filter(r=>(!t||r.n.toLowerCase().includes(t)||Object.keys(r.z).some(x=>ING[x].n.toLowerCase().includes(t)))&&(rf==='alle'||rf==='fav'&&f.includes(r.i)||rf==='fit'&&matches(r,S)||rf===r.k))};
const recGrid=()=>recs().map(r=>`<article class="meal">${btn('open','rec',`<h3>${r.n}</h3><span class="dim">${r.t} Min., ${r.nut.kcal} kcal</span><span class="dim">${CUISINE[r.k]}${r.vegan?', vegan':r.veg?', vegetarisch':''}${favs().includes(r.i)?', Favorit':''}</span>`,`data-v="${r.i}"`)}<div class="pic">${plate(r.i)}</div></article>`).join('')||'<p>Kein Rezept gefunden.</p>';
const recView=()=>`<div class="top"><h1>Rezepte</h1><input id="q" type="search" placeholder="Gericht oder Zutat suchen" aria-label="Rezepte durchsuchen" value="${esc(q)}"><div class="chips">${chip('rf','alle','Alle',rf==='alle')}${chip('rf','fit','Passt zu mir',rf==='fit')}${chip('rf','fav','Favoriten',rf==='fav')}${Object.entries(CUISINE).map(([k,v])=>chip('rf',k,v,rf===k)).join('')}</div></div><div class="grid" id="rg">${recGrid()}</div>`;

const NAV={wiz:'Start',plan:'Plan',liste:'Einkauf',rezepte:'Rezepte'};
function render(){const wz=view==='wiz';nav.hidden=wz&&!P;nav.innerHTML=Object.entries(NAV).map(([k,v])=>`<button data-a="nav" data-v="${k}" ${view===k?'aria-current="page"':''}>${v}</button>`).join('');
 app.innerHTML=({wiz:wizard,plan:planView,liste:listView,rezepte:recView})[view]()}
const go=v=>{view=v;render();scrollTo(0,0)};

/* Dialoge */
function show(h){dlg.innerHTML=h;if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
const close='<button class="sec" data-a="close">Schließen</button>';
function recipe(id,por){const r=RBY[id],ps=P?.s||S,p=por||ps.portions,f=favs().includes(id),my=mine(id,ps),e=p-1+my.x;
 show(`<div class="rh"><div><h2 style="font-size:30px">${r.n}</h2><p style="margin-top:8px">${r.t} Minuten${r.o?', Backofen':''}${r.m?', Pürierstab':''}</p></div>${plate(id)}</div><div class="rb">
 <div class="row">${btn('go','cook','Jetzt kochen',`data-v="${id}" data-p="${p}"`)}${btn('sec','fav',f?'Favorit entfernen':'Als Favorit',`data-v="${id}" data-p="${p}"`)}</div>
 <div class="nut"><div><b>${my.kcal}</b>kcal</div><div><b>${my.p} g</b>Eiweiß</div><div><b>${my.c} g</b>Kohlenh.</div><div><b>${my.f} g</b>Fett</div></div><p class="dim">${my.x!==1?`Deine Portion ist ${nf(my.x)}-mal so groß wie eine normale. Bei ${p} ${p===1?'Portion':'Portionen'} gehören ${Math.round(my.x/e*100)} % des Gerichts dir. Werte`:'Pro Portion,'} aus Durchschnittswerten berechnet.</p>
 <div><div class="row sp"><h3>Zutaten</h3><div class="row">${btn('sec','rp','−',`data-v="${id}" data-p="${Math.max(1,p-1)}" aria-label="Eine Portion weniger"`)}<b>${p} ${p===1?'Portion':'Portionen'}</b>${btn('sec','rp','+',`data-v="${id}" data-p="${Math.min(12,p+1)}" aria-label="Eine Portion mehr"`)}</div></div>
 <table style="margin-top:8px">${Object.entries(r.z).map(([x,v])=>`<tr><td>${ING[x].n}</td><td>${amt(x,v*e/2)}</td></tr>`).join('')}</table></div>
 <div><h3 style="margin-bottom:10px">Zubereitung</h3><ol>${r.s.map(x=>`<li>${x}</li>`).join('')}</ol></div>
 ${r.al.length?`<p class="dim">Enthält typischerweise: ${r.al.map(a=>ALLERG[a]).join(', ')}.</p>`:''}${close}</div>`)}
function cookView(){const r=RBY[cook.id],s=r.s[cook.n],m=[...s.matchAll(/(?:(\d+) bis )?(\d+) Minuten/g)].map(x=>+x[2]);
 show(`<div class="cook"><div style="display:grid;gap:14px"><div class="row sp"><b>${r.n}</b>${btn('sec','rec','Zum Rezept',`data-v="${r.i}" data-p="${cook.p}"`)}</div><div class="prog" role="img" aria-label="Schritt ${cook.n+1} von ${r.s.length}">${r.s.map((_,i)=>`<i class="${i<=cook.n?'on':''}"></i>`).join('')}</div><p class="st">${s}</p></div>
 <div style="display:grid;gap:16px"><p id="tm" class="num big" aria-live="off"></p><div class="row">${[...new Set(m)].map(x=>btn('sec','timer',`Timer ${x} Min.`,`data-v="${x}"`)).join('')}</div>
 <div class="row">${cook.n?btn('sec','cs','Zurück','data-v="-1"'):''}${cook.n<r.s.length-1?btn('go','cs','Nächster Schritt','data-v="1"'):btn('go','close','Fertig, guten Appetit')}</div></div></div>`);showT()}
function showT(){const e=$('#tm');if(!e||!cook)return;if(!cook.end){e.textContent='';return}const l=Math.ceil((cook.end-Date.now())/1000);if(l<=0){e.textContent='Zeit ist um';clearInterval(tick);return}e.textContent=(l/60|0)+':'+String(l%60).padStart(2,'0')}
function swap(i){const x=P.slots[i],ids=pids({slots:P.slots.filter((_,j)=>j!==i)}),o=own(),now=total(),f=favs();
 const alt=REC.filter(r=>matches(r,P.s)&&!P.slots.some(y=>y.id===r.i)).map(r=>({r,d:cost([...ids,r.i],P.s,P.have,o)-now,s:taste(r,P.s,P.have,f)})).sort((a,b)=>(b.s-b.d*.8-(now+b.d>P.s.budget?20:0))-(a.s-a.d*.8-(now+a.d>P.s.budget?20:0))).slice(0,12);
 show(`<div class="rb"><h2>${x.id?RBY[x.id].n+' tauschen':'Gericht wählen'}</h2><p class="dim">Der Betrag zeigt, wie sich dein Einkauf ändert.</p><div>${alt.map(a=>`<button class="alt" data-a="swapto" data-v="${i}" data-p="${a.r.i}"><span>${plate(a.r.i)}</span><span><b>${a.r.n}</b><br><span class="dim">${a.r.t} Min., ${mine(a.r.i,P.s).kcal} kcal, ${mine(a.r.i,P.s).p} g Eiweiß${now+a.d>P.s.budget+.004?', über Budget':''}</span></span><b class="pr">${a.d>=.005?'+':''}${eur(Math.abs(a.d)<.005?0:a.d)}</b></button>`).join('')||'<p>Kein weiteres Rezept passt zu deinen Vorgaben.</p>'}</div>${close}</div>`)}
function ingSheet(id){const x=rows().find(y=>y.id===id);if(!x)return;const o=own(),l=Object.keys(MARKETS).map(m=>({...priceAt(id,m,o),mk:m})),kn=l.filter(q=>q.m).sort((a,b)=>a.p-b.p),any=o.any[id];
 show(`<div class="rb"><h2>${x.g.n}</h2><p>Für ${[...new Set(pids(P).filter(i=>id in RBY[i].z).map(i=>RBY[i].n))].join(', ')}.</p>
 <div><h3>Bekannte Preise${x.g.pack>1?` für ${amt(id,x.g.pack)}`:''}</h3>${kn.length?`<table style="margin-top:8px">${kn.map(q=>`<tr><td><b>${MARKETS[q.m][0]}</b><br><span class="dim">${q.src==='own'?'von dir eingetragen':`${esc(q.n||'lose Ware')}, ${mon(q.d)}`}</span></td><td>${eur(q.p)}${q.src==='own'?'<br>'+btn('lnk','prdel','Löschen',`data-v="${q.m}.${id}"`):''}</td></tr>`).join('')}</table>`:`<p class="dim">Noch kein belegter Preis. Geschätzt: ${eur(x.qt.p)}.</p>`}${any!=null?`<p class="row">Früher eingetragen: ${eur(any)} ${btn('lnk','prdel','Löschen',`data-v="any.${id}"`)}</p>`:''}</div>
 <form id="pf" data-v="${id}"><h3>Preis eintragen</h3><div class="flds" style="margin-top:8px"><select id="pm" aria-label="Markt">${Object.entries(MARKETS).map(([k,v])=>`<option value="${k}" ${P.s.markets[0]===k?'selected':''}>${v[0]}</option>`).join('')}</select><input id="pp" inputmode="decimal" placeholder="${x.qt.p.toFixed(2).replace('.',',')}" aria-label="Preis in Euro"></div><button class="go" style="margin-top:10px">Speichern</button></form>
 <div class="row">${btn('sec','have','Haben wir schon',`data-v="${id}"`)}${close}</div></div>`)}

function create(){touched=true;const {scope,days,have,...s}=structuredClone(W);
 const slots=[...days].sort().flatMap(d=>s.lunch?[{d,lunch:true},{d}]:[{d}]);
 const ids=makePlan(slots,s,{have,own:own(),favs:favs(),avoid:P?pids(P):[]});if(!ids)return;
 if(P){H[P.id]=P;put('plans/'+P.id,P)}S=s;saveS();
 P={id:uid(),at:Date.now(),s,have,slots:slots.map((x,i)=>({...x,id:ids[i]}))};saveP();W=null;go('plan')}

const A={
 nav:v=>{if(v==='wiz'){if(view==='wiz'){step=0;return go('wiz')}return A.new()}if(view==='wiz'){W=null;touched=false}go(v)},jump:v=>{step=+v;go('wiz')},new:()=>{touched=true;startW(P&&P.slots.length&&P.slots[0].d>dates('this').at(-1)?'next':'this');go('wiz')},list:()=>go('liste'),
 bud:v=>{W.budget=Math.min(999,Math.max(5,W.budget+ +v));$('#budget').value=W.budget;$('#per').textContent=perTxt()},
 scope:v=>{W.scope=v;W.days=dates(v);render()},day:v=>{W.days=toggle(W.days,v);render()},lunch:v=>{W.lunch=v==='1';render()},por:v=>{W.portions=+v;render()},mkt:v=>{const n=toggle(W.markets,v);if(!n.length)return toast('Mindestens ein Markt muss bleiben.');W.markets=n;render()},lmkt:v=>{const n=toggle(P.s.markets,v);if(!n.length)return toast('Mindestens ein Markt muss bleiben.');P.s.markets=n;S={...S,markets:n};saveS();saveP();render()},grp:v=>{byShop=v==='1';render()},pon:v=>{W.prof.on=v==='1';render()},share:v=>{W.prof.share=+v;render()},mkset:()=>{const g=W.prof;g.kcal=(g.p||0)*4+(g.c||0)*4+(g.f||0)*9;render()},
 diet:v=>{W.diet=v;render()},pork:()=>{W.noPork=!W.noPork;render()},alg:v=>{W.allergies=toggle(W.allergies,v);render()},cui:v=>{W.cuisines=toggle(W.cuisines,v);render()},goal:v=>{W.goals=toggle(W.goals,v);render()},time:v=>{W.maxTime=+v;render()},oven:()=>{W.oven=!W.oven;render()},blend:()=>{W.blender=!W.blender;render()},
 dis:v=>{W.dislikes=toggle(W.dislikes,v);qd='';render()},have:v=>{if(view==='wiz'){W.have=toggle(W.have,v);qh='';render()}else{P.have=[...new Set([...P.have,v])];saveP();dlg.close();render()}},unhave:v=>{P.have=P.have.filter(x=>x!==v);saveP();render()},
 back:()=>{if(step){step--;go('wiz')}else{W=null;touched=false;go('plan')}},next:()=>{if(badProf())return toast('Bitte ein Ziel ab 1.200 kcal eintragen.');step++;go('wiz')},make:()=>{if(badProf()){step=0;go('wiz');return toast('Bitte ein Ziel ab 1.200 kcal eintragen.')}create()},
 mix:()=>{const act=P.slots.filter(x=>x.id),ids=makePlan(act,P.s,{have:P.have,own:own(),favs:favs(),avoid:pids(P)});if(!ids)return toast('Kein passendes Rezept.');act.forEach((x,i)=>x.id=ids[i]);saveP();render();toast('Neu gemischt.')},
 lock:v=>{const x=P.slots[v];x.lock=!x.lock;saveP();render()},drop:v=>{const x=P.slots[v];x.id=null;x.lock=false;saveP();render()},swap:v=>swap(+v),swapto:(v,p)=>{P.slots[v].id=p;P.slots[v].lock=true;saveP();dlg.close();render()},
 again:v=>{const h=H[v];if(!h)return;touched=true;const ids=pids(h),ds=dates('this').length>=Math.ceil(ids.length/(h.s.lunch?2:1))?dates('this'):dates('next');const sl=ds.flatMap(d=>h.s.lunch?[{d,lunch:true},{d}]:[{d}]).slice(0,ids.length).map((x,i)=>({...x,id:ids[i]}));H[P.id]=P;put('plans/'+P.id,P);P={id:uid(),at:Date.now(),s:structuredClone(h.s),have:[],slots:sl};saveP();go('plan')},
 rec:(v,p)=>{cook=null;clearInterval(tick);recipe(v,+p)},rp:(v,p)=>recipe(v,+p),fav:(v,p)=>{setI('fav',v,favs().includes(v)?null:1);recipe(v,+p);render()},
 cook:(v,p)=>{cook={id:v,n:0,p};cookView()},cs:v=>{cook.n+= +v;cookView()},timer:v=>{cook.end=Date.now()+v*6e4;clearInterval(tick);tick=setInterval(showT,500);showT()},close:()=>dlg.close(),
 chk:v=>{setI('chk',v,I['chk-'+v]?.v===P.id?null:P.id);render()},unchk:()=>{for(const x of vals('chk'))setI('chk',x.id,null);render()},ing:v=>ingSheet(v),prdel:v=>{const [m,id]=v.split('.');setI(m==='any'?'price':'mp',m==='any'?id:v,null);render();ingSheet(id)},
 ownchk:v=>{const x=I['own-'+v];setI('own',v,{...x.v,on:!x.v.on});render()},owndel:v=>{setI('own',v,null);render()},
 rf:v=>{rf=v;render()},
 copy:async()=>{const b=rows().filter(x=>x.g.a!==6&&!x.h);const t=AISLES.map((a,i)=>{const l=b.filter(x=>x.g.a===i);return l.length?a+'\n'+l.map(x=>`- ${x.g.n}: ${packTxt(x)}`).join('\n'):''}).filter(Boolean).concat(vals('own').length?['Außerdem\n'+vals('own').map(x=>'- '+x.v.n).join('\n')]:[]).join('\n\n');try{await navigator.clipboard.writeText(t);toast('Liste kopiert.')}catch{toast('Kopieren wurde vom Browser blockiert.')}}
};
document.addEventListener('click',e=>{if(e.target===dlg)return dlg.close();const b=e.target.closest('[data-a]');if(!b||b.disabled)return;if(view==='wiz')touched=true;const {a,v,p}=b.dataset,pk=b.closest('.pick')?.scrollTop;A[a]?.(v,p);
 if(!dlg.open&&v!=null){const n=app.querySelector(`[data-a="${a}"][data-v="${CSS.escape(v)}"]`);if(n){if(pk!=null&&n.closest('.pick'))n.closest('.pick').scrollTop=pk;n.focus({preventScroll:true})}}});
document.addEventListener('input',e=>{const t=e.target,v=t.value;if(view==='wiz')touched=true;
 if(t.id==='budget'){const n=parseInt(v.replace(/\D/g,''))||0;W.budget=Math.min(999,n);$('#per').textContent=perTxt()}
 if(t.id.startsWith('k_')){W.prof[t.id.slice(2)]=Math.min(9999,parseInt(v.replace(/\D/g,''))||0);$('#mk').innerHTML=macroTxt();$('#tg').textContent=tgTxt()}
 if(t.id==='qd'){qd=v;$('#ld').innerHTML=pickList('dis',W.dislikes,qd)}if(t.id==='qh'){qh=v;$('#lh').innerHTML=pickList('have',W.have,qh)}
 if(t.id==='q'){q=v;$('#rg').innerHTML=recGrid()}});
document.addEventListener('change',e=>{if(e.target.id==='budget'){W.budget=Math.max(5,W.budget);e.target.value=W.budget;$('#per').textContent=perTxt()}});
document.addEventListener('submit',e=>{e.preventDefault();if(e.target.id==='ownf'){const n=$('#ownn').value.trim();if(n){setI('own',uid(),{n,on:false});render();$('#ownn').focus()}}
 if(e.target.id==='pf'){const n=parseFloat($('#pp').value.replace(',','.'));if(!(n>=0&&n<1000))return toast('Bitte einen Preis wie 1,99 eingeben.');const id=e.target.dataset.v;setI('mp',$('#pm').value+'.'+id,Math.round(n*100)/100);render();ingSheet(id);toast('Preis gespeichert.')}});
dlg.addEventListener('close',()=>{clearInterval(tick);cook=null});

function start(d){try{const l=JSON.parse(localStorage.getItem('wochentopf')||'null');if(l){S=fix(l.S);P=okPlan(l.P);I=l.I||{};H=Object.fromEntries(Object.entries(l.H||{}).map(([k,v])=>[k,okPlan(v)]).filter(x=>x[1]))}}catch{}
 view=P?'plan':'wiz';if(d?.view){view=d.view;if(d.W){W=d.W;step=d.step|0;touched=true}}render();connect();loadPrices()}
/* preise.json erneuert der GitHub-Workflow zweimal pro Woche */
async function loadPrices(){try{const r=await fetch('preise.json');if(!r.ok)return;const j=await r.json();const d={};for(const id in j.p)if(ING[id])for(const m in j.p[id]){const x=j.p[id][m];if(MARKETS[m]&&x[0]>0&&/^\d{4}-\d\d-\d\d/.test(x[1]))(d[id]??={})[m]=[+x[0],String(x[1]),String(x[2]||'')]}DATA=d;STAND=/^\d{4}-\d\d-\d\d$/.test(j.stand)?j.stand:'';refresh()}catch{}}
window.claude?.hot?.snapshot?.(()=>({view,W,step}));
if(window.claude?.hot?.ready)window.claude.hot.ready(start);else start(window.claude?.hot?.data);
}
