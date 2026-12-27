// Konto, Haushalt und Abgleich mit Supabase. Ohne Werte in konfig.js bleibt hier alles untätig.
// app.js bekommt einen Speicher mit derselben Schnittstelle wie bei window.claude (doc, collection).
// Haushaltsdaten liegen getrennt vom lokalen Stand unter eigenen Schlüsseln, je Person und Haushalt.

/* ---- Prüfen und Bereinigen, ohne Seite und Speicher ---- */
/* Gleicher Inhalt, gleicher Text, egal in welcher Reihenfolge die Datenbank die Felder liefert */
const kanon=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a<b?-1:1)):x);
const pfadOk=p=>/^(app\/(settings|plan)|items\/[A-Za-z0-9._-]{1,80}|plans\/[A-Za-z0-9_-]{1,40}|(rezepte|zutaten)\/e-[a-z0-9]{6,30})$/.test(p);
/* Gemeinsame Dokumente bestehen nur aus den hier aufgezählten Feldern, beim Senden wie beim Lesen. Allergien, Ernährung,
   Abneigungen und Ziele stehen nicht dabei. Neue Felder müssen hier bewusst ergänzt werden. Unbrauchbares ergibt null. */
function sauber(pfad,v){
 const obj=x=>x&&typeof x==='object'&&!Array.isArray(x),hat=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k),zahl=(x,lo,hi,sonst)=>{const n=Number(x);return x!=null&&Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):sonst};
 const texte=x=>Array.isArray(x)?x.filter(y=>typeof y==='string'&&/^[\w-]{1,40}$/.test(y)&&!(y in {})):[];
 const cent=x=>Math.round(x*100)/100,einst=s=>{const r={budget:cent(zahl(s.budget,0,999,50)),portions:Math.round(zahl(s.portions,1,12,2)),maxTime:Math.round(zahl(s.maxTime,0,999,0)),deal:Math.round(zahl(s.deal,0,2,1)),oven:s.oven!==false,blender:s.blender!==false,mz:mzOk(s),geraete:texte(s.geraete).filter(g=>Object.hasOwn(GERAETE,g)),prep:Math.round(zahl(s.prep,0,3,0)),...(RESTE.includes(s.reste)?{reste:s.reste}:{}),...(s.rm>=1?{rm:Math.round(zahl(s.rm,1,6,6))}:{})};if(obj(s.kinder))r.kinder=Object.fromEntries(Object.keys(ALTER).filter(k=>k!=='baby'&&zahl(s.kinder[k],0,9,0)>=1).map(k=>[k,Math.round(zahl(s.kinder[k],0,9,0))]));if('ohne'in s)r.ohne=texte(s.ohne).slice(0,20);
  for(const k of ['apps','cuisines','goals','markets'])if(k in s)r[k]=texte(s[k]);return r};
 if(!obj(v))return null;const [art,id]=pfad.split('/');
 if(pfad==='app/settings'){const fi=filialenOk(v.filialen);return {...einst(v),...(Object.keys(fi).length?{filialen:fi}:{})}}
 if(art==='zutaten')return eigenZutat(v);if(art==='rezepte')return eigenRezept(v);
 // Eigene Rezepte und Zutaten sind vielleicht noch nicht geladen, ihre Kennung genügt
 const rz=x=>hat(RBY,x)||typeof x==='string'&&EIGEN.test(x);
 if(art==='items'){if(typeof v.k!=='string'||typeof v.id!=='string'||v.k+'-'+v.id!==id)return null;
  if(v.k==='own')return obj(v.v)&&typeof v.v.n==='string'?{k:'own',id:v.id,v:{n:v.v.n.slice(0,200),on:!!v.v.on}}:null;
  if(v.k==='price'||v.k==='mp')return Number.isFinite(v.v)&&v.v>=0&&v.v<1e6?{k:v.k,id:v.id,v:cent(v.v)}:null;
  return v.k==='chk'&&typeof v.v==='string'&&/^[\w-]{1,40}$/.test(v.v)?{k:'chk',id:v.id,v:v.v}:v.k==='fav'?{k:'fav',id:v.id,v:1}:v.k==='bew'&&rz(v.id)&&[-1,0,1].includes(v.v)?{k:'bew',id:v.id,v:v.v}:null}
 if(typeof v.id!=='string'||!/^[\w-]{1,40}$/.test(v.id)||art==='plans'&&v.id!==id||!Array.isArray(v.slots)||!obj(v.s))return null;
 const p={id:v.id,at:Math.round(zahl(v.at,0,1e15,0)),s:einst(v.s),have:Array.isArray(v.have)?v.have.filter(x=>hat(ING,x)||typeof x==='string'&&EIGEN.test(x)):[],
  slots:v.slots.filter(x=>obj(x)&&typeof x.d==='string'&&/^\d{4}-\d\d-\d\d$/.test(x.d)&&!Number.isNaN(Date.parse(x.d))&&(x.id==null||rz(x.id))).slice(0,21).map(x=>({d:x.d,id:x.id??null,...(x.frueh?{frueh:true}:{}),...(x.lunch?{lunch:true}:{}),...(x.lock?{lock:true}:{}),...(x.rest?{rest:x.rest==='a'&&x.lunch===true?'a':true}:{})}))};
 if(Number.isFinite(v.c)&&Math.abs(v.c)<1e6)p.c=cent(v.c);return p}
/* Kennt diese App-Version eine Allergie nicht, kann sie auch nicht richtig planen */
const regelnOk=r=>!!r&&Array.isArray(r.allergies)&&r.allergies.every(allergieOk)&&Array.isArray(r.dislikes)&&['alles','fisch','veggie','vegan'].includes(r.diet)&&typeof r.noPork==='boolean';

/* Öffentlich sind sb_publishable_… und der ältere JWT mit der Rolle anon. Alles andere, etwa sb_secret_… oder service_role, wird abgelehnt. */
function schluesselOeffentlich(k){if(/^sb_publishable_[\w-]+$/.test(k))return true;try{return JSON.parse(atob(String(k).split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='anon'}catch{return false}}

const KONTO=(()=>{
const cfg=typeof KONFIG==='object'&&KONFIG||{},wirt=typeof location==='object'?location.hostname:'';
let an=!!(cfg.url&&cfg.schluessel)&&!window.claude?.use;const aus=t=>{an=false;console.error('Konten sind aus: '+t)};
// Alle Projekte unter name.github.io teilen sich einen Speicher, dort könnten andere Seiten Anmeldung und Allergien lesen
if(an&&/(^|\.)github\.io\.?$/i.test(wirt))aus('Auf github.io teilen sich alle Seiten einen Speicher. Die App braucht eine eigene Adresse, siehe docs/konten-haushalte.md.');
if(an&&!schluesselOeffentlich(cfg.schluessel))aus('In konfig.js gehört nur der öffentliche Schlüssel (sb_publishable_…). Ein geheimer Schlüssel, der veröffentlicht war, muss in Supabase sofort ersetzt werden.');
if(!an)return {an};
const LIB='vendor/supabase-js-2.120.1.js',M='wochentopf-konto',C='wochentopf-haushalt:',O='wochentopf-offen:',L='wochentopf-einladung',AUTH='wochentopf-anmeldung';
const lies=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},schreib=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}},
 entf=k=>{try{localStorage.removeItem(k)}catch{}},schluessel=p=>{try{return Object.keys(localStorage).filter(k=>k.startsWith(p))}catch{return []}};
const TEXT={netz:'Gerade keine Verbindung. Versuch es gleich noch einmal.',zugriff:'Deine Anmeldung gilt nicht mehr. Melde dich bitte neu an.',nicht_angemeldet:'Deine Anmeldung gilt nicht mehr. Melde dich bitte neu an.',
 nicht_mitglied:'Du gehörst nicht mehr zu diesem Haushalt.',nur_verwaltung:'Das darf nur, wer den Haushalt verwaltet.',einwilligung_fehlt:'Dafür brauchen wir deine Einwilligung.',angaben_fehlen:'Bitte beantworte alle Fragen, auch die zu Allergien.',
 angaben_ungueltig:'Eine Angabe passt nicht. Prüfe sie bitte noch einmal.',inhalt_ungueltig:'Der Eintrag ist ungültig.',profil_fehlt:'Fülle zuerst dein Profil aus.',name_ungueltig:'Der Name fehlt oder ist zu lang.',bereits_im_haushalt:'Du bist schon in einem Haushalt.',haushalt_voll:'Dieser Haushalt ist mit 10 Personen voll.',
 nur_betreiber:'Das darf nur, wer die App betreibt.',zu_viele_links:'Es sind schon 20 Links offen. Widerrufe zuerst welche.',letztes_mitglied:'Inzwischen bist du allein im Haushalt.',mitglied_unbekannt:'Diese Person ist nicht mehr im Haushalt.',einladung_unbekannt:'Diese Einladung gilt nicht mehr.',zu_viele_einladungen:'Mehr Einladungen gehen gerade nicht: höchstens 5 offene zugleich und 20 je Stunde.',
 zu_viele_kinder:'Mehr als 10 Kinder gehen nicht.',kind_unbekannt:'Dieses Kind ist nicht mehr eingetragen.',zu_viele_dokumente:'Der Speicher eures Haushalts ist voll. Lösche zuerst frühere Pläne, eigene Artikel oder Rezepte.',zu_gross:'Der Eintrag ist zu lang.',bestaetigung_fehlt:'Bestätige zuerst, dass du den Text selbst geschrieben hast.',rezept_ausgeblendet:'Dieses Rezept wurde ausgeblendet. Melde dich beim Betreiber, wenn du das klären möchtest.',rezepte_gesperrt:'Du kannst gerade keine Rezepte veröffentlichen. Melde dich beim Betreiber, wenn du das klären möchtest.',rezept_unbekannt:'Dieses Rezept ist nicht mehr öffentlich.',zu_viele_rezepte:'Mehr als 100 öffentliche Rezepte je Person gehen nicht.',mail:'Das sieht nicht nach einer E-Mail-Adresse aus.',neu_anmelden:'Zur Sicherheit musst du dein Passwort noch einmal eingeben.',viel:'Gerade gab es zu viele Versuche. Warte ein paar Minuten.',unbekannt:'Das hat nicht geklappt. Versuch es später noch einmal.'};
let app,sb=null,u=null,profil=null,profilDa=false,hh=null,sitz=false,stoerung=false,einladungen=[],betreiber=false,links=[],linkNeu=null;
/* hh: {id,name,mitglieder,ich,regeln,docs:Map pfad→{v,n},offen:Map pfad→{v,n,basis,g},konflikt,geladen,subs,kanal,zu} */

/* ---- Verbindung ---- */
class Fehler extends Error{constructor(code){super(code);this.code=code}}
function fehlerAus(e,status){const c=String(e.code||'');return new Fehler(c==='P0001'?e.message:status===401||status===403||c==='42501'?'zugriff':c==='40P01'?'netz':!status||status>=500||status===429||status===408?'netz':/^2[23]/.test(c)?'angaben_ungueltig':'unbekannt')}
async function hole(q){const r=await q;if(r.error)throw fehlerAus(r.error,r.status);return r}
/* 40P01: Postgres hat eine von zwei gleichzeitigen Änderungen abgebrochen, Wiederholen genügt */
async function rpc(f,a={}){for(let n=0;;n++){const r=await sb.rpc(f,a);if(r.error?.code==='40P01'&&n<3){await new Promise(w=>setTimeout(w,100+Math.random()*200));continue}return (await hole(r)).data}}
let lib;
function lade(){return lib??=new Promise((ok,nein)=>{const s=document.createElement('script');s.src=LIB;s.onload=ok;s.onerror=()=>{s.remove();lib=null;nein(new Fehler('netz'))};document.head.append(s)}).then(()=>{
 sb=supabase.createClient(cfg.url,cfg.schluessel,{auth:{storageKey:AUTH,persistSession:true,autoRefreshToken:true,detectSessionInUrl:false},
  global:{fetch:(a,o={})=>fetch(a,{...o,signal:o.signal||AbortSignal.timeout(15000)})}});
 // Innerhalb der Rückmeldung darf supabase-js nicht erneut aufgerufen werden, deshalb versetzt
 sb.auth.onAuthStateChange((e,s)=>{setTimeout(()=>{if(e==='SIGNED_OUT'&&u)abgemeldet(false);if(e==='SIGNED_IN'&&s&&s.user.id!==u?.id)angemeldet(s).catch(()=>{})},0)})})}
async function sitzung(){await lade();const {data,error}=await sb.auth.getSession();if(data?.session)return angemeldet(data.session);
 if(error){stoerung=true;leiste();return}
 if(u)abgemeldet(false)}
async function angemeldet(s){if(u&&u.id!==s.user.id){if(hh)raus();app.oeWeg();putzen();profil=null;profilDa=false;erst='';if(seite&&!tut)app.dlg.close()}u={id:s.user.id,email:s.user.email||'',start:!s.user.user_metadata?.eigenes_passwort};sitz=true;merkeKonto();await laden()}
const merkeKonto=()=>schreib(M,{id:u.id,email:u.email,hid:hh?.id||null});
function putzen(){for(const p of [C,O,M])schluessel(p).forEach(entf)}
/* Abmelden nimmt alles vom Gerät, was zu Konto und Haushalt gehört. Der alte lokale Stand bleibt. */
function abgemeldet(selbst){const n=hh?hh.offen.size:0;if(hh)raus();putzen();u=profil=f=null;profilDa=false;mail=erst='';sitz=false;einladungen=[];code=null;betreiber=false;links=[];linkNeu=null;app.oeWeg();if(selbst)entf(L);if(!selbst)schluessel(AUTH).forEach(entf);leiste();
 if(!selbst)hinweis('Du bist abgemeldet',`Die Daten deines Haushalts sind nicht mehr auf diesem Gerät.${n?` ${n===1?'Eine Änderung war':n+' Änderungen waren'} noch nicht gesendet und ${n===1?'ist':'sind'} verloren.`:''} Melde dich neu an, um weiterzumachen. Bis dahin gelten die Allergien aus deinem Profil nicht, prüfe deine Angaben beim Planen.`);else app.refresh()}

/* ---- Haushalt öffnen und schließen ---- */
function oeffne(id){const c=lies(C+u.id+':'+id),h={id,name:c?.name||'',mitglieder:c?.mitglieder||[],regeln:c?.regeln||null,kinder:c?.kinder||[],docs:new Map(Object.entries(c?.docs||{})),offen:new Map,konflikt:c?.konflikt||null,geladen:!!c?.docs,subs:{},zu:false};
 if(c?.profil){profil=c.profil;profilDa=true}h.ich=h.mitglieder.find(x=>x.user_id===u.id);
 // Ausstehendes liegt je Pfad unter eigenem Schlüssel, damit sich zwei offene Fenster nichts überschreiben
 h.pre=O+u.id+':'+id+':';for(const k of schluessel(O)){const e=k.startsWith(h.pre)&&lies(k);if(e)h.offen.set(k.slice(h.pre.length),{...e,fest:true});else entf(k)}
 return h}
function betreten(id,mitglieder){hh=oeffne(id);const h=hh;if(mitglieder)h.mitglieder=mitglieder;merkeKonto();
 app.haus({db:{doc:p=>({set:async v=>setze(h,p,v),delete:async()=>setze(h,p,null)}),collection:c=>({onSnapshot(fn){h.subs[c]=fn;if(h.geladen)melde(h,[c])}})},
  regeln:()=>({allergies:[...(h.regeln?.allergies||[])],dislikes:(h.regeln?.dislikes||[]).filter(x=>Object.hasOwn(ING,x)),diet:h.regeln?.diet||'alles',noPork:!!h.regeln?.noPork}),bekannt:()=>regelnOk(h.regeln),kinder:()=>h.kinder,anzahl:()=>h.mitglieder.length,
  ziele:()=>{const z=profil?.ziele;return z&&z.on&&z.kcal>=1200?z:null},mengen:()=>{const m=h.regeln?.mengen;return m&&m.n>0&&m.n<=10&&m.tag>0?{n:m.n,tag:m.tag}:null},teilt:()=>{const z=profil?.ziele;return !!(z&&z.on&&z.teilen&&z.kcal>=1200)},konflikt:()=>h.konflikt,konfliktWeg(){h.konflikt=null;sichern(h)},stoerung:()=>stoerung},!!seite);leiste()}
function raus(){const h=hh;if(!h)return;h.zu=true;clearTimeout(h.mt);clearTimeout(h.et);if(h.kanal)sb?.removeChannel(h.kanal);hh=null;entf(C+u.id+':'+h.id);schluessel(h.pre).forEach(entf);merkeKonto();einladungen=[];app.haus(null,!!seite);leiste()}
const sichern=h=>{if(!h.zu&&h.geladen)schreib(C+u.id+':'+h.id,{name:h.name,mitglieder:h.mitglieder,regeln:h.regeln,kinder:h.kinder,konflikt:h.konflikt,profil,docs:Object.fromEntries(h.docs)})};
function merke(h){clearTimeout(h.mt);h.mt=setTimeout(()=>sichern(h),250)}

/* ---- Laden ---- */
let laeuftLaden=null,nochmal=false,zuletzt=0;
/* Mitgliedschaft zuerst: Wer entfernt wurde, bekommt kein Ereignis und darf nichts behalten */
function laden(){if(laeuftLaden){nochmal=true;return laeuftLaden}
 return laeuftLaden=(async()=>{try{do{nochmal=false;await einmalLaden()}while(nochmal)}finally{laeuftLaden=null}})()}
async function einmalLaden(){if(!sb||!sitz)return;zuletzt=Date.now();try{
  await pruefen();const h=hh;if(h){if(!h.kanal)kanal(h);
   if(!h.geladen){await Promise.all([regelnLaden(h).catch(()=>{}),dokumente(h)])}
   await h.wartet;if(h.zu)return;await Promise.all([regelnLaden(h),dokumente(h),hole(sb.from('haushalte').select('name').eq('id',h.id)).then(r=>{if(r.data[0])h.name=r.data[0].name})]);merke(h)}
  stoerung=false}catch(e){stoerung=true;if(!(e instanceof Fehler))console.error(e);if(hh&&!hh.geladen)app.refresh()}
 leiste();neuZeigen();senden()}
async function pruefen(){const wer=u?.id,[m,p]=await Promise.all([hole(sb.from('mitglieder').select('user_id,haushalt_id,anzeigename,rolle,beigetreten_am').order('beigetreten_am')),hole(sb.from('profile').select('*'))]);
 if(!u||u.id!==wer)return;const alt=kanon([profilDa,profil]);profil=p.data[0]||null;profilDa=true;const ich=m.data.find(x=>x.user_id===u.id);
 if(hh&&hh.id!==ich?.haushalt_id){const n=hh.name;raus();if(!ich)hinweis('Du bist nicht mehr dabei',`Du gehörst nicht mehr zum Haushalt „${n}“. Seine Daten sind von diesem Gerät entfernt. Dein früherer Stand auf diesem Gerät ist wieder da.`)}
 if(ich&&!hh)betreten(ich.haushalt_id,m.data);
 if(hh){hh.mitglieder=m.data;hh.ich=ich;merke(hh)}if(kanon([profilDa,profil])!==alt)app.refresh()}
/* Eigene Angaben ohne Haushalt, in der Form der gemeinsamen Regeln */
const eigeneRegeln=()=>({allergies:profil?.allergien||[],dislikes:(profil?.abneigungen||[]).filter(x=>Object.hasOwn(ING,x)),diet:profil?.ernaehrungsform||'alles',noPork:!!profil?.kein_schwein});
const eigen=()=>!u||hh||profilDa&&!profil?null:{regeln:eigeneRegeln(),bekannt:()=>profilDa&&regelnOk(eigeneRegeln()),fehlt:()=>profilDa||stoerung};
/* Sparsam: nur die eigene Mitgliedschaft, eine kleine Abfrage je Minute bei sichtbarer App */
async function nochDabei(){const h=hh;if(!h||!sitz)return;try{const r=await hole(sb.from('mitglieder').select('haushalt_id').eq('user_id',u.id));if(!h.zu&&r.data[0]?.haushalt_id!==h.id)laden()}catch{}}
async function regelnLaden(h){const [r,k]=await Promise.all([rpc('haushalt_regeln',{p_haushalt:h.id}),hole(sb.from('kinder').select('id,name,gruppe,allergien,abneigungen,version').eq('haushalt_id',h.id).order('erstellt_am'))]);if(h.zu)return;if(!h.regeln||!(r.version<h.regeln.version)){const neu=kanon([r,k.data])!==kanon([h.regeln,h.kinder]);h.regeln=r;h.kinder=k.data;if(neu){merke(h);app.regelnNeu()}}return h.regeln}
/* Eigene Rezepte und Zutaten: Allergene hängen daran, deshalb gilt hier nie einfach die letzte Änderung */
const eigenPfad=p=>/^(rezepte|zutaten)\//.test(p);
async function eigeneLaden(h){let anders=false;for(let n=0;;){const r=await hole(sb.from('dokumente').select('pfad,inhalt,version').eq('haushalt_id',h.id).gte('pfad','rezepte').lt('pfad','zz').order('pfad').range(n,n+999));if(h.zu)return;for(const x of r.data)if(nimm(h,x.pfad,x.inhalt,x.version))anders=true;n+=r.data.length;if(r.data.length<1000)break}if(anders)melde(h,['zutaten','rezepte'])}
/* Vor jedem neuen Plan. Ergebnis: '' = in Ordnung, sonst der Grund, warum kein Plan entstehen darf */
async function regelnFrisch(){const h=hh;
 const frist=new Promise((_,n)=>setTimeout(()=>n(new Fehler('netz')),8000));
 if(!sb||!sitz){try{await Promise.race([sitzung(),frist])}catch{}if(!u||h&&h.zu)return 'weg';if(!sitz)return 'netz'}
 if(!h)try{await Promise.race([pruefen(),frist]);return hh?'weg':!profil||regelnOk(eigeneRegeln())?'':'version'}catch{return 'netz'}
 try{const [r]=await Promise.race([Promise.all([regelnLaden(h),eigeneLaden(h)]),frist]);return h.zu?'weg':regelnOk(r)?'':'version'}
 catch(e){if(e.code!=='netz')laden();return e.code==='nicht_mitglied'?'weg':'netz'}}
async function dokumente(h){const neu=new Map;h.seit=new Set;let n=0,alle=0;
 do{const r=await hole(sb.from('dokumente').select('pfad,inhalt,version',{count:'exact'}).eq('haushalt_id',h.id).order('pfad').range(n,n+999));if(h.zu)return;alle=r.count??0;for(const x of r.data)neu.set(x.pfad,{v:x.inhalt,n:x.version});if(!r.data.length)break;n+=r.data.length}while(n<alle);
 // Was während des Ladens hereinkam, kann neuer sein als die geladenen Zeilen
 for(const p of h.seit){const c=h.docs.get(p),d=neu.get(p);if(c&&(!d||c.n>d.n))neu.set(p,c)}
 h.seit=null;const anders=c=>{const f=m=>kanon([...m].filter(([p])=>p.startsWith(c+'/')).sort(([a],[b])=>a<b?-1:1));return f(h.docs)!==f(neu)},cols=['zutaten','rezepte','app','items','plans'].filter(c=>!h.geladen||anders(c));h.docs=neu;h.geladen=true;merke(h);melde(h,cols)}
function nimm(h,p,v,n){if(n<=(h.docs.get(p)?.n||0))return false;h.docs.set(p,{v,n});h.seit?.add(p);merke(h);return true}
/* Stand für die Oberfläche: Serverstand, darüber alles noch nicht Gesendete */
function melde(h,cols){for(const c of cols){const fn=h.subs[c];if(!fn||h.zu)continue;const l=new Map;for(const [p,d] of h.docs)if(p.startsWith(c+'/'))l.set(p,d.v);for(const [p,e] of h.offen)if(p.startsWith(c+'/')&&!(eigenPfad(p)&&h.docs.get(p)?.n>e.basis))l.set(p,e.v);
  const docs=[];for(const [p,v] of l){const s=v&&sauber(p,v);if(s)docs.push({id:p.slice(c.length+1),data:()=>s})}fn({docs})}}
function meldeBald(h,p){(h.eq??=new Set).add(p.split('/')[0]);h.et??=setTimeout(()=>{const l=[...h.eq];h.eq=h.et=null;melde(h,l)},30)}

/* Erst abonnieren, dann laden. Das Abo der Datenbank steht erst mit der Systemmeldung, nicht schon mit SUBSCRIBED. */
function kanal(h){let vorbei=false,los,mal=0;h.wartet=new Promise(r=>los=r);setTimeout(()=>{vorbei=true;los()},2500);
 const doc=x=>{if(h.zu)return;if(x.errors?.length||!x.new?.pfad)return laden();
  // Beginnt die Zählung neu, war die Löschmarkierung schon aufgeräumt. Dann entscheidet der Stand der Datenbank.
  const c=h.docs.get(x.new.pfad);if(c&&!c.v&&x.new.inhalt&&x.new.version<=c.n)return laden();
  if(nimm(h,x.new.pfad,x.new.inhalt??null,x.new.version)&&!h.offen.has(x.new.pfad))meldeBald(h,x.new.pfad)},w={schema:'public',table:'dokumente',filter:'haushalt_id=eq.'+h.id};
 h.kanal=sb.channel('haushalt-'+h.id).on('postgres_changes',{...w,event:'INSERT'},doc).on('postgres_changes',{...w,event:'UPDATE'},doc)
  .on('postgres_changes',{event:'UPDATE',schema:'public',table:'haushalte',filter:'id=eq.'+h.id},()=>{if(!h.zu)pruefen().then(()=>h.zu||regelnLaden(h)).then(()=>seite==='start'&&einladungenLaden()).then(neuZeigen).catch(()=>laden())})
  .on('system',{},x=>{if(h.zu||x?.extension!=='postgres_changes'||x.status!=='ok')return;h.live=true;if(vorbei)laden();else{vorbei=true;los()}})
  .subscribe(s=>{if(h.zu)return;if(s==='SUBSCRIBED'){if(mal++)laden()}else h.live=false})}

/* ---- Schreiben ---- */
const kennung=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const stelle=(h,p,e)=>{h.offen.set(p,e);const {fest,...x}=e;e.fest=schreib(h.pre+p,x)};
const erledigt=(h,p)=>{h.offen.delete(p);entf(h.pre+p)};
function setze(h,p,v){if(h.zu||!pfadOk(p))return;const a=h.offen.get(p),neu=v==null?null:sauber(p,v);if(v!=null&&!neu)return console.error('Nicht gesendet, unerwarteter Inhalt: '+p);
 stelle(h,p,{v:neu,n:kennung(),basis:a?a.basis:h.docs.get(p)?.n||0,g:a?.g||[]});leiste();senden()}
let sendet=null;
function senden(){return sendet??=(async()=>{try{await Promise.resolve();const h=hh;if(!h||!sb||!sitz)return;let stau=false,pruefe='';const weg=new Set;
  while(!stau&&!h.zu&&h.offen.size){const l=[...h.offen.keys()].slice(0,4),r=await Promise.all(l.map(p=>sendeEins(h,p)));for(const x of r)if(x==='stau')stau=true;else if(x==='raus'||x==='zugriff'){stau=true;pruefe=x}else if(x)weg.add(x)}
  if(h.zu)return;stoerung=stau;if(weg.size){const t=TEXT[[...weg][0]]||TEXT.unbekannt;seite?app.toast(t):hinweis('Änderung nicht übernommen',t)}if(pruefe==='raus'||pruefe&&Date.now()-zuletzt>4000)laden()}finally{sendet=null;leiste()}})()}
async function sendeEins(h,p){const e=h.offen.get(p);if(!e)return '';const plan=p==='app/plan',ver=plan||eigenPfad(p);
 // Hat ein anderes Fenster das schon erledigt oder ersetzt, ist hier nichts mehr zu tun
 if(e.fest&&lies(h.pre+p)?.n!==e.n){h.offen.delete(p);laden();return ''}
 if(ver){const k=kanon(e.v);if(!e.g.includes(k)){e.g=[...e.g,k].slice(-8);stelle(h,p,e)}}
 let r;try{r=await rpc('dokument_speichern',{p_haushalt:h.id,p_pfad:p,p_inhalt:e.v,...(ver?{p_version:e.basis}:{})})}
 catch(x){if(h.zu)return '';if(x.code==='nicht_mitglied'){erledigt(h,p);return 'raus'}if(x.code==='zugriff'||x.code==='nicht_angemeldet')return 'zugriff';if(x.code==='netz'||x.code==='unbekannt')return 'stau';
  if(h.offen.get(p)?.n===e.n)erledigt(h,p);meldeBald(h,p);return x.code}
 if(h.zu)return '';const jetzt=h.offen.get(p),neuer=jetzt&&jetzt.n!==e.n;
 if(r.status==='gespeichert'){nimm(h,p,e.v,r.version);if(neuer)stelle(h,p,{...jetzt,basis:r.version,g:[]});else erledigt(h,p);if(h.docs.get(p)?.n>r.version){if(e.v&&!h.docs.get(p).v)laden();else meldeBald(h,p)}return ''}
 // Konflikt. War es nur die eigene Fassung, deren Antwort verloren ging, geht es darauf aufbauend weiter.
 nimm(h,p,r.inhalt,r.version);const k=r.inhalt&&kanon(r.inhalt);if(!r.inhalt||jetzt?.g.includes(k)){if(jetzt)stelle(h,p,{...jetzt,basis:r.version,g:[]});return ''}
 const mein=jetzt?.v||e.v,ohneC=x=>kanon({...x,c:0});erledigt(h,p);if(!plan){meldeBald(h,p);if(ohneC(mein)===ohneC(r.inhalt))return '';
  // Ein Rezepttext soll nicht verloren gehen, er wird zu einem weiteren Rezept. Bei Zutaten zählt der Stand der anderen, dort könnte ein Allergen dazugekommen sein.
  const rez=p.startsWith('rezepte/')&&!mein.weg;if(rez)setze(h,'rezepte/e-'+kennung(),{...mein,n:Array.from(mein.n).slice(0,64).join('')+' (deine Fassung)'});
  app.toast(rez?`„${mein.n}“ hat gleichzeitig jemand geändert. Deine Fassung liegt daneben.`:`„${mein.n}“ hat gleichzeitig jemand geändert. Prüfe bitte den neuen Stand.`);return ''}
 if(ohneC(mein)!==ohneC(r.inhalt)){h.konflikt=mein;app.toast('Jemand hat den Plan gerade geändert.')}
 sichern(h);meldeBald(h,p);return ''}

/* ---- Übernahme lokaler Daten: nur was im Haushalt noch fehlt, deshalb beliebig oft wiederholbar ---- */
function lokales(){const l=lies('wochentopf');if(!l)return null;const d={},pl=l.P&&sauber('app/plan',l.P);if(l.S)d['app/settings']=l.S;if(pl?.slots.some(x=>x.id))d['app/plan']=l.P;
 for(const [k,v] of Object.entries(l.I||{}))if(sauber('items/'+k,v)&&(v.k!=='chk'||pl&&v.v===pl.id))d['items/'+k]=v;for(const [k,v] of Object.entries(l.H||{}))if(sauber('plans/'+k,v))d['plans/'+k]=v;
 return Object.keys(d).length?d:null}
function uebernimm(){const h=hh,d=lokales();if(!h||!d)return 0;const da=p=>h.docs.has(p)||h.offen.has(p);let n=0;const plan=d['app/plan'];
 if(plan&&da('app/plan')){delete d['app/plan'];const akt=(h.offen.get('app/plan')||h.docs.get('app/plan')).v;if(akt?.id!==plan.id)d['plans/'+plan.id]=plan}
 for(const [p,v] of Object.entries(d))if(pfadOk(p)&&!da(p)){setze(h,p,p==='app/settings'?app.fix(v):p.startsWith('items/')?v:{...v,s:app.fix(v.s)});n++}
 melde(h,['app','items','plans']);return n}

/* ---- Kopfzeile ---- */
let kopf;
function leiste(){if(!kopf)return;const n=hh?.offen.size||0,unfest=hh&&[...hh.offen.values()].some(e=>!e.fest);
 const t=n&&(stoerung||!sitz)?`${n===1?'Eine Änderung wartet':n+' Änderungen warten'} auf Verbindung.${unfest?' Lass die Seite offen, dein Browser kann nichts zwischenspeichern.':''}`:hh&&stoerung?'Keine Verbindung. Der Stand kann veraltet sein.':'';
 const s=kopf.firstChild,b=kopf.lastChild;kopf.classList.toggle('stau',!!t);const l=hh?hh.name||'Haushalt':u?'Konto':'Anmelden';if(s.textContent!==t)s.textContent=t;if(b.textContent!==l){b.textContent=l;b.setAttribute('aria-label',hh?`Haushalt ${l}, Konto öffnen`:l)}}

/* ---- Dialog ---- */
let seite=null,meld='',falsch='',abbruch=false,mail='',f=null,danach='start',code=null,wen=null,notiz=null,tut=false;
const {hinweis,geh,zeig,neuZeigen}={hinweis(t,x){notiz=[t,x];geh('hinweis')},geh(s){seite=s;meld='';falsch='';zeig(true);if(s==='beitreten')wohinLaden()},
 zeig(anfang){const d=app.dlg,a=document.activeElement,drin=!anfang&&d.contains(a),sel=!drin?'':a.id?'#'+CSS.escape(a.id):a.dataset.a?`[data-a="${a.dataset.a}"]`+(a.dataset.v!=null?`[data-v="${CSS.escape(a.dataset.v)}"]`:''):'',y=d.scrollTop,py=d.querySelector('.pick')?.scrollTop;
  app.show(`<div class="rb konto">${SEITEN[seite]()}</div>`);d.setAttribute('aria-labelledby','ktitel');
  if(anfang)d.querySelector('#ktitel').focus();else{d.scrollTop=y;if(py)d.querySelector('.pick').scrollTop=py;if(sel)(d.querySelector(sel)||d.querySelector('#ktitel')).focus({preventScroll:true})}},
 /* Neuer Stand vom Server: nur Seiten ohne Eingabe neu zeichnen */
 neuZeigen(){if(seite==='start'&&!tut&&u)zeig()}};
/* Aus laufenden Aktionen heraus: Wer den Dialog inzwischen geschlossen hat, bekommt ihn nicht wieder aufgedrängt */
const weiter=s=>{if(!abbruch)geh(s)};
const titel=t=>`<h2 id="ktitel" tabindex="-1">${t}</h2>`,meldung=()=>`<p class="kmeld" id="kmeld" role="alert">${app.esc(meld)}</p>`;
const zu=(l='Schließen')=>app.btn('sec','close',l),zurueck=(v='start',l='Zurück')=>app.btn('sec','k-geh',l,`data-v="${v}"`);
const datum=s=>new Date(s).toLocaleDateString('de-DE',{weekday:'short',day:'numeric',month:'numeric'});
const feld=(id,l,x)=>`<label class="fld" for="${id}">${l}<span><input id="${id}" ${x}${falsch===id?' aria-invalid="true" aria-describedby="kmeld"':''}></span></label>`;
const REGELTEXT='<p>Allergien, Abneigungen, Ernährungsform und „kein Schwein“ gelten beim Planen für alle. Die anderen sehen sie als gemeinsame Regeln ohne Namen.</p><p><b>Trotzdem lässt sich erschließen, was von dir kommt:</b> zu zweit direkt, und auch zu dritt oder mehr, etwa wenn jemand dazukommt, austritt oder Angaben ändert und die Regeln danach anders aussehen. Deine Kalorien- und Makroziele sieht im Haushalt niemand. Rechnest du die Mengen nach deinem Ziel, fließt es in eine gemeinsame Summe ein.</p><p>Angaben zu Kindern sehen und ändern alle im Haushalt, mit Namen.</p>';
/* ---- Datenschutz, Export, Kontolöschung ---- */
const DS_STAND='28. Dezember 2026';let dsVor=null;
const datenschutz=()=>{const {esc}=app,wer=esc(cfg.betreiber||'Die Person, die dich eingeladen hat,'),k=cfg.kontakt?`Du erreichst ${cfg.betreiber?'ihn':'sie'} unter <b>${esc(cfg.kontakt)}</b>.`:'Schreib oder ruf einfach an, so wie du auch die Einladung bekommen hast.';
 return `<div class="kds"><p>Wochentopf ist ein privates, kostenloses Projekt für Familie und Freunde. Es gibt keine Werbung, keine Auswertung deines Verhaltens und keinen Verkauf von Daten.</p>
 <h3>Wer ist verantwortlich?</h3><p>${cfg.betreiber?wer:'Die Person, die dich eingeladen hat'}. ${k}</p>
 <h3>Was wird gespeichert?</h3><p><b>Ohne Konto:</b> Plan, Listen und Einstellungen bleiben im Speicher deines Browsers.</p><p><b>Mit Konto</b> liegen in der Datenbank:</p><ul><li>deine E-Mail-Adresse, dein Passwort (nur verschlüsselt als Prüfwert) und Zeitpunkte deiner Anmeldung</li><li>dein Profil: Allergien, Abneigungen, Ernährungsform und, wenn du willst, Kalorien- und Makroziele</li><li>dein Haushalt: Anzeigename, Pläne, Einkaufsliste, eigene Rezepte und Zutaten, Bewertungen, Märkte und eingetragene Filialen</li><li>Kinder, falls ihr sie anlegt: Rufname, Altersgruppe, Allergien und Abneigungen, kein Geburtsdatum</li><li>Rezepte, die du veröffentlichst: Text, die eigenen Zutaten darin, dein Anzeigename und wann du bestätigt hast, dass der Text von dir ist</li></ul><p>Auf deinem Gerät liegt eine Kopie, damit die App auch bei schlechtem Netz geht. Beim Abmelden wird sie entfernt. Was du ohne Konto oder ohne Haushalt planst, liegt nur in deinem Browser und bleibt dort, auch Allergien, die du dabei einträgst. Beim Löschen des Kontos kannst du es mit entfernen. Cookies nutzt die App nicht.</p>
 <h3>Wofür?</h3><p>Nur um Essen zu planen, das zu allen passt, und um Plan und Liste zu teilen. Allergien sind Gesundheitsangaben. Sie werden nur mit deiner ausdrücklichen Einwilligung gespeichert (Art. 6 Abs. 1 a und Art. 9 Abs. 2 a DSGVO). E-Mail-Adresse und Passwort braucht das Konto, um zu funktionieren (Art. 6 Abs. 1 b DSGVO).</p>
 <h3>Wer sieht es?</h3>${REGELTEXT}<p><b>Öffentliche Rezepte</b> sehen alle, die ein Konto haben, zusammen mit deinem Anzeigenamen. Veröffentlicht wird nur, was du einzeln freigibst. Du kannst es zurückziehen, Kopien in anderen Haushalten bleiben ohne deinen Namen bestehen. Blendet der Betreiber ein Rezept aus, bleibt nach dem Zurückziehen nur eine leere Sperrmarke.</p><p>${wer} betreibt die App und kann technisch auf die Datenbank zugreifen. Dein Passwort ist nicht lesbar.</p>
 <h3>Wo liegt es?</h3><ul><li><b>Supabase</b> speichert Konten und Daten in Frankfurt am Main.</li><li><b>Cloudflare</b> liefert die Seiten aus. Dabei wird deine IP-Adresse verarbeitet, das ist technisch nötig (Art. 6 Abs. 1 f DSGVO: sicherer Betrieb der App).</li></ul><p>Beide Anbieter sitzen außerhalb der EU oder haben dort Unternehmensteile. Ein Zugriff von dort ist nicht ganz ausgeschlossen. Sie führen eigene technische Protokolle, auch mit IP-Adressen.</p><p>Links zu Prospekten führen zu den Seiten der Märkte. Erst wenn du darauf tippst, erfahren sie davon.</p>
 <h3>Wie lange?</h3><p>Bis du es löschst. Einladungslinks gelten 7 Tage. Löschst du dein Konto, sind Profil, Mitgliedschaft, öffentliche Rezepte und Anmeldung sofort aus der Datenbank entfernt. Gemeinsame Daten bleiben für die anderen im Haushalt. Geht die letzte Person, werden sie gelöscht. Technische Protokolle und Sicherungen der Anbieter können kurz darüber hinaus bestehen.</p>
 <h3>Deine Rechte</h3><p>Du kannst deine Daten ansehen, berichtigen, mitnehmen und löschen, das meiste direkt unter „Konto“. Du kannst deine Einwilligung jederzeit zurückziehen, das gilt dann für die Zukunft: im Profil oder indem du dein Konto löschst. Außerdem kannst du verlangen, dass die Verarbeitung eingeschränkt wird, ihr widersprechen und dich bei einer Datenschutz-Aufsichtsbehörde beschweren.</p>
 <p class="dim">Stand: ${DS_STAND}</p></div>`};
/* Alles frisch aus der Datenbank, genau das, was diese Person lesen darf */
async function datenSammeln(){const alle=async(t,o)=>{const l=[];for(let n=0;;){const r=await hole(sb.from(t).select('*').order(o).range(n,n+999));l.push(...r.data);n+=r.data.length;if(r.data.length<1000)return l}};
 const {data:s}=await sb.auth.getSession(),wer=u?.id;if(!s.session||s.session.user.id!==wer)throw new Fehler('zugriff');
 const [p,h,m,k,d]=await Promise.all([alle('profile','user_id'),alle('haushalte','id'),alle('mitglieder','beigetreten_am'),alle('kinder','erstellt_am'),alle('dokumente','pfad')]);if(u?.id!==wer)throw new Fehler('zugriff');
 const oe=[];for(;;){const n=oe.at(-1),r=await rpc('rezepte_stoebern',{p_art:'mein',p_vor:n?.geaendert_am||null,p_vor_id:n?.id||null});oe.push(...r.rezepte);if(!r.mehr)break}if(u?.id!==wer)throw new Fehler('zugriff');
 return {app:'Wochentopf',erstellt_am:new Date().toISOString(),konto:{id:wer,email:u.email,angelegt_am:s.session.user.created_at||null},profil:p[0]||null,oeffentliche_rezepte:oe.map(x=>({name:x.von,erstellt_am:x.erstellt_am,geaendert_am:x.geaendert_am,selbst_verfasst_bestaetigt_am:x.bestaetigt_am,ausgeblendet:x.aus,inhalt:x.inhalt})),
  haushalt:h[0]?{name:h[0].name,erstellt_am:h[0].erstellt_am,mitglieder:m.map(x=>({anzeigename:x.anzeigename,rolle:x.rolle,beigetreten_am:x.beigetreten_am,...(x.user_id===wer?{ich:true}:{})})),kinder:k.map(({haushalt_id,...x})=>x),
   dokumente:d.filter(x=>x.inhalt).map(x=>({pfad:x.pfad,inhalt:x.inhalt,geaendert_am:x.geaendert_am}))}:null}}
function herunterladen(name,text){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'application/json'}));a.href=url;a.download=name;a.hidden=true;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
const dsLink=()=>app.btn('lnk','k-ds','Datenschutzhinweis lesen');
function profilKurz(){if(!profil)return 'Noch nicht ausgefüllt.';const a=profil.allergien.map(allergieName),d=profil.abneigungen.length;return app.esc(`${a.length?'Allergien: '+a.join(', '):'Keine Allergien'}. ${app.DIET[profil.ernaehrungsform]||''}${profil.kein_schwein?', kein Schwein':''}.${d?` ${d===1?'Eine Zutat':d+' Zutaten'} magst du nicht.`:''}${profil.ziele?.on?` Ziel: ${Number(profil.ziele.kcal).toLocaleString('de-DE')} kcal am Tag.`:''}`)}
/* ---- Einladungslinks ----
   Der Code steht hinter dem #, wird also nie an einen Server geschickt. Er bleibt auf dem Gerät, bis er benutzt ist oder abläuft. */
const linkAdresse=(art,c)=>`${location.origin}${location.pathname}#${art}=${c}`;
function linkLesen(){const x=/^#(einladung|konto)=([0-9A-Za-z-]{12,20})$/.exec(location.hash);if(!x)return false;schreib(L,{art:x[1],code:x[2],at:Date.now()});history.replaceState(null,'',location.pathname+location.search);return true}
const linkDa=()=>{const l=lies(L);if(!l)return null;if(!['einladung','konto'].includes(l.art)||!/^[0-9A-Za-z-]{12,20}$/.test(l.code)||!(Date.now()-l.at<7*864e5)){entf(L);return null}return l};
/* Führt von einem Link an die richtige Stelle, je nachdem ob schon ein Konto oder Haushalt da ist */
function linkFolgen(){const l=linkDa();if(!l)return false;if(!u){geh('registrieren');return true}
 if(l.art==='konto'){entf(L);hinweis('Du hast schon ein Konto','Der Link ist für Leute ohne Konto. Er ist noch unbenutzt, du kannst ihn weitergeben.');return true}
 if(hh){entf(L);hinweis('Du bist schon in einem Haushalt',`Du gehörst zu „${hh.name}“. Willst du der Einladung folgen, verlasse ihn zuerst und öffne den Link danach noch einmal.`);return true}
 mitProfil('beitreten');return true}
/* Zeigt vor der Zustimmung, wohin der Link führt */
let wohin=null;async function wohinLaden(){const l=linkDa(),wer=u?.id;if(l?.art!=='einladung'||hh||!sitz||wohin?.code===l.code)return;try{const r=await rpc('einladung_ansehen',{p_code:l.code});if(u?.id!==wer)return;wohin={code:l.code,...r};if(seite==='beitreten'&&!tut)zeig()}catch{}}
const wohinText=()=>{const l=linkDa();if(!wohin||wohin.code!==l?.code||f.code.replace(/[^0-9a-z]/gi,'').toUpperCase()!==l.code.replace(/-/g,'').toUpperCase())return '';return wohin.status==='gueltig'?`<p class="khin"><b>${app.esc(wohin.von)}</b> lädt dich in den Haushalt <b>„${app.esc(wohin.haushalt)}“</b> ein. Kennst du die Person nicht, tritt nicht bei.</p>`:wohin.status==='code_ungueltig'?'<p class="khin"><b>Diese Einladung gilt nicht mehr.</b> Bitte um einen neuen Link.</p>':''};
const linkBox=(e,art,wer)=>`<p>Schick diesen Link nur ${wer}. Er gilt bis ${datum(e.gueltig_bis)} für eine Person und wird nur jetzt angezeigt.</p><p class="klink" id="${art==='konto'?'kontolink':'hauslink'}">${app.esc(linkAdresse(art,e.code))}</p>${/^[0-9a-f]{8}-/.test(location.hostname)?'<p class="dim">Du bist gerade in einer Vorschau. Der Link führt deshalb hierher und nicht zur Hauptadresse.</p>':''}<div class="row">${navigator.share?app.btn('go','k-teile','Link teilen',`data-v="${art}"`):''}${app.btn(navigator.share?'sec':'go','k-linkkopie','Link kopieren',`data-v="${art}"`)}</div>`;
const einladungText=art=>art==='konto'?'Hier ist dein Link für Wochentopf, unseren Essensplaner. Damit legst du dir ein eigenes Konto an:':`Hier ist dein Link für unseren Haushalt „${hh?.name||''}“ in Wochentopf, dem Essensplaner:`;
function betreiberTeil(){if(!betreiber)return '';const {btn,esc}=app,offen=links.filter(e=>new Date(e.gueltig_bis)>new Date());
 return `<section class="ks"><h3>Freunde mit eigenem Haushalt</h3>${linkNeu?linkBox(linkNeu,'konto','der Person, die ein eigenes Konto bekommen soll'):'<p class="dim">Mit diesem Link legt jemand ein eigenes Konto an und plant für sich. Deinen Haushalt sieht die Person nicht. Nur du kannst solche Links erstellen.</p>'}<div class="row">${btn(linkNeu?'sec':'go','k-kontolink',linkNeu?'Weiteren Link erstellen':'Link für Freunde erstellen')}</div>
 ${offen.length?`<ul class="kl">${offen.map(e=>`<li><span>Offener Link${linkNeu?.id===e.id?' (dieser)':''}<br><small class="dim">erstellt ${datum(e.erstellt_am)}, gültig bis ${datum(e.gueltig_bis)}</small></span>${btn('lnk','k-kontoweg','Widerrufen',`data-v="${esc(e.id)}"`)}</li>`).join('')}</ul>`:''}</section>`}
function haushaltTeil(){const {esc,btn}=app;if(!hh)return `${linkDa()?.art==='einladung'?`<section class="ks khin"><p><b>Du hast eine Einladung in einen Haushalt.</b></p><div class="row">${btn('go','k-einladung','Einladung ansehen')}</div></section>`:''}<section class="ks"><h3>Haushalt</h3><p>Plant zusammen: Alle im Haushalt sehen denselben Plan und dieselbe Einkaufsliste.</p><div class="row">${btn('go','k-anlegen','Haushalt anlegen')}${btn('sec','k-beitreten','Mit Code beitreten')}</div></section>`;
 const chef=hh.ich?.rolle==='verwaltung',offene=einladungen.filter(e=>new Date(e.gueltig_bis)>new Date());
 return `<section class="ks"><h3>Haushalt „${esc(hh.name)}“</h3><ul class="kl">${hh.mitglieder.map(m=>`<li><span><b>${esc(m.anzeigename)}</b>${m.user_id===u.id?' (du)':''}${m.rolle==='verwaltung'?'<br><small class="dim">verwaltet den Haushalt</small>':''}</span>${chef&&m.user_id!==u.id?btn('lnk','k-entf','Entfernen',`data-v="${esc(m.user_id)}" aria-label="${esc(m.anzeigename)} entfernen"`):''}</li>`).join('')}</ul></section>
 <section class="ks"><h3>Kinder</h3>${hh.kinder.length?`<ul class="kl">${hh.kinder.map(k=>`<li><span><b>${esc(k.name)}</b><br><small class="dim">${ALTER[k.gruppe]?.[0]||''}, ${k.allergien.length?'Allergien: '+esc(k.allergien.map(allergieName).join(', ')):'keine Allergien'}</small></span>${btn('lnk','k-kind','Ändern',`data-v="${esc(k.id)}" aria-label="${esc(k.name)} ändern"`)}</li>`).join('')}</ul>`:'<p class="dim">Kinder brauchen kein Konto. Ihre Allergien gelten für den Plan, und ihre Portion richtet sich nach dem Alter.</p>'}<div class="row">${btn('sec','k-kind','Kind anlegen')}</div></section>
 ${chef?`<section class="ks"><h3>Einladen</h3>${code?`${linkBox(code,'einladung','der Person, die mit euch planen soll')}<p class="dim">Wer schon ein Konto hat, kann auch diesen Code eingeben:</p><p class="kcode num" id="kcode">${esc(code.code)}</p>`:`<p class="dim">Mit dem Link legt die Person ihr Konto selbst an und kommt in euren Haushalt. Sie sieht dann Plan, Liste und die gemeinsamen Regeln.</p>`}
 <div class="row">${btn(code?'sec':'go','k-code',code?'Weiteren Link erstellen':'Einladungslink erstellen')}</div>
 ${offene.length?`<ul class="kl">${offene.map(e=>`<li><span>Offene Einladung${code?.id===e.id?' (dieser Link)':''}<br><small class="dim">${e.konto_am?'Konto angelegt, noch nicht beigetreten, ':''}erstellt ${datum(e.erstellt_am)}, gültig bis ${datum(e.gueltig_bis)}</small></span>${btn('lnk','k-widerruf','Widerrufen',`data-v="${esc(e.id)}"`)}</li>`).join('')}</ul>`:''}</section>
 ${lokales()?`<section class="ks"><h3>Daten von diesem Gerät</h3><p class="dim">Dein Stand von vor dem Haushalt liegt noch auf diesem Gerät.</p><div class="row">${btn('sec','k-geh','In den Haushalt übernehmen','data-v="uebernahme"')}</div></section>`:''}`:''}
 <section class="ks"><div class="row">${btn('sec','k-geh','Haushalt verlassen','data-v="verlassen"')}</div></section>`}
/* Was auf der Seite stand, als sie zuletzt gezeichnet wurde. Nur das gilt als bestätigt: Tritt jemand aus, während sie offen ist,
   lehnt die Datenbank ab und die Seite zeigt den neuen Stand. */
let gezeigtAllein=false;
const SEITEN={
 hinweis:()=>`${titel(app.esc(notiz[0]))}<p>${app.esc(notiz[1])}</p><div class="row">${zu('In Ordnung')}</div>`,
 mail:()=>`${titel('Anmelden')}<p>Mit einem Konto plant ihr zu Hause gemeinsam.</p><form id="kf-mail" class="kf" novalidate>${feld('kmail','E-Mail-Adresse',`type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" value="${app.esc(mail)}"`)}${feld('kpass','Passwort','type="password" autocomplete="current-password"')}${meldung()}<div class="row"><button class="go">Anmelden</button>${zu('Abbrechen')}</div></form><p class="dim">Ein Konto bekommst du mit einem Einladungslink: einfach antippen. Passwort vergessen? Frag die Person, die dich eingeladen hat. Ohne Konto funktioniert die App wie bisher.</p>${dsLink()}`,
 registrieren:()=>{const l=linkDa();return `${titel('Konto anlegen')}<p>${l?.art==='konto'?'Du wurdest zu Wochentopf eingeladen. Mit einem Konto planst du für dich oder mit deinem eigenen Haushalt.':'Du wurdest in einen Haushalt eingeladen. Leg zuerst dein Konto an, danach zeigen wir dir, was ihr miteinander teilt.'}</p><form id="kf-neu" class="kf" novalidate>${feld('kmail','E-Mail-Adresse',`type="email" autocomplete="username" inputmode="email" autocapitalize="off" spellcheck="false" value="${app.esc(mail)}"`)}<p class="dim">Prüfe sie genau. Du meldest dich damit an, wir schicken keine Mail.</p>${feld('kneu',`Passwort, mindestens ${LANG} Zeichen`,'type="password" autocomplete="new-password"')}${feld('kneu2','Passwort wiederholen','type="password" autocomplete="new-password"')}${meldung()}<div class="row"><button class="go">Konto anlegen</button>${app.btn('sec','k-geh','Ich habe schon eins','data-v="mail"')}</div></form>${dsLink()}`},
 passwort:()=>`${titel(erst?'Eigenes Passwort vergeben':'Passwort ändern')}<p>${erst?'Dein Startpasswort kennt auch die Person, die dich eingeladen hat. Wähle jetzt ein eigenes.':'Danach musst du dich auf anderen Geräten neu anmelden.'} Es braucht mindestens ${LANG} Zeichen, zum Beispiel mehrere Wörter hintereinander.</p><form id="kf-pass" class="kf" novalidate><input type="email" autocomplete="username" value="${app.esc(u.email)}" readonly hidden>${erst?'':feld('kalt','Bisheriges Passwort','type="password" autocomplete="current-password"')}${feld('kneu','Neues Passwort','type="password" autocomplete="new-password"')}${feld('kneu2','Neues Passwort wiederholen','type="password" autocomplete="new-password"')}${meldung()}<div class="row"><button class="go">Speichern</button>${zurueck('start',erst?'Später':'Zurück')}</div></form>`,
 start:()=>`${titel('Konto und Haushalt')}<p>Angemeldet als <b>${app.esc(u.email)}</b></p>${meldung()}<section class="ks"><h3>Mein Profil</h3><p class="dim">${profilKurz()}</p><div class="row">${app.btn('sec','k-profil',profil?'Profil ändern':'Profil ausfüllen')}</div></section>${haushaltTeil()}${betreiberTeil()}<section class="ks">${u.start&&sitz?'<p>Du nutzt noch dein Startpasswort. Vergib am besten gleich ein eigenes.</p>':''}<div class="row">${app.btn('sec','k-pass','Passwort ändern')}${app.btn('sec','k-abmelden','Abmelden')}${zu()}</div></section><section class="ks"><h3>Meine Daten</h3><p class="dim">Als Datei mitnehmen, was über dich und euren Haushalt gespeichert ist, oder alles löschen.</p><div class="row">${app.btn('sec','k-export','Daten herunterladen')}${app.btn('sec','k-geh','Konto löschen','data-v="kontoweg"')}</div>${dsLink()}</section>`,
 datenschutz:()=>`${titel('Datenschutz')}${datenschutz()}<div class="row">${dsVor?zurueck(dsVor):zu()}</div>`,
 kontoweg:()=>{const allein=gezeigtAllein=!!hh&&hh.mitglieder.length<2,n=hh?.offen.size||0;return `${titel('Konto endgültig löschen?')}<p>Gelöscht werden deine E-Mail-Adresse, dein Passwort, deine öffentlichen Rezepte und dein Profil mit Allergien und Zielen. <b>Das lässt sich nicht rückgängig machen.</b></p>${!hh?'':allein?'<p><b>Du bist allein in deinem Haushalt.</b> Deshalb werden auch Plan, frühere Pläne, Listen, eigene Rezepte und Angaben zu Kindern gelöscht.</p>':`<p>Plan, Liste und Angaben zu Kindern bleiben für die anderen im Haushalt „${app.esc(hh.name)}“. Deine Allergien gelten dort dann nicht mehr.${hh.ich?.rolle==='verwaltung'?' Die Verwaltung geht an die Person, die am längsten dabei ist.':''}</p>`}${n?`<p><b>${n===1?'Eine Änderung ist':n+' Änderungen sind'} noch nicht gesendet und ${n===1?'geht':'gehen'} verloren.</b></p>`:''}<p>Willst du etwas behalten, lade vorher deine Daten herunter.</p><div class="row">${app.btn('sec','k-export','Daten herunterladen')}</div><form id="kf-weg" class="kf" novalidate><input type="email" autocomplete="username" value="${app.esc(u.email)}" readonly hidden>${feld('kalt','Zur Sicherheit dein Passwort','type="password" autocomplete="current-password"')}<label class="kok"><input id="klok" type="checkbox"><span>Auch den Plan ohne Konto löschen, der auf diesem Gerät liegt.</span></label>${meldung()}<div class="row"><button class="go">${allein?'Konto und Haushalt löschen':'Konto löschen'}</button>${zurueck('start','Behalten')}</div></form>`},
 profil:()=>{const {chip,esc}=app,z=f.ziele,num=(k,l,e)=>feld('kz_'+k,l,`inputmode="numeric" value="${z[k]||''}"`).replace('</span>',e+'</span>');
  return `${titel('Mein Profil')}${danach!=='start'?`<p class="khin">Fülle zuerst dein Profil aus. Danach kannst du ${danach==='anlegen'?'den Haushalt anlegen':'dem Haushalt beitreten'}.</p>`:''}<p class="dim">Allergien, Ernährung und Abneigungen gelten beim Planen, solange du angemeldet bist, mit und ohne Haushalt.</p>${lokaleAngaben()?`<div class="row">${app.btn('sec','k-lokal','Angaben von diesem Gerät übernehmen')}</div>`:''}<form id="kf-profil" class="kf" novalidate>
  <div role="group" aria-labelledby="kp1"><h3 id="kp1">Allergien und Unverträglichkeiten</h3><div class="chips">${chip('k-keine','1','Keine',f.keine)}${Object.entries(ALLERG).map(([k,v])=>chip('k-alg',k,v,f.allergien.includes(k))).join('')}</div>${app.zutatAllergie('k-alg','kqa',f.allergien,f.qa||'')}<p class="dim">Prüfe bei Allergien immer die Packung, auch auf Spuren.</p></div>
  <div role="group" aria-labelledby="kp2"><h3 id="kp2">Ernährung</h3><div class="chips">${Object.entries(app.DIET).map(([k,v])=>chip('k-diet',k,v,f.diet===k)).join('')}${chip('k-pork','1','Kein Schwein',f.pork)}</div></div>
  <div role="group" aria-labelledby="kp3"><h3 id="kp3">Mag ich nicht</h3><input id="kqd" type="search" placeholder="Zutat suchen" aria-label="Zutat suchen, die du nicht magst" value="${esc(f.q)}"><div class="chips pick" id="kld">${app.pickList('k-dis',f.dislikes,f.q)}</div></div>
  <div role="group" aria-labelledby="kp4"><h3 id="kp4">Tagesziele</h3><div class="chips">${chip('k-ziel','1','Mit Zielen',z.on)}${chip('k-ziel','0','Ohne Ziele',!z.on)}</div>${z.on?`<div class="chips" style="margin-top:14px">${app.zielChips('k-verteilung',z)}</div><div class="flds">${num('kcal','Kalorien','kcal')}${num('p','Eiweiß','g')}${num('c','Kohlenhydrate','g')}${num('f','Fett','g')}</div><p id="kzt">${app.macroTxt(z)}</p><p class="dim">Fürs Frühstück rechnet die App mit 25 %, für Mittag- und Abendessen mit 35 und 30 %. Plant ihr nur eins davon, sind es 40 %.</p><h3>Mengen im Haushalt</h3><div class="chips">${chip('k-teilen','0','Normale Portion',!z.teilen)}${chip('k-teilen','1','Nach meinem Ziel',z.teilen)}</div><p class="dim">${z.teilen?'Für dich wird so viel eingekauft und gekocht, wie zu deinem Ziel passt. Die anderen bekommen nur die Summe aller, die das eingeschaltet haben. <b>Dein Kalorienziel lässt sich daraus oft ausrechnen, zu zweit immer.</b> Du kannst es jederzeit wieder ausschalten.':'Für dich wird eine normale Portion eingekauft. Dein Ziel ändert nur, was du für dich angezeigt bekommst.'}</p>`:''}</div>
  <div class="kwer"><h3>Wer sieht das?</h3>${REGELTEXT}<p class="dim">Gespeichert wird bei Supabase. Wer diese App betreibt, kann technisch auf die Datenbank zugreifen.</p>${dsLink()}</div>
  ${profil?'':`<label class="kok"><input id="kok" type="checkbox" ${f.ok?'checked':''}><span>Ich bin einverstanden, dass Wochentopf diese Angaben, auch zu Allergien, speichert und in meinem Haushalt für gemeinsame Regeln nutzt.</span></label>`}
  ${meldung()}<div class="row"><button class="go">Profil speichern</button>${zurueck()}</div></form>${profil&&!hh?`<section class="ks"><p class="dim">Du kannst deine Einwilligung jederzeit zurückziehen. Dann wird dein Profil gelöscht.</p><div class="row">${app.btn('lnk','k-geh','Profil löschen','data-v="profilweg"')}</div></section>`:profil?'<p class="dim">Willst du deine Einwilligung zurückziehen, verlasse zuerst den Haushalt. Danach kannst du dein Profil hier löschen.</p>':''}`},
 kind:()=>{const {chip,esc}=app;return `${titel(f.neu?'Kind anlegen':'Angaben ändern')}<p class="dim">Alle Erwachsenen im Haushalt sehen und ändern diese Angaben. Ein Geburtsdatum brauchen wir nicht.</p><form id="kf-kind" class="kf" novalidate>${feld('kkn','Rufname',`maxlength="40" autocomplete="off" value="${esc(f.name)}"`)}
  <div role="group" aria-labelledby="kk1"><h3 id="kk1">Alter</h3><div class="chips">${Object.entries(ALTER).map(([k,v])=>chip('k-gruppe',k,v[0],f.gruppe===k)).join('')}</div>${f.gruppe==='baby'?'<p style="margin-top:10px"><b>Die Rezepte sind nichts für Babys.</b> Sie enthalten Salz und teils Honig. Deshalb plant die App unter 1 Jahr keine Portion ein. Eingetragene Allergien gelten trotzdem für den Plan.</p>':'<p class="dim">Danach richtet sich die Portion. Wird das Kind älter, passe die Gruppe an.</p>'}</div>
  <div role="group" aria-labelledby="kk2"><h3 id="kk2">Allergien und Unverträglichkeiten</h3><div class="chips">${chip('k-keine','1','Keine',f.keine)}${Object.entries(ALLERG).map(([k,v])=>chip('k-alg',k,v,f.allergien.includes(k))).join('')}</div>${app.zutatAllergie('k-alg','kqa',f.allergien,f.qa||'')}<p class="dim">Prüfe bei Allergien immer die Packung, auch auf Spuren.</p></div>
  <div role="group" aria-labelledby="kk3"><h3 id="kk3">Mag es nicht</h3><p class="dim">Diese Zutaten fallen für alle weg. Trag nur ein, was gar nicht geht.</p><input id="kqd" type="search" placeholder="Zutat suchen" aria-label="Zutat suchen, die das Kind nicht mag" value="${esc(f.q)}"><div class="chips pick" id="kld">${app.pickList('k-dis',f.dislikes,f.q)}</div></div>
  ${f.neu?`<label class="kok"><input id="kok" type="checkbox" ${f.ok?'checked':''}><span>Ich bin sorgeberechtigt oder habe das mit den Eltern abgesprochen. Wochentopf darf diese Angaben, auch zu Allergien, speichern und für unseren Haushalt nutzen.</span></label>`:''}
  ${meldung()}<div class="row"><button class="go">Speichern</button>${f.neu?'':app.btn('sec','k-geh','Löschen','data-v="kindweg"')}${zurueck()}</div></form>`},
 kindweg:()=>`${titel(`${app.esc(f.name)} löschen?`)}<p>Name, Alter, Allergien und Abneigungen werden gelöscht. Neue Pläne berücksichtigen sie dann nicht mehr.</p>${meldung()}<div class="row">${app.btn('go','k-kindweg','Löschen')}${zurueck('kind','Behalten')}</div>`,
 profilweg:()=>`${titel('Profil löschen?')}<p>Deine Allergien, Abneigungen, Ernährungsform und Ziele werden aus deinem Konto gelöscht. Für einen Haushalt musst du sie dann neu angeben.</p>${meldung()}<div class="row">${app.btn('go','k-profilweg','Profil löschen')}${zurueck('profil','Behalten')}</div>`,
 anlegen:()=>`${titel('Haushalt anlegen')}<p>Du verwaltest den Haushalt und kannst danach andere einladen.</p><form id="kf-anlegen" class="kf" novalidate>${feld('khn','Name des Haushalts',`maxlength="60" autocomplete="off" value="${app.esc(f.haus)}"`)}${feld('kan','So sehen dich die anderen',`maxlength="40" autocomplete="given-name" placeholder="z. B. dein Vorname" value="${app.esc(f.ich)}"`)}${meldung()}<div class="row"><button class="go">Haushalt anlegen</button>${zurueck()}</div></form>`,
 beitreten:()=>`${titel('Einem Haushalt beitreten')}${wohinText()}<section class="kinfo"><h3>Bevor du beitrittst</h3>${REGELTEXT}<p>Danach arbeitest du mit dem Plan und der Liste des Haushalts. Dein bisheriger Stand bleibt auf diesem Gerät, wird aber nicht geteilt.</p></section><p class="dim">Deine Angaben: ${profilKurz()}</p><form id="kf-beitreten" class="kf" novalidate>${feld('kec','Einladungscode',`autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="XXXX-XXXX-XXXX" value="${app.esc(f.code)}"`)}${feld('kan','So sehen dich die anderen',`maxlength="40" autocomplete="given-name" placeholder="z. B. dein Vorname" value="${app.esc(f.ich)}"`)}
  <label class="kok"><input id="kok" type="checkbox" ${f.ok?'checked':''}><span>Ich habe den Hinweis gelesen und bin einverstanden, dass meine Angaben in die gemeinsamen Regeln einfließen.</span></label>${meldung()}<div class="row"><button class="go">Beitreten</button>${zurueck()}</div></form>`,
 uebernahme:()=>{const d=lokales()||{},n=p=>Object.keys(d).filter(k=>k.startsWith(p)).length,h=n('plans/'),l=[d['app/plan']&&'deinen Plan samt Haken',h&&(h===1?'einen früheren Plan':h+' frühere Pläne'),n('items/')&&'eigene Artikel, Preise und Favoriten','Budget, Märkte und Planeinstellungen'].filter(Boolean);
  return `${titel('Daten von diesem Gerät übernehmen?')}<p>Du kannst deinen bisherigen Stand in den Haushalt „${app.esc(hh?.name||'')}“ kopieren:</p><ul>${l.map(x=>`<li>${x}</li>`).join('')}</ul><p>Allergien, Abneigungen, Ernährungsform und Ziele werden dabei nicht kopiert. Was im Haushalt schon da ist, bleibt unverändert. Auf diesem Gerät ändert sich an deinem alten Stand nichts.</p>${meldung()}<div class="row">${app.btn('go','k-uebernehmen','Übernehmen')}${app.btn('sec','k-geh','Nicht übernehmen','data-v="start"')}</div>`},
 verlassen:()=>{const allein=gezeigtAllein=!!hh&&hh.mitglieder.length<2,n=hh?.offen.size;return `${titel(allein?'Haushalt endgültig löschen?':'Haushalt verlassen?')}${allein?'<p><b>Du bist allein in diesem Haushalt.</b> Wenn du gehst, werden Plan, frühere Pläne, Listen, eigene Rezepte und Angaben zu Kindern für immer gelöscht. Das lässt sich nicht rückgängig machen.</p>':`<p>Du siehst danach den gemeinsamen Plan und die Liste nicht mehr. Für die anderen bleibt alles da${hh?.ich?.rolle==='verwaltung'?'. Die Verwaltung geht an die Person, die am längsten dabei ist':''}. Offene Einladungen verfallen. Angaben zu Kindern bleiben im Haushalt.</p>`}<p>Dein Profil bleibt in deinem Konto. Auf diesem Gerät gilt wieder dein Stand von vor dem Haushalt.</p>${n?`<p><b>${n===1?'Eine Änderung ist':n+' Änderungen sind'} noch nicht gesendet und ${n===1?'geht':'gehen'} dabei verloren.</b></p>`:''}${meldung()}<div class="row">${app.btn('go','k-verlassen',allein?'Verlassen und alles löschen':'Haushalt verlassen')}${zurueck('start','Bleiben')}</div>`},
 entfernen:()=>{const m=hh?.mitglieder.find(x=>x.user_id===wen);return `${titel(`${app.esc(m?.anzeigename||'Person')} entfernen?`)}<p>Die Person kann dann sofort nichts mehr im Haushalt lesen oder ändern. Offene Einladungen verfallen. Für eine Rückkehr braucht sie einen neuen Code.</p>${meldung()}<div class="row">${app.btn('go','k-entfernen','Entfernen')}${zurueck('start','Abbrechen')}</div>`},
 abmelden:()=>{const n=hh?.offen.size||0;return `${titel('Trotzdem abmelden?')}<p><b>${n===1?'Eine Änderung ist':n+' Änderungen sind'} noch nicht gesendet.</b> Beim Abmelden ${n===1?'geht sie':'gehen sie'} verloren. Mit Verbindung werden Änderungen von selbst gesendet.</p>${meldung()}<div class="row">${zurueck('start','Angemeldet bleiben')}${app.btn('sec','k-abmelden2','Abmelden und verwerfen')}</div>`}
};
/* Eine Aktion zur Zeit, Fehler stehen verständlich im Dialog */
async function tu(fn,warte='Einen Moment …'){if(tut)return;tut=true;abbruch=false;meld=falsch='';const vor=seite,b=document.activeElement?.closest('.konto button')||app.dlg.querySelector('form.kf .go');
 if(b){b.textContent=warte;b.setAttribute('aria-disabled','true')}app.dlg.setAttribute('aria-busy','true');const alt=app.dlg.querySelector('.kmeld');if(alt)alt.textContent='';try{await fn()}catch(e){if(!(e instanceof Fehler))console.error(e);meld=TEXT[e.code]||TEXT.unbekannt;if(['nicht_mitglied','bereits_im_haushalt','mitglied_unbekannt','einladung_unbekannt','nur_verwaltung','letztes_mitglied'].includes(e.code))await laden()}
 finally{tut=false;app.dlg.removeAttribute('aria-busy')}if(seite===vor&&seite){zeig();if(falsch){const e=app.dlg.querySelector('#'+falsch);e?.focus();e?.select()}}else if(seite&&meld)zeig()}
const einladungenLaden=async()=>{const wer=u?.id;if(sitz&&wer){const b=await rpc('ist_betreiber').catch(()=>betreiber),l=b?(await hole(sb.from('kontoeinladungen').select('id,erstellt_am,gueltig_bis').is('eingeloest_am',null).is('widerrufen_am',null).order('erstellt_am'))).data:[];if(u?.id!==wer)return;betreiber=b===true;links=l;if(linkNeu&&!l.some(e=>e.id===linkNeu.id))linkNeu=null}
 if(hh?.ich?.rolle!=='verwaltung')return;einladungen=(await hole(sb.from('einladungen').select('id,erstellt_am,gueltig_bis,konto_am').is('eingeloest_am',null).is('widerrufen_am',null).order('erstellt_am'))).data;if(code&&!einladungen.some(e=>e.id===code.id))code=null};
let zv=null;const zielForm=z=>{z=z||{};const r={on:!!z.on};for(const k of ['kcal','p','c','f'])r[k]=Number.isFinite(z[k])?Math.round(Math.min(9999,Math.max(0,z[k]))):app.PROF[k];r.teilen=z.teilen===true;r.v=MAKRO[z.v]?z.v:Number.isFinite(z.kcal)?'eig':'aus';zv=anteile(r);return r};
function kindForm(id){const k=hh?.kinder.find(x=>x.id===id);f={id:k?.id||crypto.randomUUID(),neu:!k,name:k?.name||'',gruppe:k?.gruppe||'',allergien:[...(k?.allergien||[])],keine:!!k&&!k.allergien.length,dislikes:(k?.abneigungen||[]).filter(x=>Object.hasOwn(ING,x)),q:'',ok:!!k,version:k?.version||0}}
function profilForm(){const p=profil;f={allergien:[...(p?.allergien||[])],keine:!!p&&!p.allergien.length,dislikes:(p?.abneigungen||[]).filter(x=>Object.hasOwn(ING,x)),diet:Object.hasOwn(app.DIET,p?.ernaehrungsform||'')?p.ernaehrungsform:'alles',pork:!!p?.kein_schwein,ziele:zielForm(p?.ziele),ok:false,q:'',version:p?.version||0}}
/* Auf dem Gerät kann der Stand einer anderen Person liegen, deshalb nur auf ausdrücklichen Wunsch und nur ins leere Profil */
function lokaleAngaben(){const s=(lies('wochentopf')||{}).S;return !profil&&s&&(s.allergies?.length||s.dislikes?.length||s.noPork||s.diet&&s.diet!=='alles'||s.prof?.on)?s:null}
function lokalInsFormular(){const s=lokaleAngaben(),da=(o,l)=>Array.isArray(l)?l.filter(x=>typeof x==='string'&&Object.hasOwn(o,x)):[];if(!s)return;f.allergien=(Array.isArray(s.allergies)?s.allergies:[]).filter(allergieOk);f.keine=false;f.dislikes=da(ING,s.dislikes);f.diet=Object.hasOwn(app.DIET,s.diet||'')?s.diet:'alles';f.pork=!!s.noPork;f.ziele=zielForm(s.prof);meld='Angaben eingetragen. Prüfe sie, vor allem die Allergien, und speichere dann.'}
/* Einzige Stelle, die das Profil speichert. Die Version kommt immer aus der Datenbank und gehört zu dem Stand, mit dem das Formular geöffnet wurde. */
async function profilSpeichern(){const r=await rpc('profil_speichern',{p_allergien:f.allergien,p_abneigungen:f.dislikes,p_ernaehrungsform:f.diet,p_kein_schwein:f.pork,p_ziele:f.ziele.on?f.ziele:null,p_einwilligung:true,p_version:f.version});
 if(r.status!=='konflikt')return '';
 // Auf einem anderen Gerät geändert oder gelöscht: nichts überschreiben, den aktuellen Stand zeigen und neu bestätigen lassen
 profil=r.profil?{...profil,...r.profil,version:r.version}:null;profilForm();
 return profil?'Dein Profil wurde inzwischen auf einem anderen Gerät geändert. Oben steht jetzt dieser Stand, deine Eingaben sind nicht gespeichert. Prüfe alles und speichere noch einmal.':'Dein Profil wurde inzwischen auf einem anderen Gerät gelöscht. Deine Eingaben sind nicht gespeichert. Fülle es neu aus, wenn du es wieder anlegen willst.'}
const leer=()=>{const l=linkDa();return {haus:'Zuhause',ich:'',code:l?.art==='einladung'?l.code.toUpperCase():'',ok:false}};
const mitProfil=z=>{f=leer();if(profil)return geh(z);danach=z;profilForm();geh('profil')};
/* Unbekannte Adresse und falsches Passwort beantwortet der Dienst gleich, die App auch */
const LANG=10,anmeldeFehler=e=>{if(!e.status||e.status>=500)throw new Fehler('netz');if(e.status===429)throw new Fehler('viel')};
/* Startpasswort nach der Anmeldung, nur im Arbeitsspeicher und nur bis das eigene vergeben ist */
let erst='';
const roh=id=>app.dlg.querySelector('#'+id)?.value||'';
const abschied=async(text='Du bist abgemeldet.')=>{abgemeldet(true);await Promise.race([sb.auth.signOut({scope:'local'}).catch(()=>{}),new Promise(r=>setTimeout(r,3000))]);schluessel(AUTH).forEach(entf);if(!abbruch){seite=null;app.dlg.close()}const t=document.querySelector('#toast');if(app.dlg.contains(t))document.body.append(t);app.dlg.innerHTML='';app.toast(text)};
const AKTIONEN={
 konto:()=>{if(!u){return geh('mail')}geh('start');if(sitz)laden().then(einladungenLaden).then(neuZeigen).catch(()=>{});else{meld=TEXT.netz;zeig()}},
 'k-geh':v=>geh(v),'k-ds':()=>{dsVor=seite==='datenschutz'?dsVor:seite;geh('datenschutz')},
 'k-export':()=>tu(async()=>{const d=await datenSammeln();herunterladen(`wochentopf-daten-${new Date().toISOString().slice(0,10)}.json`,JSON.stringify(d,null,2));meld='Die Datei mit deinen Daten wird heruntergeladen. Sie enthält auch Allergien, bewahre sie gut auf.'},'Wird erstellt …'),
'k-pass':()=>geh('passwort'),
 'k-kind':v=>{if(!hh)return;kindForm(v);geh('kind')},'k-gruppe':v=>{f.gruppe=v;zeig()},'k-kindweg':()=>tu(async()=>{await rpc('kind_loeschen',{p_haushalt:hh.id,p_id:f.id});await laden();weiter('start');meld='Die Angaben sind gelöscht.'}),
 'k-profil':()=>{danach='start';profilForm();geh('profil')},'k-anlegen':()=>mitProfil('anlegen'),'k-beitreten':()=>mitProfil('beitreten'),
 'k-lokal':()=>{lokalInsFormular();zeig()},'k-keine':()=>{f.keine=!f.keine;if(f.keine)f.allergien=[];zeig()},'k-alg':v=>{if(v.startsWith('z_'))f.qa='';f.allergien=f.allergien.includes(v)?f.allergien.filter(x=>x!==v):[...f.allergien,v];if(f.allergien.length)f.keine=false;zeig()},
 'k-diet':v=>{f.diet=v;zeig()},'k-pork':()=>{f.pork=!f.pork;zeig()},'k-dis':v=>{f.dislikes=f.dislikes.includes(v)?f.dislikes.filter(x=>x!==v):[...f.dislikes,v];zeig()},'k-ziel':v=>{f.ziele.on=v==='1';zeig()},'k-teilen':v=>{f.ziele.teilen=v==='1';zeig()},'k-verteilung':v=>{zielSetzen(f.ziele,'v',v);zv=anteile(f.ziele);zeig()},
 'k-profilweg':()=>tu(async()=>{await rpc('profil_loeschen');profil=null;app.refresh();weiter('start');meld='Dein Profil ist gelöscht.'}),
 'k-code':()=>tu(async()=>{code=await rpc('einladung_erstellen',{p_haushalt:hh.id});await einladungenLaden().catch(()=>{});meld='Der Einladungslink ist erstellt.'}),
 'k-linkkopie':async v=>{const e=v==='konto'?linkNeu:code;if(!e)return;try{await navigator.clipboard.writeText(linkAdresse(v,e.code));meld='Link kopiert.'}catch{meld='Kopieren wurde vom Browser blockiert. Halte den Link gedrückt und kopiere ihn von Hand.'}zeig()},
 'k-teile':async v=>{const e=v==='konto'?linkNeu:code;if(e)try{await navigator.share({text:einladungText(v),url:linkAdresse(v,e.code)})}catch{}},
 'k-kontolink':()=>tu(async()=>{linkNeu=await rpc('konto_einladung_erstellen');await einladungenLaden().catch(()=>{});meld='Der Link ist erstellt.'}),
 'k-kontoweg':v=>tu(async()=>{await rpc('konto_einladung_widerrufen',{p_id:v});if(linkNeu?.id===v)linkNeu=null;await einladungenLaden();meld='Der Link gilt nicht mehr.'}),
 'k-einladung':()=>linkFolgen(),
 'k-widerruf':v=>tu(async()=>{await rpc('einladung_widerrufen',{p_haushalt:hh.id,p_id:v});if(code?.id===v)code=null;await einladungenLaden();meld='Die Einladung gilt nicht mehr.';app.dlg.querySelector('[data-a=k-code]')?.focus()}),
 'k-entf':v=>{wen=v;geh('entfernen')},'k-entfernen':()=>tu(async()=>{await rpc('mitglied_entfernen',{p_haushalt:hh.id,p_user:wen});code=null;weiter('start');await laden();await einladungenLaden();meld='Die Person ist nicht mehr im Haushalt.'}),
 'k-uebernehmen':()=>tu(async()=>{const x=await regelnFrisch();if(x)throw new Fehler('netz');const n=uebernimm();weiter('start');meld=n?'Dein Stand ist jetzt im Haushalt und wird an die anderen übertragen.':'Es war schon alles im Haushalt.'}),
 'k-verlassen':()=>tu(async()=>{const h=hh,allein=gezeigtAllein;await senden();await rpc('haushalt_verlassen',{p_haushalt:h.id,p_loeschen_bestaetigt:allein});code=null;if(!h.zu)raus();weiter('start');meld=allein?'Der Haushalt ist gelöscht.':'Du hast den Haushalt verlassen.'}),
 'k-abmelden':()=>tu(async()=>{if(hh?.offen.size)await senden();if(hh?.offen.size)weiter('abmelden');else await abschied()}),'k-abmelden2':()=>tu(abschied),
 'k-laden':()=>{sitz?laden():sitzung().catch(()=>{})}
};
const wert=id=>app.dlg.querySelector('#'+id)?.value.trim()||'';
const ZU='Die Registrierung ist noch nicht freigeschaltet. Sag bitte der Person Bescheid, die dich eingeladen hat.';
const ABSENDEN={
 'kf-mail':()=>{mail=wert('kmail');const password=roh('kpass');return tu(async()=>{if(!/^\S+@\S+\.\S+$/.test(mail)){falsch='kmail';throw new Fehler('mail')}if(!password){falsch='kpass';meld='Gib dein Passwort ein.';return}
  await lade();const {data,error}=await sb.auth.signInWithPassword({email:mail,password});
  if(error){anmeldeFehler(error);if(error.code==='email_not_confirmed'){meld='Dein Konto ist noch nicht freigeschaltet. Sag der Person Bescheid, die dich eingeladen hat.';return}falsch='kpass';meld='E-Mail-Adresse oder Passwort stimmt nicht.';return}
  await angemeldet(data.session);await einladungenLaden().catch(()=>{});erst=u?.start&&!abbruch?password:'';if(erst||abbruch||!linkFolgen())weiter(erst?'passwort':'start')},'Wird geprüft …')},
 'kf-neu':()=>{mail=wert('kmail');const password=roh('kneu'),l=linkDa();return tu(async()=>{if(!l){meld='Der Einladungslink ist abgelaufen. Bitte um einen neuen.';return}if(!/^\S+@\S+\.\S+$/.test(mail)){falsch='kmail';throw new Fehler('mail')}
  if(password.length<LANG){falsch='kneu';meld=`Das Passwort braucht mindestens ${LANG} Zeichen.`;return}if(password!==roh('kneu2')){falsch='kneu2';meld='Die beiden Passwörter sind verschieden.';return}
  await lade();const {data,error}=await sb.auth.signUp({email:mail,password,options:{data:{eigenes_passwort:true,einladung:l.code}}});
  if(error){const c=error.code;if(c==='user_already_exists'||c==='email_exists'){meld='Für diese Adresse gibt es schon ein Konto. Tippe auf „Ich habe schon eins“.';return}if(c==='weak_password'){falsch='kneu';meld='Dieses Passwort ist zu leicht zu erraten. Nimm ein längeres.';return}
   if(c==='signup_disabled'||c==='email_provider_disabled'){meld=ZU;return}if(c==='email_address_invalid'||c==='validation_failed'){falsch='kmail';throw new Fehler('mail')}
   // So meldet der Dienst, dass die Datenbank das Konto abgelehnt hat, siehe intern.konto_pruefen
   if(c==='unexpected_failure'||error.status===500){meld='Dieser Einladungslink gilt nicht mehr. Vielleicht ist er abgelaufen oder schon benutzt. Bitte um einen neuen.';return}anmeldeFehler(error);throw new Fehler('unbekannt')}
  if(!data.session){meld=ZU;return}
  await angemeldet(data.session);if(l.art==='konto')entf(L);if(!abbruch)mitProfil(l.art==='konto'?'anlegen':'beitreten')},'Wird angelegt …')},
 'kf-pass':()=>{const alt=erst||roh('kalt'),neu=roh('kneu'),wer=u?.id,fuer=app.dlg.querySelector('#kf-pass [type=email]').value;return tu(async()=>{
  if(!alt){falsch='kalt';meld='Gib dein bisheriges Passwort ein.';return}
  if(neu.length<LANG){falsch='kneu';meld=`Das neue Passwort braucht mindestens ${LANG} Zeichen.`;return}
  if(neu!==roh('kneu2')){falsch='kneu2';meld='Die beiden neuen Passwörter sind verschieden.';return}
  if(neu===alt){falsch='kneu';meld='Das neue Passwort muss anders sein als das bisherige.';return}
  // Wer nur das entsperrte Gerät in der Hand hat, soll das Passwort nicht ändern können
  if(!erst){const {error}=await sb.auth.signInWithPassword({email:u.email,password:alt});if(error){anmeldeFehler(error);falsch='kalt';meld='Das bisherige Passwort stimmt nicht.';return}}
  // Ein anderes Fenster kann inzwischen eine andere Person angemeldet haben
  const {data:jetzt}=await sb.auth.getSession();if(!u||u.id!==wer||u.email!==fuer||jetzt.session?.user.id!==wer)throw new Fehler('zugriff');
  const {error}=await sb.auth.updateUser({password:neu,current_password:alt,data:{eigenes_passwort:true}});
  if(error){anmeldeFehler(error);falsch='kneu';if(error.code==='weak_password')meld='Dieses Passwort ist zu leicht zu erraten. Nimm ein längeres.';else if(error.code==='same_password')meld='Das neue Passwort muss anders sein als das bisherige.';else throw new Fehler('unbekannt');return}
  erst='';u.start=false;const x=await sb.auth.signOut({scope:'others'}).catch(e=>({error:e}));weiter('start');meld='Dein neues Passwort gilt ab jetzt.'+(x.error?'':' Auf anderen Geräten musst du dich neu anmelden.')},'Wird gespeichert …')},
 'kf-weg':()=>{const pass=roh('kalt'),lokalWeg=!!app.dlg.querySelector('#klok')?.checked,allein=gezeigtAllein,wer=u?.id,fuer=u?.email;return tu(async()=>{
  if(!pass){falsch='kalt';meld='Gib dein Passwort ein.';return}if(!sitz)throw new Fehler('netz');
  // Frische Anmeldung: verlangt auch die Datenbank, siehe intern.frisch_angemeldet
  const {data,error}=await sb.auth.signInWithPassword({email:fuer,password:pass});if(error){anmeldeFehler(error);falsch='kalt';meld='Das Passwort stimmt nicht.';return}
  if(!u||u.id!==wer||data.user?.id!==wer)throw new Fehler('zugriff');
  try{await rpc('konto_loeschen',{p_ich:wer,p_haushalt_loeschen:allein})}catch(e){
   // Ging nur die Antwort verloren? Dann gibt es das Konto nicht mehr und auch hier muss alles weg.
   if(e.code!=='netz')throw e;const r=await sb.auth.getUser().catch(()=>null);if(!r?.error||![401,403,404].includes(r.error.status))throw e}
  if(lokalWeg)entf('wochentopf');abbruch=false;await abschied('Dein Konto ist gelöscht.');if(lokalWeg)app.haus(null)},'Wird gelöscht …')},
 'kf-profil':()=>tu(async()=>{const z=f.ziele;if(!f.keine&&!f.allergien.length){meld='Hast du Allergien? Wähle sie aus oder tippe auf „Keine“.';return}if(z.on&&!(z.kcal>=1200)){meld='Unter 1.200 kcal am Tag plant die App nicht. So niedrige Ziele gehören in ärztliche Begleitung.';return}if(!profil&&!f.ok)throw new Fehler('einwilligung_fehlt');
  const k=await profilSpeichern();if(k){meld=k;return}await laden();
  if(!profil)throw new Fehler('netz');f=leer();weiter(danach);if(danach==='start')meld='Dein Profil ist gespeichert.';danach='start'}),
 'kf-kind':()=>{f.name=wert('kkn');return tu(async()=>{if(!f.name){falsch='kkn';meld='Wie heißt das Kind?';return}if(!f.gruppe){meld='Wähle das Alter aus.';return}if(!f.keine&&!f.allergien.length){meld='Hat das Kind Allergien? Wähle sie aus oder tippe auf „Keine“.';return}if(!f.ok)throw new Fehler('einwilligung_fehlt');
  const r=await rpc('kind_speichern',{p_haushalt:hh.id,p_id:f.id,p_name:f.name,p_gruppe:f.gruppe,p_allergien:f.allergien,p_abneigungen:f.dislikes,p_einwilligung:true,p_version:f.version});await laden();
  if(r.status==='konflikt'){kindForm(f.id);meld='Jemand hat die Angaben inzwischen geändert. Oben steht jetzt dieser Stand, deine Eingaben sind nicht gespeichert. Prüfe alles und speichere noch einmal.';return}
  const n=f.name;weiter('start');meld=`${n} ist gespeichert.`})},
 'kf-anlegen':()=>{f.haus=wert('khn');f.ich=wert('kan');return tu(async()=>{await rpc('haushalt_anlegen',{p_name:f.haus,p_anzeigename:f.ich});entf(L);await laden();weiter(hh&&lokales()?'uebernahme':'start')})},
 'kf-beitreten':()=>{f.code=wert('kec');f.ich=wert('kan');return tu(async()=>{if(!f.code){falsch='kec';meld='Gib den Einladungscode ein.';return}if(!f.ok)throw new Fehler('einwilligung_fehlt');const r=await rpc('haushalt_beitreten',{p_code:f.code,p_anzeigename:f.ich,p_einwilligung:true});
  if(r.status==='code_ungueltig'){falsch='kec';meld='Dieser Code gilt nicht. Vielleicht ist er vertippt, abgelaufen oder schon benutzt. Bitte sonst um einen neuen.';return}if(r.status==='zu_viele_versuche'){meld='Zu viele Versuche. Probier es in einer Stunde wieder.';return}entf(L);await laden();weiter('start');meld='Willkommen im Haushalt.'})}
};

/* ---- Start ---- */
function start(a){app=a;Object.assign(app.A,AKTIONEN);
 kopf=document.createElement('header');kopf.id='kopf';kopf.innerHTML='<span role="status" class="dim"></span><button class="sec" data-a="konto"></button>';document.querySelector('main').before(kopf);document.body.style.height='auto';
 document.addEventListener('submit',e=>{const g=ABSENDEN[e.target.id];if(g&&!e.submitter?.dataset.a){e.preventDefault();g()}});
 document.addEventListener('input',e=>{const t=e.target;if(!f||!app.dlg.contains(t))return;if(t.id==='kqd'){f.q=t.value;app.dlg.querySelector('#kld').innerHTML=app.pickList('k-dis',f.dislikes,f.q)}if(t.id==='kqa'){f.qa=t.value;app.dlg.querySelector('#kqal').innerHTML=app.zutatListe('k-alg',f.allergien,f.qa)}if(t.id==='kok')f.ok=t.checked;if(t.id==='kkn')f.name=t.value;if(t.id==='khn')f.haus=t.value;if(t.id==='kan')f.ich=t.value;if(t.id==='kec')f.code=t.value;
  if(t.id.startsWith('kz_'))zv=app.zielTippen(f.ziele,'kz_',t,zv,app.dlg)});
 app.dlg.addEventListener('close',()=>{if(app.dlg.open)return;if(tut)abbruch=true;seite=null;erst='';code=null;linkNeu=null;app.dlg.querySelectorAll('input[type=password]').forEach(x=>{x.value=''});app.dlg.removeAttribute('aria-labelledby')});
 // Bekannter Haushalt steht sofort da, geprüft wird gleich danach
 const m=lies(M);if(m?.id){u={id:m.id,email:m.email||''};if(m.hid)betreten(m.hid)}leiste();
 const los=()=>(sitz?laden():sitzung()).catch(()=>{stoerung=true;leiste();if(hh&&!hh.geladen)app.refresh()});
 // Ohne Konto wird supabase-js erst beim Anmelden geladen
 const neuerLink=linkLesen(),geprueft=u||schluessel(AUTH).length?los():null;
 // Erst wenn klar ist, ob schon ein Konto und ein Haushalt da sind
 if(neuerLink)Promise.resolve(geprueft).then(()=>{if(!seite)linkFolgen()});
 // Ist gerade etwas offen, bleiben die Eingaben stehen. Die Einladung wartet dann unter „Konto“.
 addEventListener('hashchange',()=>{if(!linkLesen())return;if(app.dlg.open)app.toast('Einladung gemerkt. Du findest sie unter „Konto“.');else linkFolgen()});
 const wieder=()=>{if(u&&document.visibilityState==='visible'&&Date.now()-zuletzt>2000)los()};
 document.addEventListener('visibilitychange',wieder);addEventListener('online',()=>{zuletzt=0;wieder()});addEventListener('pageshow',e=>{if(e.persisted)wieder()});
 addEventListener('pagehide',()=>{if(hh)sichern(hh)});
 let t=0;setInterval(()=>{if(!u)return;t++;if(!sitz){if(t%3===0)los()}else{if(hh?.offen.size)senden();if(t%12===0&&document.visibilityState==='visible')nochDabei()}if(sitz&&t%4===0&&document.visibilityState==='visible'&&(stoerung||hh&&!hh.live))los()},5000)}
/* Öffentliche Rezepte. Ergebnis {ok} oder {fehler: Text}, damit die Oberfläche nichts abfangen muss */
async function teilen(was,a={}){const wer=u?.id;try{if(!sb||!sitz)await sitzung();if(!sitz||!u||wer&&u.id!==wer)throw new Fehler('zugriff');
  const f={liste:()=>rpc('rezepte_stoebern',{p_suche:a.suche||'',p_art:a.art||'alle',p_vor:a.nach?.geaendert_am||null,p_vor_id:a.nach?.id||null}),holen:()=>rpc('rezept_holen',{p_id:a.id}),stand:()=>rpc('rezept_stand',{p_quelle:a.quelle}),zurueck:()=>rpc('rezept_zurueckziehen',{p_id:a.id}),aus:()=>rpc('rezept_ausblenden',{p_id:a.id,p_aus:a.aus,p_sperren:!!a.sperren}),
   neu:()=>{if(!hh)throw new Fehler('nicht_mitglied');return rpc('rezept_veroeffentlichen',{p_haushalt:hh.id,p_quelle:a.quelle,p_inhalt:a.inhalt,p_selbst_verfasst:a.selbst===true})}};return {ok:await f[was]()}}
 catch(e){if(!(e instanceof Fehler))console.error(e);return {fehler:TEXT[e.code]||TEXT.unbekannt}}}
return {an,start,teilen,name:()=>hh?.ich?.anzeigename||'',kontakt:cfg.kontakt||'',regelnFrisch,eigen,angemeldet:()=>!!u,profilText:profilKurz};
})();
