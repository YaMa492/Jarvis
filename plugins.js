/* Plugins (nur auf ausdrücklichen Befehl), Live-Bildschirm, Dateiverwaltung */
document.body.insertAdjacentHTML('beforeend',`
<dialog id="plDlg"><h2>Plugins</h2><p class="mute">Ein Plugin ist eine Cloudflare-Adresse. Es läuft nur, wenn du «verwende NAME …» sagst und bestätigst.</p>
<form id="plForm"><input id="plName" placeholder="Name, z. B. recherche" required><input id="plUrl" type="url" placeholder="https://…" required><button>Hinzufügen</button></form>
<ul id="plList"></ul><form method="dialog"><button>Schliessen</button></form></dialog>
<dialog id="wsDlg" style="width:min(900px,95vw)"><h2>Workspace</h2><video id="ws" autoplay muted playsinline style="width:100%;border:1px solid var(--line)"></video>
<div class="mute">Zeigt den Bildschirm, den du freigibst. Gesehen wird nur das, was du auswählst.</div><form method="dialog"><button>Schliessen</button></form></dialog>
<dialog id="flDlg"><h2>Dateien</h2><button id="flPick">Ordner wählen</button> <b id="flRoot" class="mute"></b>
<ul id="flList"></ul><form id="flForm"><input id="flName" placeholder="Neuer Ordner" required><button>Anlegen</button></form>
<form id="flNote"><input id="flFile" placeholder="Notiz.txt" required><input id="flText" placeholder="Inhalt" required><button>Speichern</button></form>
<form method="dialog"><button>Schliessen</button></form></dialog>`);

/* ---------- Plugins ---------- */
let plugins=load('jarvisPlugins',[]);
function listPlugins(){
  $('plList').replaceChildren(...plugins.map((p,i)=>{
    const li=document.createElement('li'),c=document.createElement('input');c.type='checkbox';c.checked=p.on;c.setAttribute('aria-label',p.name+' aktiv');
    c.onchange=()=>{p.on=c.checked;save('jarvisPlugins',plugins)};
    li.append(c,' '+p.name+' ');button(li,'Löschen',()=>{plugins.splice(i,1);save('jarvisPlugins',plugins);listPlugins()});return li}));
}
listPlugins();
$('plForm').onsubmit=e=>{e.preventDefault();plugins.push({name:$('plName').value.trim().toLowerCase(),url:$('plUrl').value,on:false});
  save('jarvisPlugins',plugins);listPlugins();e.target.reset()};
async function usePlugin(name,query){
  const p=plugins.find(x=>x.name===name.toLowerCase());
  if(!p)return note('Ein Plugin «'+name+'» gibt es nicht, Sir.');
  if(!p.on)return note('Das Plugin «'+name+'» ist ausgeschaltet.');
  if(!confirm('Plugin «'+p.name+'» ('+new URL(p.url).host+') verwenden?\nEs erhält nur diese Anfrage:\n\n'+query))return;
  try{
    const d=await(await plainPost(p.url,{query})).json();
    add('assistant',d.answer??JSON.stringify(d).slice(0,2000));
  }catch(e){add('mute','Plugin-Fehler: '+e.message)}
}

/* ---------- Live-Bildschirm ---------- */
$('wsDlg').onclose=()=>{$('ws').srcObject?.getTracks().forEach(t=>t.stop());$('ws').srcObject=null};
async function openWorkspace(){
  try{$('ws').srcObject=await navigator.mediaDevices.getDisplayMedia({video:true});$('wsDlg').showModal()}
  catch{add('mute','Bildschirmfreigabe abgebrochen.')}
}

/* ---------- Dateien (Ordner, den du freigibst) ---------- */
let root=null;
async function listFiles(){
  const names=[];for await(const [n,h] of root.entries())names.push(n+(h.kind==='directory'?'/':''));
  $('flRoot').textContent=root.name;$('flList').replaceChildren(...names.sort().map(n=>Object.assign(document.createElement('li'),{textContent:n})));
}
async function pick(){
  if(!window.showDirectoryPicker)return add('mute','Dateizugriff gibt es nur in Chrome oder Edge.');
  try{root=await showDirectoryPicker({mode:'readwrite'});listFiles()}catch{}
}
$('flPick').onclick=pick;
async function makeFolder(name){
  if(!root)return note('Wähle zuerst unter Dateien einen Ordner, Sir.');
  if(/[\\/:*?"<>|]/.test(name)||name==='..')return note('Der Name ist nicht erlaubt.');
  if(!confirm('Ordner «'+name+'» in «'+root.name+'» anlegen?'))return;
  await root.getDirectoryHandle(name,{create:true});listFiles();
}
$('flForm').onsubmit=e=>{e.preventDefault();makeFolder($('flName').value.trim());e.target.reset()};
$('flNote').onsubmit=async e=>{
  e.preventDefault();const n=$('flFile').value.trim();
  if(!root)return add('mute','Wähle zuerst einen Ordner.');
  if(/[\\/:*?"<>|]/.test(n))return add('mute','Der Name ist nicht erlaubt.');
  try{await root.getFileHandle(n)}catch{ // vorhandene Dateien werden nie überschrieben
    const w=await(await root.getFileHandle(n,{create:true})).createWritable();await w.write($('flText').value);await w.close();listFiles();e.target.reset();return}
  add('mute','«'+n+'» gibt es schon. Ich überschreibe nichts.');
};

/* ---------- Befehle und Leiste ---------- */
const before=local;
local=t=>{
  let m;
  if(m=t.match(/^verwende (?:das )?(\S+?)(?:-plugin)? (.+)/i)){usePlugin(m[1],m[2]);return true}
  if(m=t.match(/^(?:erstelle|lege) (?:einen )?ordner (.+?)(?: an)?[.!]?$/i)){makeFolder(m[1]);return true}
  if(/^(?:zeige?|öffne) (?:den )?bildschirm/i.test(t)){openWorkspace();return true}
  return before(t);
};
const foot=document.querySelector('footer');
document.querySelector('[data-v="Workspace"]').onclick=openWorkspace;
document.querySelector('[data-v="Plugins"]').onclick=()=>$('plDlg').showModal();
button(foot,'Dateien',()=>$('flDlg').showModal());
