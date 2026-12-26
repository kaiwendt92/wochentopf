// Reine Planungslogik, ohne Oberfläche
// Märkte: Name und Faktor auf den Richtpreis, falls es kein Angebot gibt
const MARKETS={aldisued:['Aldi Süd',1],lidl:['Lidl',1],netto:['Netto',1.03],penny:['Penny',1.03],norma:['Norma',1],kaufland:['Kaufland',1.05],rewe:['Rewe',1.12],edeka:['Edeka',1.15],bio:['Bio-Markt',1.7]};
const r2=v=>Math.round(v*100)/100;
/* X = {any:{zutat:preis}, mine:{'markt.zutat':preis}, data:{zutat:{markt:[preis]}}, off:{zutat:[{m,p,size,...}]}} */
// Alles, was für eine Zutat in den gewählten Märkten infrage kommt; size = Packungsgröße in Gramm
function prep(id,s,X={}){if(X.tab)return X.tab[id];const g=ING[id],own=g.pack*g.g;if(X.any?.[id]!=null)return {est:X.any[id],src:'any',l:[]};
 const l=(X.off?.[id]||[]).filter(o=>s.markets.includes(o.m));for(const m of s.markets){const p=X.mine?.[m+'.'+id];if(p!=null)l.push({m,p,size:own,src:'own'})}
 return {est:Math.min(...s.markets.map(m=>{const e=g.price*MARKETS[m][1],d=X.data?.[id]?.[m==='aldisued'?'aldi':m]?.[0];return r2(d&&d<e*1.3?d:e)})),src:'est',l}}
// Günstigster Weg, die Menge zu kaufen: Angebot, eigener Preis oder Richtpreis ohne Marktangabe
function buy(id,need,s,X){const g=ING[id],t=prep(id,s,X),k0=Math.ceil(need/g.pack-1e-6);let b={k:k0,p:t.est,total:r2(k0*t.est),src:t.src},c=null;
 for(const o of t.l){const k=Math.max(1,Math.ceil(need*g.g/o.size-.05)),x={k,p:o.p,total:r2(k*o.p),src:o.src||'off',m:o.m,o};if(!c||x.total<c.total||x.total===c.total&&o.size>c.o.size)c=x}
 return c&&(c.src==='own'||c.total<=b.total*1.1)?c:b}
/* Kalorien und Makros hängen zusammen: Eiweiß, Kohlenhydrate, Fett in Prozent der Kalorien. „Ausgewogen“ folgt den DGE-Richtwerten,
   „Eiweißreich“ nimmt ein Fünftel der Kohlenhydrate und gibt es dem Eiweiß. Alles andere ist die eigene Verteilung. */
const MAKRO={aus:['Ausgewogen',20,50,30],ei:['Eiweißreich',30,40,30]};
const kcalAus=g=>(g.p||0)*4+(g.c||0)*4+(g.f||0)*9;
const anteile=g=>{const k=kcalAus(g);return k?[g.p*4/k*100||0,g.c*4/k*100||0,g.f*9/k*100||0]:MAKRO.aus.slice(1)};
// feld: v (Verteilung), kcal oder ein Makro. eigen: Verteilung vor dem Tippen, damit Zwischenstände sie nicht verzerren
function zielSetzen(g,feld,wert,eigen){
 g[feld]=wert;
 if('pcf'.includes(feld)){g.v='eig';g.kcal=kcalAus(g);return g}
 const a=MAKRO[g.v]?.slice(1)||(feld==='kcal'?eigen||anteile(g):null);
 if(a&&g.kcal>=500){g.p=Math.round(g.kcal*a[0]/400);g.c=Math.round(g.kcal*a[1]/400);g.f=Math.round(g.kcal*a[2]/900)}
 return g}
/* Profil: Tagesziele, davon entfällt share % auf die geplanten Mahlzeiten */
function target(s){const g=s.prof;if(!g?.on||!g.kcal)return null;const k=g.share/100/(s.lunch?2:1),t={kcal:g.kcal*k};for(const m of ['p','c','f'])if(g[m])t[m]=g[m]*k;return t}
// Größe der eigenen Portion, damit die Kalorien passen
function portion(id,s){const t=target(s);return t?Math.min(1.6,Math.max(.6,Math.round(t.kcal/RBY[id].nut.kcal*10)/10)):1}
/* Kinder essen kleinere Portionen: grob der Energiebedarf des Alters im Verhältnis zu Erwachsenen (DGE-Richtwerte).
   Unter 1 Jahr keine Portion, die Rezepte enthalten Salz und teils Honig. */
const ALTER={baby:['Unter 1 Jahr',0],klein:['1 bis 3 Jahre',.45],vorschule:['4 bis 6 Jahre',.6],schule:['7 bis 9 Jahre',.75],gross:['10 bis 12 Jahre',.9],jugend:['Ab 13 Jahren',1]};
const kinderZahl=s=>Object.keys(ALTER).reduce((n,k)=>n+(k==='baby'?0:s.kinder?.[k]||0),0);
// Normale Portionen je Gericht, Kinder anteilig
const esser=s=>r2(s.portions+Object.keys(ALTER).reduce((n,k)=>n+(s.kinder?.[k]||0)*ALTER[k][1],0));
// Haushalt: s.mengen = {n,kcal} fasst alle zusammen, die nach ihrem Ziel einkaufen. Alle anderen zählen als normale Portion.
const eaters=(id,s)=>{const m=s.mengen;if(!m?.n)return esser(s)-1+portion(id,s);const k=Math.min(m.n,s.portions);return r2(esser(s)-k+k*Math.min(1.6,Math.max(.6,m.kcal/m.n/(s.lunch?2:1)/RBY[id].nut.kcal)))};
// Abweichung vom Ziel, 0 = Treffer
function miss(id,s){const t=target(s);if(!t)return 0;const f=portion(id,s),n=RBY[id].nut;let v=2*Math.abs(n.kcal*f/t.kcal-1);for(const m of ['p','c','f'])if(t[m]){const d=n[m]*f/t[m]-1;v+=m==='p'?(d>0?d*.3:-1.5*d):Math.abs(d)}return v}
// Allergien und Ernährungsform gelten immer, auch für festgehaltene und frühere Gerichte
function safe(r,s){
 if(s.diet==='vegan'&&!r.vegan)return false;
 if(s.diet==='veggie'&&!r.veg)return false;
 if(s.diet==='fisch'&&(r.kinds.has('m')||r.kinds.has('s')))return false;
 if(s.noPork&&r.kinds.has('s'))return false;
 return !s.allergies.some(a=>r.al.includes(a)||a.startsWith('z_')&&allergieZutaten(a).some(z=>Object.hasOwn(r.z,z)))}
function matches(r,s){
 if(!safe(r,s))return false;
 if(s.dislikes.some(d=>Object.hasOwn(r.z,d)))return false;
 if(s.maxTime&&r.t>s.maxTime)return false;
 if(r.o&&!s.oven)return false;
 if(r.m&&!s.blender)return false;
 return true}
// Bedarf aller Gerichte: {zutat: menge}
function needs(ids,s){const n={};for(const i of ids){const r=RBY[i];if(r){const e=eaters(i,s);for(const x in r.z)n[x]=(n[x]||0)+r.z[x]*e/2}}return n}
// Was angebrochen schnell verdirbt. Zwiebeln, Kartoffeln, Trockenware, Tiefkühlware und Hartkäse halten sich.
const FRESH=new Set('tomatendose passata kokosmilch mais kichererbsen kidney schwarzebohnen weissebohnen pesto paprika zucchini aubergine brokkoli blumenkohl champignons kirschtomaten gurke romana lauch spitzkohl hokkaido fruehlingszwiebel petersilie koriander avocado fladenbrot burger sahne schmand joghurt sojajoghurt hafersahne magerquark huettenkaese feta mozzarella halloumi tofu raeuchertofu veganhack haehnchen putenbrust rinderhack gemischteshack speck bratwurst schnitzel gulasch gnocchi spaetzle'.split(' '));
// Korb: Kosten, Wert der verderblichen Reste, genutzte Angebote und ihre Ersparnis
function basket(ids,s,have=[],X={}){const n=needs(ids,s),r={c:0,w:0,left:[],deals:0,save:0};for(const id in n){const g=ING[id];if(g.a===6||have.includes(id))continue;const q=buy(id,n[id],s,X);r.c+=q.total;
 if(q.src==='off'){r.deals++;r.save+=Math.max(0,Math.ceil(n[id]/g.pack-1e-6)*prep(id,s,X).est-q.total)}
 if(FRESH.has(id)){const got=q.k*(q.o?q.o.size/g.g:g.pack),rest=got-n[id],v=q.total*rest/got;if(rest>0){r.w+=v;if(rest/got>=.15||v>=.8)r.left.push({id,rest,v,share:rest/(got/q.k)})}}}
 r.c=r2(r.c);r.left.sort((a,b)=>b.v-a.v);return r}
// Kassensumme: ganze Packungen, ohne Vorrat und Vorhandenes
function cost(ids,s,have=[],X={}){const n=needs(ids,s);let c=0;for(const x in n)if(ING[x].a!==6&&!have.includes(x))c+=buy(x,n[x],s,X).total;return r2(c)}
function taste(r,s,have,favs){let v=0;
 if(s.cuisines.includes(r.k))v+=5;
 if(s.goals.includes('schnell'))v+=r.t<=20?4:r.t<=30?2:-2;
 if(s.goals.includes('protein'))v+=(r.nut.p-25)/5;
 if(s.goals.includes('leicht'))v+=(650-r.nut.kcal)/60;
 if(s.goals.includes('fleischarm')&&r.veg)v+=3;
 if(favs.includes(r.i))v+=3;
 v+=2.5*have.filter(h=>Object.hasOwn(r.z,h)&&ING[h].a!==6).length;
 return v-14*miss(r.i,s)}
/* Reste vom Vortag: slot.rest heißt, es gibt noch einmal das Gericht der gleichen Mahlzeit vom Tag davor.
   Ergebnis je Slot: Nummer des Slots, für den gekocht wird. Ohne passenden Vortag ist das der Slot selbst. */
const folgetag=(a,b)=>{if(!a||!b)return true;const [y,m,d]=a.split('-'),t=new Date(Date.UTC(+y,m-1,+d+1));return t.toISOString().slice(0,10)===b};
function kochslots(slots){const v=[];slots.forEach((x,i)=>{v[i]=i;if(!x.rest)return;for(let j=i-1;j>=0;j--)if(!!slots[j].lunch===!!x.lunch){if(v[j]===j&&folgetag(slots[j].d,x.d))v[i]=j;break}});return v}
// Tage (sortiert) so aufteilen, dass n davon Restetage sind, möglichst gleichmäßig verteilt
function restetage(days,n){const r=new Set,frei=i=>i>0&&!r.has(days[i])&&!r.has(days[i-1])&&!r.has(days[i+1])&&folgetag(days[i-1],days[i]);
 for(let k=0;k<n;k++){const ziel=Math.round((k+1)*days.length/n)-1;for(let w=0;w<days.length;w++){const i=[ziel-w,ziel+w].find(frei);if(i!=null){r.add(days[i]);break}}}
 // Ungünstig verteilt: der Reihe nach auffüllen
 if(r.size<n){r.clear();for(let i=1;i<days.length&&r.size<n;i++)if(frei(i))r.add(days[i])}
 return r}
const maxReste=days=>restetage(days,days.length).size;
// slots: [{id?,lock?,lunch?,rest?}] -> Liste mit Rezept-IDs, die unter das Budget passt, wenn das möglich ist
function makePlan(slots,s,{have=[],own={},favs=[],gern=[],nie=[],avoid=[],rnd=Math.random}={}){
 const alle=REC.filter(r=>matches(r,s)).map(r=>r.i);let cand=alle.filter(i=>!nie.includes(i));if(!cand.length)cand=alle;if(!cand.length)return null;
 const auf=cand.filter(i=>RBY[i].auf),vor=kochslots(slots),doppelt=new Set(vor.filter((x,i)=>x!==i)),koch=vor.flatMap((x,i)=>x===i?[i]:[]);
 own={...own,tab:null};own.tab=Object.fromEntries(Object.keys(ING).map(id=>[id,prep(id,s,own)]));
 const base={};for(const r of REC)base[r.i]=taste(r,s,have,favs)+(gern.includes(r.i)?4:0)+rnd()*4-(avoid.includes(r.i)?6:0);
 const fixed=slots.map(x=>x.lock&&x.id&&safe(RBY[x.id],s)?x.id:null),free=koch.filter(i=>!fixed[i]);
 const voll=a=>a.map((_,i)=>a[vor[i]]);
 const score=a=>{let v=0,q=null;const seen={};a.forEach((id,i)=>{v+=base[id];const r=RBY[id];if(vor[i]!==i)return;
   if(slots[i].lunch)v+=r.t<=25?1.5:-2;
   if(seen[id])v-=14;seen[id]=1;
   if(q){if(q.k===r.k)v-=1.5;if(q.main===r.main)v-=3}q=r});
  const k=basket(a,s,have,own),c=k.c,D=[0,1,3][s.deal??1];return v+D*(k.deals*1.2+k.save*.1)-k.w*1.2-c*[.2,.3,.7][s.deal??1]-(c>s.budget?20+(c-s.budget)*40:0)};
 const pick=i=>{const l=doppelt.has(i)&&auf.length?auf:cand;return l[rnd()*l.length|0]};let best=null,bs=-1/0;
 for(let run=0;run<6;run++){let a=voll(slots.map((_,i)=>fixed[i]||pick(i))),cur=score(a);
  if(cur>bs){best=[...a];bs=cur}
  if(!free.length)break;
  const N=1400;for(let k=0;k<N;k++){const T=9*(1-k/N)+.05;let b=[...a];const i=free[rnd()*free.length|0];
   if(free.length>1&&rnd()<.2){const j=free[rnd()*free.length|0];if(doppelt.has(i)===doppelt.has(j))[b[i],b[j]]=[b[j],b[i]];else b[i]=pick(i)}else b[i]=pick(i);
   b=voll(b);const v=score(b);if(v>cur||rnd()<Math.exp((v-cur)/T)){a=b;cur=v;if(v>bs){best=[...b];bs=v}}}}
 return best}
if(typeof module!=='undefined')Object.assign(globalThis,{ALTER,esser,kinderZahl,kochslots,restetage,zielSetzen,safe,matches,needs,cost,basket,makePlan,buy,prep,MARKETS,target,portion,eaters,miss});
