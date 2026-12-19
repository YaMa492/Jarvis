/* Computersteuerung (über agent.py), Gedächtnis, 3D-Bereich */
let memory=load('jarvisMemory',[]),pending=0,three=null,lastTwo=null;
const note=t=>{add('mute',t);say(t)};

/* ---------- Gedächtnis: wird der KI mitgegeben ---------- */
const plainPost=post;
post=(url,body,signal)=>{
  if(url===CONFIG.CHAT_URL&&body.messages)body={messages:[{role:'system',content:'Du bist JARVIS: ruhig, höflich, etwas trockener Humor, sprich den Nutzer mit Sir an. Erfinde nichts. Gemerkt: '+(memory.join('; ')||'nichts')},...body.messages]};
  return plainPost(url,body,signal);
};

/* ---------- Computer ---------- */
async function agent(action,value){
  try{
    const r=await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,value})});
    const d=await r.json().catch(()=>({error:'agent.py läuft nicht.'}));
    add('mute',d.error??'Erledigt: '+action);
  }catch{add('mute','agent.py ist nicht erreichbar.')}
}
$('stop').addEventListener('click',()=>clearTimeout(pending));
function local(t){
  let m;
  if(m=t.match(/^merk(?:e)? dir[:,]? (.+)/i)){memory.push(m[1]);save('jarvisMemory',memory);note('Gemerkt, Sir.')}
  else if(/^vergiss alles/i.test(t)){if(confirm('Ganzes Gedächtnis löschen?')){memory=[];save('jarvisMemory',memory)}}
  else if(m=t.match(/^öffne (?:die )?(?:webseite |seite )?(\S+\.\S{2,}?)[.!]?$/i)){const u='https://'+m[1].replace(/^https?:\/\//,'');if(confirm('Öffnen: '+u+'?'))agent('url',u)}
  else if(m=t.match(/^(?:öffne|starte) (?:den |die |das )?(\S+?)[.!]?$/i)){if(confirm('Programm starten: '+m[1]+'?'))agent('app',m[1].toLowerCase())}
  else if(m=t.match(/^schreibe? (.+)/i)){if(confirm('Diesen Text tippen? Danach 4 Sekunden ins Zielfenster wechseln.\n\n'+m[1]))pending=setTimeout(()=>agent('type',m[1]),4000)}
  else if(m=t.match(/^(?:erstelle|baue) (?:ein )?3d[- ]?modell (?:von |eines |einer )?(.+)/i))build(m[1]);
  else return false;
  return true;
}
const sendToAI=$('form').onsubmit;
$('form').onsubmit=e=>{
  const t=$('input').value.trim();
  e.preventDefault();
  if(t&&local(t)){$('input').value='';return}
  sendToAI(e);
};
Object.assign(ACTIONS,{play:['Musik Start/Pause',()=>agent('key','playpause')],louder:['Lauter',()=>agent('key','volumeup')],
  quieter:['Leiser',()=>agent('key','volumedown')],model3d:['3D-Bereich öffnen',()=>open3d()]});
['play','louder','quieter','model3d'].forEach(k=>$('gAct').add(new Option(ACTIONS[k][0],k)));
listGestures();

/* ---------- 3D ---------- */
document.body.insertAdjacentHTML('beforeend',`<div id="d3" style="display:none;position:fixed;inset:8vh 8vw;z-index:5;background:rgba(2,14,24,.94);border:1px solid var(--c);padding:12px">
<label>STL laden <input type="file" id="stl" accept=".stl"></label> <button id="d3close">Schliessen</button>
<div class="mute">Ziehen oder zwei Hände: drehen. Mausrad oder Handabstand: zoomen.</div><div id="stage" style="height:calc(100% - 70px)"></div></div>`);
async function open3d(){
  $('d3').style.display='block';
  if(three)return three;
  try{
    const base='https://cdn.jsdelivr.net/npm/three@0.160.0';
    const T=await import(base+'/+esm'),{STLLoader}=await import(base+'/examples/jsm/loaders/STLLoader.js/+esm');
    const box=$('stage'),r=new T.WebGLRenderer({antialias:true,alpha:true}),scene=new T.Scene(),group=new T.Group();
    const cam=new T.PerspectiveCamera(45,box.clientWidth/box.clientHeight,.1,100);cam.position.z=8;
    r.setSize(box.clientWidth,box.clientHeight);box.append(r.domElement);
    const sun=new T.DirectionalLight(0xffffff,2);sun.position.set(3,5,4);scene.add(group,sun,new T.AmbientLight(0x6fd8ff,1));
    box.onpointermove=e=>{if(e.buttons){group.rotation.y+=e.movementX/100;group.rotation.x+=e.movementY/100}};
    box.onwheel=e=>{e.preventDefault();group.scale.multiplyScalar(e.deltaY<0?1.1:.9)};
    r.setAnimationLoop(()=>r.render(scene,cam));
    return three={T,STLLoader,group};
  }catch(e){add('mute','3D konnte nicht laden: '+e.message)}
}
$('d3close').onclick=()=>$('d3').style.display='none';
$('stl').onchange=async e=>{
  const f=e.target.files[0];if(!f||!await open3d())return;
  const {T,STLLoader,group}=three,geo=new STLLoader().parse(await f.arrayBuffer());
  geo.center();geo.computeBoundingSphere();
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color:0x6fd8ff}));
  mesh.scale.setScalar(2.5/geo.boundingSphere.radius);group.clear();group.scale.setScalar(1);group.add(mesh);
};
/* Modell aus Text: die KI liefert einfache Grundkörper */
async function build(what){
  if(!CONFIG.CHAT_URL){note('Dafür muss die KI verbunden sein.');return}
  if(!await open3d())return;
  try{
    const d=await(await post(CONFIG.CHAT_URL,{messages:[{role:'user',content:'Baue ein 3D-Modell von "'+what+'" aus höchstens 30 Grundkörpern. Antworte NUR mit einem JSON-Array: [{"shape":"box|sphere|cylinder","size":[x,y,z],"pos":[x,y,z],"rot":[x,y,z],"color":"#rrggbb"}]. Gesamtgrösse etwa 5.'}]})).json();
    const parts=JSON.parse((d.answer??d.choices[0].message.content).match(/\[[\s\S]*\]/)[0]);
    const {T,group}=three;group.clear();group.scale.setScalar(1);
    for(const p of parts.slice(0,30)){
      const geo=p.shape==='sphere'?new T.SphereGeometry(.5,32,16):p.shape==='cylinder'?new T.CylinderGeometry(.5,.5,1,32):new T.BoxGeometry(1,1,1);
      const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({color:p.color}));
      mesh.scale.set(...p.size);mesh.position.set(...p.pos);mesh.rotation.set(...(p.rot??[0,0,0]));group.add(mesh);
    }
  }catch{note('Das Modell liess sich nicht erzeugen, Sir.')}
}
window.twoHands=([a,b])=>{
  if(!three||$('d3').style.display==='none')return;
  const [l,r]=[a[8],b[8]].sort((p,q)=>q.x-p.x);
  const now={d:Math.hypot(r.x-l.x,r.y-l.y),x:(l.x+r.x)/2,y:(l.y+r.y)/2,a:Math.atan2(r.y-l.y,l.x-r.x)};
  if(lastTwo){const g=three.group;g.scale.multiplyScalar(now.d/(lastTwo.d||now.d));g.rotation.y-=(now.x-lastTwo.x)*5;g.rotation.x+=(now.y-lastTwo.y)*5;g.rotation.z-=now.a-lastTwo.a}
  lastTwo=now;
};
window.endTwo=()=>lastTwo=null;
button(document.querySelector('footer'),'3D',open3d);
