// Reine Planungslogik, ohne Oberfläche
const STORES={discounter:['Discounter',1],supermarkt:['Supermarkt',1.2],bio:['Bio-Markt',1.7]};
const ingPrice=(id,s,own={})=>own[id]??Math.round(ING[id].price*(STORES[s.store]||STORES.discounter)[1]*100)/100;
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
function needs(ids,portions){const n={};for(const i of ids){const r=RBY[i];if(r)for(const x in r.z)n[x]=(n[x]||0)+r.z[x]*portions/2}return n}
const packs=(id,amt)=>Math.ceil(amt/ING[id].pack-1e-6);
// Kassensumme: ganze Packungen, ohne Vorrat und Vorhandenes
function cost(ids,s,have=[],own={}){const n=needs(ids,s.portions);let c=0;for(const x in n)if(ING[x].a!==6&&!have.includes(x))c+=packs(x,n[x])*ingPrice(x,s,own);return Math.round(c*100)/100}
function taste(r,s,have,favs){let v=0;
 if(s.cuisines.includes(r.k))v+=5;
 if(s.goals.includes('schnell'))v+=r.t<=20?4:r.t<=30?2:-2;
 if(s.goals.includes('protein'))v+=(r.nut.p-25)/5;
 if(s.goals.includes('leicht'))v+=(650-r.nut.kcal)/60;
 if(s.goals.includes('fleischarm')&&r.veg)v+=3;
 if(favs.includes(r.i))v+=3;
 v+=2.5*have.filter(h=>h in r.z&&ING[h].a!==6).length;
 return v}
// slots: [{id?,lock?,lunch?}] -> Liste mit Rezept-IDs, die unter das Budget passt, wenn das möglich ist
function makePlan(slots,s,{have=[],own={},favs=[],avoid=[],rnd=Math.random}={}){
 const cand=REC.filter(r=>matches(r,s)).map(r=>r.i);if(!cand.length)return null;
 const base={};for(const r of REC)base[r.i]=taste(r,s,have,favs)+rnd()*4-(avoid.includes(r.i)?6:0);
 const fixed=slots.map(x=>x.lock&&x.id?x.id:null),free=fixed.flatMap((x,i)=>x?[]:[i]);
 const score=a=>{let v=0;const seen={};a.forEach((id,i)=>{v+=base[id];const r=RBY[id];
   if(slots[i].lunch)v+=r.t<=25?1.5:-2;
   if(seen[id])v-=14;seen[id]=1;
   if(i){const q=RBY[a[i-1]];if(q.k===r.k)v-=1.5;if(q.main===r.main)v-=3}});
  const c=cost(a,s,have,own);return v-c*.06-Math.max(0,c-s.budget)*40};
 const pick=()=>cand[rnd()*cand.length|0];let best=null,bs=-1/0;
 for(let run=0;run<6;run++){let a=fixed.map(x=>x||pick()),cur=score(a);
  if(cur>bs){best=[...a];bs=cur}
  if(!free.length)break;
  const N=1400;for(let k=0;k<N;k++){const T=9*(1-k/N)+.05,b=[...a],i=free[rnd()*free.length|0];
   if(free.length>1&&rnd()<.2){const j=free[rnd()*free.length|0];[b[i],b[j]]=[b[j],b[i]]}else b[i]=pick();
   const v=score(b);if(v>cur||rnd()<Math.exp((v-cur)/T)){a=b;cur=v;if(v>bs){best=[...b];bs=v}}}}
 return best}
if(typeof module!=='undefined')Object.assign(globalThis,{matches,needs,packs,cost,makePlan,ingPrice,STORES});
