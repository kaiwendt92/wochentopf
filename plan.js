// Reine Planungslogik, ohne Oberfläche
// Märkte: Name und Faktor auf den Schätzpreis, falls kein echter Preis vorliegt
const MARKETS={aldi:['Aldi',1],lidl:['Lidl',1],netto:['Netto',1.03],penny:['Penny',1.03],norma:['Norma',1],kaufland:['Kaufland',1.05],rewe:['Rewe',1.12],edeka:['Edeka',1.15],bio:['Bio-Markt',1.7]};
const r2=v=>Math.round(v*100)/100;
/* X = {any:{zutat:preis}, mine:{'markt.zutat':preis}, data:{zutat:{markt:[preis,datum,name]}}} */
// Preis in einem Markt: eigener Eintrag, sonst Preisdatenbank, sonst Schätzung
function priceAt(id,m,X={}){const o=X.mine?.[m+'.'+id];if(o!=null)return {p:o,m,src:'own'};
 if(X.any?.[id]!=null)return {p:X.any[id],src:'any'};
 const d=X.data?.[id]?.[m];if(d)return {p:d[0],m,src:'data',d:d[1],n:d[2]};
 return {p:r2(ING[id].price*MARKETS[m][1]),src:'est'}}
// Günstigster belegter Preis der gewählten Märkte; ohne Beleg eine Schätzung ohne Marktangabe
function quote(id,s,X={}){if(X.table?.[id])return X.table[id];const l=s.markets.map(m=>priceAt(id,m,X)),k=l.filter(x=>x.m);const low=q=>q.reduce((a,b)=>b.p<a.p?b:a),e=l.filter(x=>!x.m);
 // Ein auffällig teurer Einzelbeleg verdrängt die Schätzung für die übrigen Märkte nicht
 return !k.length?low(l):e.length&&low(k).p>low(e).p*1.3?low(e):low(k)}
const ingPrice=(id,s,X)=>quote(id,s,X).p;
/* Profil: Tagesziele, davon entfällt share % auf die geplanten Mahlzeiten */
function target(s){const g=s.prof;if(!g?.on||!g.kcal)return null;const k=g.share/100/(s.lunch?2:1),t={kcal:g.kcal*k};for(const m of ['p','c','f'])if(g[m])t[m]=g[m]*k;return t}
// Größe der eigenen Portion, damit die Kalorien passen
function portion(id,s){const t=target(s);return t?Math.min(1.6,Math.max(.6,Math.round(t.kcal/RBY[id].nut.kcal*10)/10)):1}
const eaters=(id,s)=>s.portions-1+portion(id,s);
// Abweichung vom Ziel, 0 = Treffer
function miss(id,s){const t=target(s);if(!t)return 0;const f=portion(id,s),n=RBY[id].nut;let v=2*Math.abs(n.kcal*f/t.kcal-1);for(const m of ['p','c','f'])if(t[m]){const d=n[m]*f/t[m]-1;v+=m==='p'?(d>0?d*.3:-1.5*d):Math.abs(d)}return v}
function matches(r,s){
 if(s.diet==='vegan'&&!r.vegan)return false;
 if(s.diet==='veggie'&&!r.veg)return false;
 if(s.diet==='fisch'&&(r.kinds.has('m')||r.kinds.has('s')))return false;
 if(s.noPork&&r.kinds.has('s'))return false;
 if(r.al.some(a=>s.allergies.includes(a)))return false;
 if(s.dislikes.some(d=>d in r.z))return false;
 if(s.maxTime&&r.t>s.maxTime)return false;
 if(r.o&&!s.oven)return false;
 if(r.m&&!s.blender)return false;
 return true}
// Bedarf aller Gerichte: {zutat: menge}
function needs(ids,s){const n={};for(const i of ids){const r=RBY[i];if(r){const e=eaters(i,s);for(const x in r.z)n[x]=(n[x]||0)+r.z[x]*e/2}}return n}
const packs=(id,amt)=>Math.ceil(amt/ING[id].pack-1e-6);
// Kassensumme: ganze Packungen, ohne Vorrat und Vorhandenes
function cost(ids,s,have=[],own={}){const n=needs(ids,s);let c=0;for(const x in n)if(ING[x].a!==6&&!have.includes(x))c+=packs(x,n[x])*ingPrice(x,s,own);return Math.round(c*100)/100}
function taste(r,s,have,favs){let v=0;
 if(s.cuisines.includes(r.k))v+=5;
 if(s.goals.includes('schnell'))v+=r.t<=20?4:r.t<=30?2:-2;
 if(s.goals.includes('protein'))v+=(r.nut.p-25)/5;
 if(s.goals.includes('leicht'))v+=(650-r.nut.kcal)/60;
 if(s.goals.includes('fleischarm')&&r.veg)v+=3;
 if(favs.includes(r.i))v+=3;
 v+=2.5*have.filter(h=>h in r.z&&ING[h].a!==6).length;
 return v-14*miss(r.i,s)}
// slots: [{id?,lock?,lunch?}] -> Liste mit Rezept-IDs, die unter das Budget passt, wenn das möglich ist
function makePlan(slots,s,{have=[],own={},favs=[],avoid=[],rnd=Math.random}={}){
 const cand=REC.filter(r=>matches(r,s)).map(r=>r.i);if(!cand.length)return null;
 own={...own,table:null};own.table=Object.fromEntries(Object.keys(ING).map(id=>[id,quote(id,s,own)]));
 const base={};for(const r of REC)base[r.i]=taste(r,s,have,favs)+rnd()*4-(avoid.includes(r.i)?6:0);
 const fixed=slots.map(x=>x.lock&&x.id?x.id:null),free=fixed.flatMap((x,i)=>x?[]:[i]);
 const score=a=>{let v=0;const seen={};a.forEach((id,i)=>{v+=base[id];const r=RBY[id];
   if(slots[i].lunch)v+=r.t<=25?1.5:-2;
   if(seen[id])v-=14;seen[id]=1;
   if(i){const q=RBY[a[i-1]];if(q.k===r.k)v-=1.5;if(q.main===r.main)v-=3}});
  const c=cost(a,s,have,own);return v-c*.06-(c>s.budget?20+(c-s.budget)*40:0)};
 const pick=()=>cand[rnd()*cand.length|0];let best=null,bs=-1/0;
 for(let run=0;run<6;run++){let a=fixed.map(x=>x||pick()),cur=score(a);
  if(cur>bs){best=[...a];bs=cur}
  if(!free.length)break;
  const N=1400;for(let k=0;k<N;k++){const T=9*(1-k/N)+.05,b=[...a],i=free[rnd()*free.length|0];
   if(free.length>1&&rnd()<.2){const j=free[rnd()*free.length|0];[b[i],b[j]]=[b[j],b[i]]}else b[i]=pick();
   const v=score(b);if(v>cur||rnd()<Math.exp((v-cur)/T)){a=b;cur=v;if(v>bs){best=[...b];bs=v}}}}
 return best}
if(typeof module!=='undefined')Object.assign(globalThis,{matches,needs,packs,cost,makePlan,ingPrice,MARKETS,quote,priceAt,target,portion,eaters,miss});
