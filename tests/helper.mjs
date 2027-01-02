// Lädt data.js und plan.js so, wie der Browser es tut, und gibt ihre Funktionen zurück
import fs from 'node:fs';import vm from 'node:vm';
const root = new URL('../', import.meta.url);
export const read = f => fs.readFileSync(new URL(f, root), 'utf8');
const names = 'ING,REC,RBY,ALLERG,AISLES,CUISINE,MARKETS,matches,needs,cost,basket,buy,makePlan,portion,target,kochslots,restetage,maxReste,resteArt,resteTage,resteFlag,verschieben,safe,klar,eigenZutat,eigenRezept,eigenEinsetzen,fremdEinsetzen,kopieBauen,eigenPlatz,eigenMeidet,allergieWorte,zielSetzen,anteile,kcalAus,MAKRO,ALTER,esser,kinderZahl,SIPPE,allergieZutaten,allergieOk,allergieName,eaters,KAT,MZ,mzOk,mzVon,mzFlag,mzSort,artVon,tagesteil,beiMz,filialLink,GERAET,ESSBAR,zeit,gramm';
export const app = vm.runInNewContext(read('data.js') + '\n' + read('plan.js') + `;({${names}})`, {});
// Zufall mit festem Startwert, damit jeder Lauf gleich ist
export const seeded = (s = 1) => () => ((s = (s * 1103515245 + 12345) >>> 0) >>> 8) / 16777216;
export const settings = (o = {}) => ({ budget: 60, portions: 2, diet: 'alles', noPork: false, allergies: [], dislikes: [], maxTime: 0, deal: 1, oven: true, blender: true, apps: [], cuisines: [], goals: [], markets: ['aldisued', 'lidl'], mz: { a: {} }, prof: null, ...o });
export const slots = (n = 7) => Array.from({ length: n }, () => ({}));
