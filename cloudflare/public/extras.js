/* Animationen, Sprache, Handtracking, Gesten, Projekte */
document.head.insertAdjacentHTML('beforeend',`<style>
#boot{position:fixed;inset:0;z-index:9;display:grid;place-content:center;background:var(--bg);color:var(--c);letter-spacing:.6em;animation:gone .6s 2s forwards}
#boot i{display:block;height:2px;margin-top:14px;background:var(--c);box-shadow:0 0 12px var(--c);animation:load 1.8s ease-out}
@keyframes load{from{width:0}}@keyframes gone{to{opacity:0;visibility:hidden}}
aside .panel,header,footer,#view{animation:in .7s 2.1s both}@keyframes in{from{opacity:0;transform:translateY(14px)}}
.panel::before{animation:glow 3s ease-in-out infinite}@keyframes glow{50%{width:80px}}
#log div{animation:in .35s both}
#scan{position:fixed;left:0;right:0;height:90px;pointer-events:none;background:linear-gradient(transparent,rgba(111,216,255,.07),transparent);animation:scan 7s linear infinite}
@keyframes scan{from{top:-90px}to{top:100%}}
#hands{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:6}
#cursor{position:fixed;z-index:8;width:26px;height:26px;margin:-13px;border:2px solid var(--c);border-radius:50%;box-shadow:0 0 14px var(--c);pointer-events:none;display:none}
dialog{width:min(520px,92vw);background:#04131f;color:var(--text);border:1px solid var(--c);box-shadow:0 0 40px rgba(111,216,255,.25)}
dialog[open]{animation:in .35s}dialog select{background:#04131f;color:var(--text);border:1px solid var(--line);padding:6px}
@media(prefers-reduced-motion:reduce){*{animation-duration:.01s!important;animation-delay:0s!important}#scan{display:none}}
</style>`);
document.body.insertAdjacentHTML('beforeend',`<div id="boot">JARVIS<i></i></div><div id="scan"></div><canvas id="hands"></canvas><div id="cursor"></div>
<dialog id="gDlg"><h2>Gesten</h2><p class="mute" id="gInfo">Name der Aktion wählen, «Aufnehmen» drücken und die Geste 2 Sekunden halten.</p>
<select id="gAct" aria-label="Aktion"></select> <button id="gRec">Aufnehmen</button><ul id="gList"></ul>
<label>Toleranz <input type="range" id="gTol" min="0.15" max="0.7" step="0.05" value="0.35"></label><br>
<label><input type="checkbox" id="gPoint" checked> Zeigefinger steuert Zeiger, Daumen + Zeigefinger klickt</label>
<form method="dialog"><button>Schliessen</button></form></dialog>
<dialog id="vDlg"><h2>Stimme</h2><select id="vSel" aria-label="Stimme"></select><br><label>Tempo <input type="range" id="vRate" min="0.6" max="1.6" step="0.1" value="1"></label>
<form method="dialog"><button>Schliessen</button></form></dialog>
<dialog id="pDlg"><h2>Projekte</h2><form id="pForm"><input id="pName" aria-label="Projektname" placeholder="Name: Notiz" required><button>Anlegen</button></form><ul id="pList"></ul><form method="dialog"><button>Schliessen</button></form></dialog>`);

const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{add('mute','Speichern nicht möglich.')}};
const button=(parent,text,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;parent.append(b);return b};

/* ---------- Sprache (Edge-optimiert, ohne Echo + Live-Wetter) ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let listening = false, speaking = false, awake = 0, rec = null, liveTimer = null, lastBotText = '';
const CONVERSATION_WINDOW = 25000;
const DEFAULT_CITY = 'Unterlunkhofen';

function stopRec(){
  if(!rec) return;
  try{ rec.onend = null; rec.abort(); }catch{}
  rec = null;
}

function startRec(){
  if(!listening || speaking || rec) return;
  const s = document.body.dataset.state;
  if(s === 'denkt' || s === 'spricht') return;

  rec = new SR();
  rec.lang = 'de-DE';
  rec.continuous = true;
  rec.interimResults = false;

  rec.onresult = e => {
    if(speaking || document.body.dataset.state !== 'bereit') return;
    let t = e.results[e.results.length - 1][0].transcript.trim();
    if(!t) return;

    const w = t.match(/(?:hey\s+|hi\s+|hallo\s+)?(jarvis|javis|jarwis|dscharwis|charis|travis|service)[,.!]?\s*/i);
    if(w){
      t = t.slice(w.index + w[0].length).trim();
      if(!t){ keepAlive(); say('Ja, Sir?'); return; }
    } else if(Date.now() > awake){
      return;
    }
    command(t);
  };

  rec.onerror = e => {
    if(e.error === 'not-allowed'){
      listening = true;
      toggleVoice();
      add('mute', 'Mikrofon in Edge nicht erlaubt.');
    }
  };

  rec.onend = () => {
    rec = null;
    if(listening && !speaking && document.body.dataset.state === 'bereit'){
      setTimeout(startRec, 250);
    }
  };

  try{ rec.start(); }catch{ rec = null; }
}

function keepAlive(ms = CONVERSATION_WINDOW){
  if(!listening) return;
  awake = Date.now() + ms;
  voiceBtn.textContent = 'Live-Gespräch aktiv';
  clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    if(listening && Date.now() >= awake){
      voiceBtn.textContent = 'Sage «Hey Jarvis»';
    }
  }, ms + 100);
}

new MutationObserver(() => {
  const s = document.body.dataset.state;
  if(s === 'denkt' || s === 'spricht'){
    speaking = (s === 'spricht');
    stopRec();
  } else if(s === 'bereit'){
    speaking = false;
    if(listening){
      keepAlive();
      setTimeout(startRec, 700);
    }
  }
}).observe(document.body, {attributes: true, attributeFilter: ['data-state']});

function say(text){
  lastBotText = text.toLowerCase();
  stopRec();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'de-DE';
  u.rate = +$('vRate').value;
  const v = speechSynthesis.getVoices().find(v => v.name === $('vSel').value);
  if(v) u.voice = v;
  u.onstart = () => { speaking = true; setState('spricht'); stopRec(); };
  u.onend = u.onerror = () => {
    speaking = false;
    setState('bereit');
    if(listening){ keepAlive(); setTimeout(startRec, 700); }
  };
  speechSynthesis.speak(u);
}

const voices = () => $('vSel').replaceChildren(...speechSynthesis.getVoices().filter(v => v.lang.startsWith('de')).map(v => new Option(v.name, v.name)));
voices(); speechSynthesis.onvoiceschanged = voices;
new MutationObserver(m => m.forEach(r => r.addedNodes.forEach(n => {
  if(n.className === 'assistant'){
    lastBotText = n.textContent.toLowerCase();
    if(!CONFIG.VOICE_URL) say(n.textContent);
  }
}))).observe($('log'), {childList: true});
$('stop').addEventListener('click', () => { speechSynthesis.cancel(); speaking = false; setTimeout(startRec, 300); });

/* ---------- Live-Wetter über Open-Meteo ---------- */
async function getWeather(city){
  let ort = (city || '').replace(/[?.!,]/g, '').replace(/\b(heute|morgen|übermorgen|aktuell|gerade|bitte|denn|jetzt)\b/gi, '').trim();
  if(!ort) ort = DEFAULT_CITY;

  add('user', 'Wetter abrufen: ' + ort);
  setState('denkt');
  try{
    const geoUrl = 'https://' + ['geocoding-api', 'open-meteo', 'com'].join('.') + '/v1/search?name=' + encodeURIComponent(ort) + '&count=1&language=de';
    const geoRes = await fetch(geoUrl);
    const g = await geoRes.json();
    if(!g.results || !g.results.length) throw new Error(`Ich konnte den Ort ${ort} nicht finden, Sir.`);
    const loc = g.results[0];

    const weatherUrl = 'https://' + ['api', 'open-meteo', 'com'].join('.') + '/v1/forecast?latitude=' + loc.latitude + '&longitude=' + loc.longitude + '&current=temperature_2m,apparent_temperature,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto';
    const wRes = await fetch(weatherUrl);
    const w = await wRes.json();
    const c = w.current, d = w.daily;
    const codes = {0:'klarer Himmel',1:'überwiegend klar',2:'teilweise bewölkt',3:'bedeckt',45:'Nebel',48:'Reifnebel',51:'leichter Nieselregen',61:'leichter Regen',63:'mässiger Regen',65:'starker Regen',71:'leichter Schneefall',73:'Schneefall',80:'Regenschauer',95:'Gewitter'};
    const desc = codes[c.weather_code] || 'wechselhaft';

    const answer = `In ${loc.name} sind es aktuell ${Math.round(c.temperature_2m)} Grad (${desc}), gefühlt ${Math.round(c.apparent_temperature)} Grad. Heute liegen die Werte zwischen ${Math.round(d.temperature_2m_min[0])} und ${Math.round(d.temperature_2m_max[0])} Grad, Sir.`;
    add('assistant', answer);
    if(CONFIG.VOICE_URL){
      const blob = await (await post(CONFIG.VOICE_URL, {text: answer})).blob();
      audio = new Audio(URL.createObjectURL(blob));
      audio.onended = () => setState('bereit');
      setState('spricht');
      await audio.play();
    } else {
      setState('bereit');
    }
  }catch(err){
    add('mute', err.message || 'Wetterdaten konnten nicht geladen werden.');
    setState('bereit');
  }
}

function command(t){
  const s = t.toLowerCase(), reply = x => { add('mute', x); say(x); };
  if(lastBotText && s.length > 10 && lastBotText.includes(s)){ setTimeout(startRec, 300); return; }

  let m;
  if(/^(?:danke|tschüss|fertig|schlafmodus|ruhe)\b/i.test(s)){
    awake = 0; clearTimeout(liveTimer); voiceBtn.textContent = 'Sage «Hey Jarvis»';
    reply('Sehr wohl, Sir.'); return;
  }
  keepAlive();
  if(/stopp|stop\b/.test(s)) $('stop').click();
  else if(m = t.match(/wetter(?:\s+(?:in|für|von))?\s*([a-zäöüß\s-]+)?/i)) getWeather(m[1]);
  else if(/wie spät|uhrzeit/.test(s)){
    const zeit = new Date().toLocaleTimeString('de-CH', {hour:'2-digit', minute:'2-digit'});
    add('assistant', `Es ist ${zeit} Uhr, Sir.`);
  }
  else if(/welches datum|welcher tag/.test(s)){
    const datum = new Date().toLocaleDateString('de-CH', {weekday:'long', day:'numeric', month:'long', year:'numeric'});
    add('assistant', `Heute ist ${datum}, Sir.`);
  }
  else if(/handtracking|hand tracking/.test(s)){ const off = /aus|deaktiv/.test(s); if(off === tracking) toggleHands(); reply('Handtracking ' + (off ? 'aus' : 'an') + ', Sir.'); }
  else if(/kamera/.test(s)){ if(/aus/.test(s) === !!camStream) $('camBtn').click(); reply('Verstanden, Sir.'); }
  else if(m = t.match(/neue aufgabe (.+)/i)){ $('task').value = m[1]; $('taskForm').requestSubmit(); reply('Notiert, Sir.'); }


