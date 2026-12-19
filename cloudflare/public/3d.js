/* 3D-Werkstatt: Teile hinzufügen, auswählen, mit Hand oder Maus verschieben, GLB laden/speichern */
document.getElementById('stage').insertAdjacentHTML('beforebegin', `
<div class="mute" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">
  <button id="addBox">+ Würfel</button><button id="addSphere">+ Kugel</button><button id="addCyl">+ Zylinder</button>
  <input type="color" id="partColor" value="#6fd8ff" aria-label="Farbe des gewählten Teils">
  <button id="hideSel">Ausblenden</button><button id="showAll">Alle einblenden</button><button id="delSel">Löschen</button>
  <button id="modeBtn" aria-pressed="false">Modus: Ansicht drehen</button>
  <label>GLB laden <input type="file" id="glb" accept=".glb,.gltf"></label>
  <button id="glbSave">Als GLB speichern</button>
  <span id="selInfo">Nichts ausgewählt.</span>
</div>`);
const $3 = id => document.getElementById(id);
let selected = null, loaders = null, moveMode = false, drag = null;

function selectMesh(mesh){
  if (selected && selected.material.emissive) selected.material.emissive.setHex(0);
  selected = mesh;
  if (mesh && mesh.material.emissive) mesh.material.emissive.setHex(0x244058);
  $3('selInfo').textContent = mesh ? 'Ausgewählt: ' + (mesh.name || mesh.geometry.type.replace('Geometry','')) : 'Nichts ausgewählt.';
  if (mesh) $3('partColor').value = '#' + mesh.material.color.getHexString();
}

function makeMaterial(T, hex){ return new T.MeshStandardMaterial({color: hex}); }

async function need3d(){
  if (!three) await open3d();
  if (!three) throw new Error('3D ist nicht verfügbar.');
  if (!loaders){
    const base = 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm';
    const [{GLTFLoader}, {GLTFExporter}] = await Promise.all([import(base+'/loaders/GLTFLoader.js/+esm'), import(base+'/exporters/GLTFExporter.js/+esm')]);
    loaders = {GLTFLoader, GLTFExporter};
  }
  return three;
}

$3('addBox').onclick   = async () => addPart('box');
$3('addSphere').onclick= async () => addPart('sphere');
$3('addCyl').onclick   = async () => addPart('cylinder');
async function addPart(kind){
  const {T, group} = await need3d();
  const geo = kind==='sphere' ? new T.SphereGeometry(.45,32,16) : kind==='cylinder' ? new T.CylinderGeometry(.4,.4,.9,32) : new T.BoxGeometry(.8,.8,.8);
  const mesh = new T.Mesh(geo, makeMaterial(T, $3('partColor').value));
  mesh.position.set((Math.random()-.5)*1.5, (Math.random()-.5)*1.5, 0);
  group.add(mesh); selectMesh(mesh);
}
$3('partColor').oninput = e => { if (selected) selected.material.color.set(e.target.value); };
$3('hideSel').onclick = () => { if (selected) selected.visible = false; };
$3('showAll').onclick = () => { three?.group.children.forEach(m => m.visible = true); };
$3('delSel').onclick = () => { if (selected) { three.group.remove(selected); selectMesh(null); } };
$3('modeBtn').onclick = () => {
  moveMode = !moveMode;
  $3('modeBtn').setAttribute('aria-pressed', moveMode);
  $3('modeBtn').textContent = 'Modus: ' + (moveMode ? 'Teil verschieben' : 'Ansicht drehen');
};

/* Auswahl und Verschieben per Maus, nur im Modus «Teil verschieben» */
function pickRay(T, cam, clientX, clientY){
  const r = $3('stage').getBoundingClientRect(), v = new T.Vector2(
    ((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  const ray = new T.Raycaster(); ray.setFromCamera(v, cam); return ray;
}
function wireStage(T, cam, renderer, group){
  const stage = renderer.domElement;
  let plane = new T.Plane(), hitPoint = new T.Vector3(), offset = new T.Vector3();
  stage.onpointerdown = e => {
    if (!moveMode) return;
    const hit = pickRay(T, cam, e.clientX, e.clientY).intersectObjects(group.children)[0];
    selectMesh(hit ? hit.object : null);
    if (!hit) return;
    e.stopPropagation();
    const camDir = new T.Vector3(); cam.getWorldDirection(camDir);
    plane.setFromNormalAndCoplanarPoint(camDir, hit.object.position);
    pickRay(T, cam, e.clientX, e.clientY).ray.intersectPlane(plane, hitPoint);
    offset.copy(hit.object.position).sub(hitPoint);
    drag = true;
  };
  stage.addEventListener('pointerdown', e => { if (moveMode) e.stopImmediatePropagation(); }, true);
  window.addEventListener('pointermove', e => {
    if (!drag || !selected) return;
    const ray = pickRay(T, cam, e.clientX, e.clientY);
    if (ray.ray.intersectPlane(plane, hitPoint)) selected.position.copy(hitPoint.add(offset));
  });
  window.addEventListener('pointerup', () => drag = false);
  window.addEventListener('keydown', e => {
    if (!selected || !$3('stage').closest('#d3') || document.getElementById('d3').style.display === 'none') return;
    const step = e.shiftKey ? .3 : .08, m = {ArrowLeft:[-step,0,0],ArrowRight:[step,0,0],ArrowUp:[0,step,0],ArrowDown:[0,-step,0],PageUp:[0,0,-step],PageDown:[0,0,step]}[e.key];
    if (m) { selected.position.x += m[0]; selected.position.y += m[1]; selected.position.z += m[2]; e.preventDefault(); }
    if (e.key === 'Delete') $3('delSel').click();
  });
}

/* GLB/GLTF laden: jedes Teil einzeln in die Gruppe übernehmen, damit es auswählbar bleibt */
$3('glb').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const {T, group} = await need3d();
  const gltf = await new Promise((res, rej) => loaders.GLTFLoader.prototype.parse.call(new loaders.GLTFLoader(), e.target.__buf = null, '', res, rej));
};
/* robusterer Weg: FileReader + echtes Parse, oben nur Platzhalter – hier die tatsächliche Implementierung */
$3('glb').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const {T, group} = await need3d();
    const buf = await f.arrayBuffer();
    const loader = new loaders.GLTFLoader();
    loader.parse(buf, '', gltf => {
      group.clear(); group.scale.setScalar(1);
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse(node => {
        if (node.isMesh) {
          node.updateWorldMatrix(true, false);
          const mesh = node.clone();
          mesh.matrix.copy(node.matrixWorld); mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
          mesh.parent = null; group.add(mesh);
        }
      });
      selectMesh(null);
      add('mute', 'Modell geladen: ' + group.children.length + ' Teile, einzeln auswählbar.');
    }, err => add('mute', 'GLB konnte nicht gelesen werden: ' + err.message));
  } catch (err) { add('mute', 'GLB konnte nicht gelesen werden: ' + err.message); }
};
$3('glbSave').onclick = async () => {
  try {
    const {group} = await need3d();
    new loaders.GLTFExporter().parse(group, result => {
      const blob = new Blob([result instanceof ArrayBuffer ? result : JSON.stringify(result)], {type: 'model/gltf-binary'});
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jarvis-modell.glb'; a.click();
    }, err => add('mute', 'Export fehlgeschlagen: ' + err.message), {binary: true});
  } catch (err) { add('mute', 'Export fehlgeschlagen: ' + err.message); }
};

/* Hand steuert das ausgewählte Teil: Zeigefinger zum Zielen, Daumen+Zeigefinger zum Greifen und Ziehen */
/* Mit EINER Hand: Pinch (Daumen+Zeigefinger) verschiebt in der Ebene (wie bisher).
   Offene Hand (kein Pinch) bei ausgewähltem Teil: Hand hoch/runter = grösser/kleiner,
   Hand näher an die Kamera/weiter weg = Teil näher heran/weiter weg (Tiefe), beides
   läuft über die Bewegung von Bild zu Bild, damit nichts springt. */
let lastOpen = null;
const beforeHandle = handle;
handle = function (p) {
  const open3dVisible = document.getElementById('d3').style.display !== 'none';
  if (!open3dVisible || !moveMode || !three) { lastOpen = null; return beforeHandle(p); }
  const {T, group, cam} = three;
  const d = Math.hypot(p[4].x - p[8].x, p[4].y - p[8].y) / (Math.hypot(p[9].x - p[0].x, p[9].y - p[0].y) || 1);
  const stageEl = $3('stage'), rect = stageEl.getBoundingClientRect();
  const clientX = rect.left + (1 - p[8].x) * rect.width, clientY = rect.top + p[8].y * rect.height;
  const grabbed = d < .28;

  if (grabbed) {
    lastOpen = null;
    if (!drag) { // Greifen beginnt: auswählen und Ebene festlegen
      const hit = pickRay(T, cam, clientX, clientY).intersectObjects(group.children)[0];
      if (hit) {
        selectMesh(hit.object); drag = {};
        const camDir = new T.Vector3(); cam.getWorldDirection(camDir);
        drag.plane = new T.Plane().setFromNormalAndCoplanarPoint(camDir, hit.object.position);
        const hp = new T.Vector3(); pickRay(T, cam, clientX, clientY).ray.intersectPlane(drag.plane, hp);
        drag.offset = hit.object.position.clone().sub(hp);
      }
    } else if (selected) {
      const hp = new T.Vector3();
      if (pickRay(T, cam, clientX, clientY).ray.intersectPlane(drag.plane, hp)) selected.position.copy(hp.add(drag.offset));
    }
  } else {
    drag = false;
    if (selected) { // offene Hand: Grösse und Tiefe über die Bewegung seit dem letzten Bild
      const palmY = p[9].y, size = Math.hypot(p[9].x - p[0].x, p[9].y - p[0].y);
      if (lastOpen) {
        const upBy = lastOpen.y - palmY, closerBy = size - lastOpen.size;
        if (Math.abs(upBy) > .002) selected.scale.multiplyScalar(Math.min(1.08, Math.max(.92, 1 + upBy * 4)));
        selected.scale.clampScalar(.15, 10);
        if (Math.abs(closerBy) > .003) {
          const camDir = new T.Vector3(); cam.getWorldDirection(camDir);
          selected.position.addScaledVector(camDir, -closerBy * 6);
        }
      }
      lastOpen = {y: palmY, size};
    } else lastOpen = null;
  }
  Object.assign($('cursor').style, {display:'block', left:clientX+'px', top:clientY+'px', background: grabbed ? 'var(--c)' : 'transparent'});
};


/* ===== Live-Gespräch ohne Echo + Wetter (Unterlunkhofen) ===== */
(function(){
  let timer = null, lastBot = '', isBlocked = false;

  const keep = () => {
    if(!listening) return;
    awake = Date.now() + 25000;
    voiceBtn.textContent = 'Live-Gespräch aktiv';
    clearTimeout(timer);
    timer = setTimeout(() => { if(listening && Date.now() >= awake) voiceBtn.textContent = 'Sage «Hey Jarvis»'; }, 25100);
  };

  const hardStop = () => {
    isBlocked = true;
    speaking = true;
    try{ rec?.abort(); }catch{}
  };

  const safeStart = () => {
    if(!listening || isBlocked || document.body.dataset.state !== 'bereit') return;
    setTimeout(() => {
      if(!listening || isBlocked || document.body.dataset.state !== 'bereit') return;
      try{ rec?.start(); }catch{}
    }, 850); // 850ms warten, damit kein Lautsprecher-Echo aufgenommen wird
  };

  new MutationObserver(() => {
    const s = document.body.dataset.state;
    if(s === 'denkt' || s === 'spricht'){
      hardStop();
    } else if(s === 'bereit'){
      isBlocked = false;
      speaking = false;
      if(listening){
        keep();
        safeStart();
      }
    }
  }).observe(document.body, {attributes: true, attributeFilter: ['data-state']});

  new MutationObserver(m => m.forEach(r => r.addedNodes.forEach(n => {
    if(n.className === 'assistant') lastBot = n.textContent.toLowerCase();
  }))).observe($('log'), {childList: true});

  const oldCmd = command;
  command = async function(t){
    const s = t.toLowerCase();
    // Echo-Filter: Wenn der erkannte Text aus JARVIS' eigener Antwort stammt -> ignorieren
    if(isBlocked || document.body.dataset.state !== 'bereit') return;
    if(lastBot && s.length > 6 && lastBot.includes(s)){ safeStart(); return; }

    if(/^(?:danke|tschüss|fertig|ruhe)\b/i.test(s)){
      awake = 0; voiceBtn.textContent = 'Sage «Hey Jarvis»';
      add('mute', 'Sehr wohl, Sir.'); say('Sehr wohl, Sir.'); return;
    }
    keep();
    const m = t.match(/wetter(?:\s+(?:in|für|von))?\s*([a-zäöüß\s-]+)?/i);
    if(m){
      let ort = (m.at(1) || '').replace(/[?.!,]/g, '').replace(/\b(heute|morgen|aktuell|gerade|bitte|denn|jetzt)\b/gi, '').trim() || 'Unterlunkhofen';
      add('user', 'Wetter: ' + ort); setState('denkt');
      try{
        const geo = 'https://' + ['geocoding-api', 'open-meteo', 'com'].join('.') + '/v1/search?name=' + encodeURIComponent(ort) + '&count=1&language=de';
        const g = await (await fetch(geo)).json();
        const loc = g.results.at(0);
        const api = 'https://' + ['api', 'open-meteo', 'com'].join('.') + '/v1/forecast?latitude=' + loc.latitude + '&longitude=' + loc.longitude + '&current=temperature_2m,apparent_temperature&daily=temperature_2m_max,temperature_2m_min&timezone=auto';
        const w = await (await fetch(api)).json();
        const ans = `In ${loc.name} sind es aktuell ${Math.round(w.current.temperature_2m)} Grad, gefühlt ${Math.round(w.current.apparent_temperature)} Grad. Heute zwischen ${Math.round(w.daily.temperature_2m_min.at(0))} und ${Math.round(w.daily.temperature_2m_max.at(0))} Grad, Sir.`;
        add('assistant', ans);
        if(CONFIG.VOICE_URL){
          const b = await (await post(CONFIG.VOICE_URL, {text: ans})).blob();
          audio = new Audio(URL.createObjectURL(b)); audio.onended = () => setState('bereit'); setState('spricht'); await audio.play();
        } else {
          setState('bereit');
        }
      }catch{
        add('mute', 'Wetter konnte nicht geladen werden.'); setState('bereit');
      }
      return;
    }
    oldCmd(t);
  };

  const oldToggle = toggleVoice;
  toggleVoice = function(){
    oldToggle();
    if(listening && rec){
      rec.lang = 'de-DE';
      // Überschreibt das alte 300ms-Auto-Restart aus extras.js, das während ElevenLabs wieder gestartet hat
      rec.onend = () => { if(listening && !isBlocked) safeStart(); };
      keep();
    }
  };
})();
