// Reine Planungslogik, ohne Oberfläche
// Märkte: Name und Faktor auf den Richtpreis, falls es kein Angebot gibt
const MARKETS={aldisued:['Aldi Süd',1],lidl:['Lidl',1],netto:['Netto',1.03],penny:['Penny',1.03],norma:['Norma',1],kaufland:['Kaufland',1.05],rewe:['Rewe',1.12],edeka:['Edeka',1.15],bio:['Bio-Markt',1.7]};
/* Eigene Filiale je Markt: Name und, wenn es eine gibt, die Adresse ihrer Angebotsseite. Nur echte Adressen des Marktes, sonst könnte
   jemand im Haushalt den anderen einen fremden Link unterschieben. */
const MARKT_WEB={aldisued:'aldi-sued.de',lidl:'lidl.de',netto:'netto-online.de',penny:'penny.de',norma:'norma-online.de',kaufland:'kaufland.de',rewe:'rewe.de',edeka:'edeka.de'};
function filialLink(m,u){if(!Object.hasOwn(MARKT_WEB,m)||typeof u!=='string'||u.length>400)return '';
 const x=/^(?:https?:\/\/)?((?:[a-z0-9-]+\.)*[a-z0-9-]+)(\/[\w\-./~%+=&?,;:!()]*)?(?:#.*)?$/i.exec(u.trim());if(!x)return '';const h=x[1].toLowerCase(),d=MARKT_WEB[m];
 return h===d||h.endsWith('.'+d)?'https://'+h+(x[2]||'/'):''}
const filialenOk=o=>{const r={};if(o&&typeof o==='object'&&!Array.isArray(o))for(const m in MARKT_WEB){const x=Object.hasOwn(o,m)&&o[m];if(!x||typeof x!=='object')continue;
 const n=typeof x.n==='string'?x.n.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,60):'',u=filialLink(m,x.u);if(n||u)r[m]={...(n?{n}:{}),...(u?{u}:{})}}return r};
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
/* Mahlzeiten: s.mz = {f,m,a} enthält nur geplante. Je Mahlzeit: p = Erwachsene, die mitessen (fehlt = alle), k:false = ohne Kinder,
   kalt:true = kalte Gerichte. Ältere Stände kennen nur lunch (mittags und abends). Ein Slot trägt frueh, lunch oder nichts (abends). */
const MZ={f:'Frühstück',m:'Mittagessen',a:'Abendessen'};
const mzOk=s=>{const r={},q=s?.mz&&typeof s.mz==='object'&&!Array.isArray(s.mz)?s.mz:s?.lunch?{m:{},a:{}}:{a:{}};for(const k in MZ){const x=Object.hasOwn(q,k)&&q[k];if(!x||typeof x!=='object')continue;r[k]={};if(x.p>=1&&x.p<=12)r[k].p=Math.round(x.p);if(x.k===false)r[k].k=false;if(k!=='f'&&x.kalt===true)r[k].kalt=true}return Object.keys(r).length?r:{a:{}}};
const mzVon=x=>x.frueh?'f':x.lunch?'m':'a',mzFlag=k=>k==='f'?{frueh:true}:k==='m'?{lunch:true}:{};
const mzSort=(a,b)=>(a.d||'').localeCompare(b.d||'')||'fma'.indexOf(mzVon(a))-'fma'.indexOf(mzVon(b));
const geplant=s=>s.mz||(s.lunch?{m:{},a:{}}:{a:{}});
// Welche Gerichte passen auf den Platz: fr Frühstück, ka kalt, wa warm
const artVon=(s,k)=>k==='f'?'fr':geplant(s)[k]?.kalt?'ka':'wa';
// Einstellungen für eine Mahlzeit: nur wer dann mitisst
function beiMz(s,k){const x=geplant(s)[k];return x&&(x.p||x.k===false)?{...s,portions:Math.min(x.p||s.portions,s.portions),kinder:x.k===false?{}:s.kinder}:s}
/* Anteil am Tag: Frühstück ein Viertel, Mittag und Abend 35 und 30 %. Gibt es nur eine Hauptmahlzeit, bekommt sie 40 %. Der Rest bleibt für alles andere. */
function tagesteil(s,k='a'){const g=geplant(s);return k==='f'?.25:g.m&&g.a?k==='m'?.35:.3:.4}
function target(s,mz){const g=s.prof;if(!g?.on||!g.kcal)return null;const k=tagesteil(s,mz),t={kcal:g.kcal*k};for(const m of ['p','c','f'])if(g[m])t[m]=g[m]*k;return t}
// Größe der eigenen Portion, damit die Kalorien passen
function portion(id,s,k){const t=target(s,k);return t?Math.min(1.6,Math.max(.6,Math.round(t.kcal/RBY[id].nut.kcal*10)/10)):1}
/* Kinder essen kleinere Portionen: grob der Energiebedarf des Alters im Verhältnis zu Erwachsenen (DGE-Richtwerte).
   Unter 1 Jahr keine Portion, die Rezepte enthalten Salz und teils Honig. */
const ALTER={baby:['Unter 1 Jahr',0],klein:['1 bis 3 Jahre',.45],vorschule:['4 bis 6 Jahre',.6],schule:['7 bis 9 Jahre',.75],gross:['10 bis 12 Jahre',.9],jugend:['Ab 13 Jahren',1]};
const kinderZahl=s=>Object.keys(ALTER).reduce((n,k)=>n+(k==='baby'?0:s.kinder?.[k]||0),0);
// Normale Portionen je Gericht, Kinder anteilig
const esser=s=>r2(s.portions+Object.keys(ALTER).reduce((n,k)=>n+(s.kinder?.[k]||0)*ALTER[k][1],0));
// Haushalt: s.mengen = {n,tag} (Anzahl, Summe der Tageskalorien) fasst alle zusammen, die nach ihrem Ziel einkaufen. Alle anderen zählen als normale Portion.
const eaters=(id,s0,mz)=>{const s=beiMz(s0,mz),m=s.mengen;if(!m?.n)return esser(s)-1+portion(id,s,mz);const k=Math.min(m.n,s.portions);return r2(esser(s)-k+k*Math.min(1.6,Math.max(.6,m.tag/m.n*tagesteil(s,mz)/RBY[id].nut.kcal)))};
// Abweichung vom Ziel, 0 = Treffer
function miss(id,s,k){const t=target(s,k);if(!t)return 0;const f=portion(id,s,k),n=RBY[id].nut;let v=2*Math.abs(n.kcal*f/t.kcal-1);for(const m of ['p','c','f'])if(t[m]){const d=n[m]*f/t[m]-1;v+=m==='p'?(d>0?d*.3:-1.5*d):Math.abs(d)}return v}
/* Geräte: Airfryer oder Thermomix ersetzen Ofen und Pürierstab, wenn es für das Gericht eine Anleitung gibt */
const mitGeraet=(r,s,g)=>!!s.geraete?.includes(g)&&Object.hasOwn(GERAET[g],r.i);
// Kürzeste Zubereitung mit dem, was in der Küche steht
const zeit=(r,s)=>Math.min(...[r.o&&!s.oven||r.m&&!s.blender&&!s.geraete?.includes('tm')?1e3:r.t,...Object.keys(GERAET).filter(g=>mitGeraet(r,s,g)).map(g=>GERAET[g][r.i][0])]);
// Allergien und Ernährungsform gelten immer, auch für festgehaltene und frühere Gerichte
function safe(r,s){
 if(r.defekt)return false;
 if(s.diet==='vegan'&&!r.vegan)return false;
 if(s.diet==='veggie'&&!r.veg)return false;
 if(s.diet==='fisch'&&(r.kinds.has('m')||r.kinds.has('s')))return false;
 if(s.noPork&&r.kinds.has('s'))return false;
 return !s.allergies.some(a=>r.al.includes(a)||a.startsWith('z_')&&allergieZutaten(a).some(z=>Object.hasOwn(r.z,z))||r.eigen&&a.startsWith('z_')&&Object.keys(r.z).some(x=>ING[x].eigen&&!eigenMeidet(x,a)))}
function matches(r,s){
 if(!safe(r,s))return false;
 if(s.dislikes.some(d=>Object.hasOwn(r.z,d)||r.mit.includes(d)))return false;
 const t=zeit(r,s);if(t>999||s.maxTime&&t>s.maxTime)return false;
 return true}
// Bedarf aller Gerichte: {zutat: menge}. ids: Rezept oder [Rezept, Mahlzeit]
function needs(ids,s){const n={};for(const y of ids){const i=typeof y==='string'?y:y[0],r=RBY[i];if(r){const e=eaters(i,s,typeof y==='string'?undefined:y[1]);for(const x in r.z)n[x]=(n[x]||0)+r.z[x]*e/2}}return n}
// Was angebrochen schnell verdirbt. Zwiebeln, Kartoffeln, Trockenware, Tiefkühlware und Hartkäse halten sich.
const FRESH=new Set('tomatendose passata kokosmilch mais kichererbsen kidney schwarzebohnen weissebohnen pesto paprika zucchini aubergine brokkoli blumenkohl champignons kirschtomaten gurke romana lauch spitzkohl hokkaido fruehlingszwiebel petersilie koriander avocado fladenbrot burger sahne schmand joghurt sojajoghurt hafersahne magerquark huettenkaese skyr frischkaese hummus putenaufschnitt radieschen feta mozzarella halloumi tofu raeuchertofu veganhack haehnchen putenbrust rinderhack gemischteshack speck bratwurst wiener schnitzel gulasch gnocchi spaetzle'.split(' '));
// Korb: Kosten, Wert der verderblichen Reste, genutzte Angebote und ihre Ersparnis
function basket(ids,s,have=[],X={}){const n=needs(ids,s),r={c:0,w:0,left:[],deals:0,save:0};for(const id in n){const g=ING[id];if(g.a===6||have.includes(id))continue;const q=buy(id,n[id],s,X);r.c+=q.total;
 if(q.src==='off'){r.deals++;r.save+=Math.max(0,Math.ceil(n[id]/g.pack-1e-6)*prep(id,s,X).est-q.total)}
 if(FRESH.has(id)||g.eigen&&g.a<3){const got=q.k*(q.o?q.o.size/g.g:g.pack),rest=got-n[id],v=q.total*rest/got;if(rest>0){r.w+=v;if(rest/got>=.15||v>=.8)r.left.push({id,rest,v,share:rest/(got/q.k)})}}}
 r.c=r2(r.c);r.left.sort((a,b)=>b.v-a.v);return r}
// Kassensumme: ganze Packungen, ohne Vorrat und Vorhandenes
function cost(ids,s,have=[],X={}){const n=needs(ids,s);let c=0;for(const x in n)if(ING[x].a!==6&&!have.includes(x))c+=buy(x,n[x],s,X).total;return r2(c)}
function taste(r,s,have,favs,k){let v=0;
 if(s.cuisines.includes(r.k))v+=5;
 if(s.goals.includes('schnell'))v+=r.t<=20?4:r.t<=30?2:-2;
 if(s.goals.includes('protein'))v+=(r.nut.p-25)/5;
 if(s.goals.includes('leicht'))v+=(650-r.nut.kcal)/60;
 if(s.goals.includes('fleischarm')&&r.veg)v+=3;
 if(favs.includes(r.i))v+=3;
 v+=2.5*have.filter(h=>Object.hasOwn(r.z,h)&&ING[h].a!==6).length;
 return v-14*miss(r.i,s,k)}
/* Reste vom Vortag: slot.rest heißt, es gibt noch einmal das Gericht der gleichen Mahlzeit vom Tag davor. rest:'a' heißt, mittags gibt es das Gericht vom Vorabend.
   Ergebnis je Slot: Nummer des Slots, für den gekocht wird. Ohne passenden Vortag ist das der Slot selbst. */
const folgetag=(a,b)=>{if(!a||!b)return true;const [y,m,d]=a.split('-'),t=new Date(Date.UTC(+y,m-1,+d+1));return t.toISOString().slice(0,10)===b};
function kochslots(slots){const v=[];slots.forEach((x,i)=>{v[i]=i;if(!x.rest)return;const von=x.rest==='a'?'a':mzVon(x);for(let j=i-1;j>=0;j--)if(mzVon(slots[j])===von){if(v[j]===j&&folgetag(slots[j].d,x.d))v[i]=j;break}});return v}
// Tage (sortiert) so aufteilen, dass n davon Restetage sind, möglichst gleichmäßig verteilt
function restetage(days,n){const r=new Set,frei=i=>i>0&&!r.has(days[i])&&!r.has(days[i-1])&&!r.has(days[i+1])&&folgetag(days[i-1],days[i]);
 for(let k=0;k<n;k++){const ziel=Math.round((k+1)*days.length/n)-1;for(let w=0;w<days.length;w++){const i=[ziel-w,ziel+w].find(frei);if(i!=null){r.add(days[i]);break}}}
 // Ungünstig verteilt: der Reihe nach auffüllen
 if(r.size<n){r.clear();for(let i=1;i<days.length&&r.size<n;i++)if(frei(i))r.add(days[i])}
 return r}
const maxReste=days=>restetage(days,days.length).size;
/* Gericht von Platz i nach j verschieben, beide tauschen. Reste ziehen mit: Was an ihrem neuen Platz lag, rückt auf den frei gewordenen.
   Ergebnis sind neue Plätze, oder null, wenn Reste sonst vor dem Kochen lägen, zu alt würden oder den Plan verließen. */
function verschieben(slots,i,j){const v=kochslots(slots),ok=x=>x&&!x.frueh&&!x.rest;if(i===j||!ok(slots[i])||!ok(slots[j])||!slots[i].id)return null;
 const topf=n=>v.flatMap((x,k)=>x===n?[k]:[]);const von=i,nach=j;if(topf(j).length>topf(i).length)[i,j]=[j,i];
 const alt=topf(i),neu=[j];for(const r of alt.slice(1)){const m=slots[r].rest==='a'?'m':mzVon(slots[j]),z=slots.findIndex((x,k)=>k>j&&mzVon(x)===m&&folgetag(slots[j].d,x.d));if(z<0)return null;neu.push(z)}
 const weg=neu.filter(x=>!alt.includes(x)),frei=alt.filter(x=>!neu.includes(x)),her=[...slots.keys()];alt.forEach((x,k)=>her[neu[k]]=x);weg.forEach((x,k)=>her[frei[k]]=x);
 const l=slots.map((x,k)=>{const {id,lock,rest}=slots[her[k]];return {d:x.d,...mzFlag(mzVon(x)),id,...(lock?{lock}:{}),...(rest?{rest}:{})}}),w=kochslots(l);
 return her[nach]===von&&l.every((_,k)=>her[w[k]]===v[her[k]])?l:null}
/* Wie Reste geplant werden: 'mittag' (abends kochen, am nächsten Mittag Reste), 'gleich' (gleiche Mahlzeit am Folgetag), 'nie'.
   Die Wahl gibt es, wenn mittags und abends geplant ist und abends warm gekocht wird. Sonst entscheidet allein die Zahl der Restetage.
   rm: Mittage mit Resten. Ohne Angabe alle, bei kaltem Mittagessen nur so viele, wie Restetage gewünscht sind. */
const RESTE=['mittag','gleich','nie'],resteWahl=s=>{const g=geplant(s);return !!(g.m&&g.a)&&artVon(s,'a')==='wa'};
const resteMittage=s=>s.rm>0?s.rm:artVon(s,'m')==='wa'?1/0:s.prep||0;
const resteArt=s=>{const w=resteWahl(s)?RESTE.includes(s.reste)?s.reste:'mittag':'gleich';return w==='gleich'&&!(s.prep>0)||w==='mittag'&&!resteMittage(s)?'nie':w};
// Tage mit Resten. auf: so viele Gerichte eignen sich zum Aufwärmen, mehr Vorabende gibt es nicht, sonst käme etwas doppelt
function resteTage(s,days,auf=1/0){const t=[...days].sort(),w=resteArt(s);if(w==='nie'||!auf)return new Set;if(w==='gleich')return restetage(t,Math.min(s.prep,maxReste(t)));
 const c=t.filter((d,i)=>i&&folgetag(t[i-1],d)),n=Math.min(c.length,auf,resteMittage(s));return new Set(Array.from({length:n},(_,k)=>c[Math.floor((k+.5)*c.length/n)]))}
const resteFlag=(s,k)=>resteArt(s)==='mittag'?k==='m'?{rest:'a'}:{}:artVon(s,k)==='wa'?{rest:true}:{};
/* Frühstück wiederholt sich: 2 bis 3 Sorten je Woche. Ergebnis wie bei kochslots. Steht schon etwas fest, bleiben die Sorten zusammen. */
function sorten(slots,v){const l=slots.flatMap((x,i)=>x.frueh?[i]:[]),n=l.length<2?1:l.length<5?2:3,erst={},fest=l.some(i=>slots[i].id);l.forEach((i,j)=>{const k=fest?slots[i].id||'neu'+j%n:j%n;v[i]=erst[k]??=i});return v}
// slots: [{id?,lock?,frueh?,lunch?,rest?}] -> Liste mit Rezept-IDs, die unter das Budget passt, wenn das möglich ist. null, wenn für eine Mahlzeit nichts passt
function makePlan(slots,s,{have=[],own={},favs=[],gern=[],nie=[],avoid=[],rnd=Math.random}={}){
 const mz=slots.map(mzVon),art=mz.map(k=>artVon(s,k)),cand={};
 for(const a of new Set(art)){const alle=REC.filter(r=>r.art===a&&matches(r,s)).map(r=>r.i),l=alle.filter(i=>!nie.includes(i));cand[a]=l.length?l:alle}
 const vor=sorten(slots,kochslots(slots)),doppelt=new Set(vor.filter((x,i)=>x!==i&&mz[i]!=='f')),koch=vor.flatMap((x,i)=>x===i?[i]:[]);
 const fixed=slots.map(x=>x.lock&&x.id&&safe(RBY[x.id],s)?x.id:null);slots.forEach((x,i)=>{if(x.frueh&&fixed[i])fixed[vor[i]]=fixed[i]});
 const free=koch.filter(i=>!fixed[i]);if(free.some(i=>!cand[art[i]].length))return null;
 const auf=(cand.wa||[]).filter(i=>RBY[i].auf);
 own={...own,tab:null};own.tab=Object.fromEntries(Object.keys(ING).map(id=>[id,prep(id,s,own)]));
 const base={};for(const k of new Set(mz))base[k]={};for(const r of new Set([...REC,...fixed.filter(Boolean).map(i=>RBY[i])])){const z=(gern.includes(r.i)?4:0)+rnd()*4-(avoid.includes(r.i)?6:0);for(const k in base)base[k][r.i]=taste(r,s,have,favs,k)+z}
 const voll=a=>a.map((_,i)=>a[vor[i]]);
 const score=a=>{let v=0;const q={},seen={};a.forEach((id,i)=>{v+=base[mz[i]][id];const r=RBY[id],w=r.art;if(vor[i]!==i)return;
   if(slots[i].lunch&&w==='wa')v+=r.t<=25?1.5:-2;
   if(seen[id])v-=14;seen[id]=1;
   if(q[w]){if(w==='wa'&&q[w].k===r.k)v-=1.5;if(q[w].main===r.main)v-=3}q[w]=r});
  const k=basket(a.map((id,i)=>[id,mz[i]]),s,have,own),c=k.c,D=[0,1,3][s.deal??1];return v+D*(k.deals*1.2+k.save*.1)-k.w*1.2-c*[.2,.3,.7][s.deal??1]-(c>s.budget?20+(c-s.budget)*40:0)};
 const gleich=(i,j)=>art[i]===art[j]&&doppelt.has(i)===doppelt.has(j);
 const pick=i=>{const l=doppelt.has(i)&&auf.length&&art[i]==='wa'?auf:cand[art[i]];return l[rnd()*l.length|0]};let best=null,bs=-1/0;
 for(let run=0;run<6;run++){let a=voll(slots.map((_,i)=>fixed[i]||(vor[i]===i?pick(i):null))),cur=score(a);
  if(cur>bs){best=[...a];bs=cur}
  if(!free.length)break;
  const N=1400;for(let k=0;k<N;k++){const T=9*(1-k/N)+.05;let b=[...a];const i=free[rnd()*free.length|0];
   if(free.length>1&&rnd()<.2){const j=free[rnd()*free.length|0];if(gleich(i,j))[b[i],b[j]]=[b[j],b[i]];else b[i]=pick(i)}else b[i]=pick(i);
   b=voll(b);const v=score(b);if(v>cur||rnd()<Math.exp((v-cur)/T)){a=b;cur=v;if(v>bs){best=[...b];bs=v}}}}
 return best}
if(typeof module!=='undefined')Object.assign(globalThis,{ALTER,esser,kinderZahl,kochslots,restetage,RESTE,verschieben,resteWahl,resteMittage,resteArt,resteTage,resteFlag,zielSetzen,safe,matches,needs,cost,basket,makePlan,buy,prep,MARKETS,target,portion,eaters,miss,MZ,mzOk,mzVon,mzFlag,mzSort,artVon,beiMz,tagesteil,zeit,mitGeraet,filialLink,filialenOk});
