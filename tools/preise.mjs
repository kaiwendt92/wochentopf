// Holt deutsche Preise aus Open Prices (Open Food Facts, ODbL) und schreibt preise.json. Aufruf: node tools/preise.mjs
import fs from 'node:fs';import vm from 'node:vm';import {aggregate,slim} from './match.mjs';
const root=new URL('../',import.meta.url),ctx={module:{}};vm.createContext(ctx);vm.runInContext(fs.readFileSync(new URL('data.js',root),'utf8'),ctx);const ING=ctx.ING;
const from=new Date(Date.now()-365*864e5).toISOString().slice(0,10),all=[];
for(let p=1,pages=1;p<=pages&&p<=300;p++){
 const u=`https://prices.openfoodfacts.org/api/v1/prices?size=100&page=${p}&currency=EUR&location__osm_address_country_code=DE&date__gte=${from}&order_by=-date`;
 let r;for(let i=0;i<4;i++){try{r=await fetch(u,{headers:{'User-Agent':'Wochentopf/1.0 (https://github.com/kaiwendt92/wochentopf)'}})}catch{r=null}if(r?.ok)break;await new Promise(s=>setTimeout(s,3000*(i+1)))}
 if(!r?.ok)throw Error('Open Prices antwortet nicht: '+(r?.status||'keine Verbindung'));
 const j=await r.json();pages=j.pages;all.push(...j.items.map(slim));await new Promise(s=>setTimeout(s,300))}
const p=aggregate(all,ING),n=Object.values(p).reduce((a,x)=>a+Object.keys(x).length,0);
console.log(all.length,'Preise gelesen,',Object.keys(p).length,'Zutaten,',n,'Zuordnungen');
if(n<40)throw Error('Zu wenige Treffer, alte Datei bleibt.');
fs.writeFileSync(new URL('preise.json',root),JSON.stringify({stand:new Date().toISOString().slice(0,10),quelle:'Open Prices (Open Food Facts), ODbL 1.0',p},null,1)+'\n');
