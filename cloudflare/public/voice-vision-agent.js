/* Annäherung an Stimmerkennung, Bildschirm-/Kameraanalyse, mehrstufiger Agent */
document.body.insertAdjacentHTML('beforeend', `
<dialog id="vpDlg"><h2>Stimmprofil</h2>
<p class="mute">Näherung über Tonhöhe und Klangfarbe, kein sicherer Schutz. Jede nachgeahmte oder aufgenommene
Stimme kann das umgehen. Für wichtige Aktionen bestätigt JARVIS trotzdem per Knopf.</p>
<p id="vpState"></p><button id="vpRec">Stimme aufnehmen (5 Sek.)</button> <button id="vpOff">Prüfung ausschalten</button>
<form method="dialog"><button>Schliessen</button></form></dialog>`);

let voiceprint = load('jarvisVoiceprint', null);
function vpUpdate(){ $('vpState').textContent = voiceprint ? 'Ein Profil ist gespeichert.' : 'Noch kein Profil gespeichert.'; }
vpUpdate();
async function recordVoiceprint(){
  try{
    const stream = micStream || await navigator.mediaDevices.getUserMedia({audio:true});
    const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 2048;
    ctx.createMediaStreamSource(stream).connect(an);
    $('vpState').textContent = 'Bitte jetzt «Hey Jarvis» ein paar Mal sprechen …';
    const data = new Float32Array(an.frequencyBinCount), sums = new Float32Array(an.frequencyBinCount);
    const until = Date.now() + 5000;
    while (Date.now() < until) { an.getFloatFrequencyData(data); for (let i=0;i<data.length;i++) sums[i] += Math.max(data[i],-120)+120; await new Promise(r=>setTimeout(r,80)); }
    if (!micStream) stream.getTracks().forEach(t=>t.stop());
    await ctx.close();
    voiceprint = Array.from(sums); save('jarvisVoiceprint', voiceprint); vpUpdate();
  } catch { add('mute','Kein Zugriff auf das Mikrofon.'); }
}
$('vpRec').onclick = recordVoiceprint;
$('vpOff').onclick = () => { voiceprint = null; save('jarvisVoiceprint', null); vpUpdate(); };
function voiceSimilarity(sample){
  if (!voiceprint) return 1; // keine Prüfung, wenn kein Profil hinterlegt ist
  const n = Math.min(sample.length, voiceprint.length);
  let dot=0,a=0,b=0;
  for (let i=0;i<n;i++){ dot += sample[i]*voiceprint[i]; a += sample[i]**2; b += voiceprint[i]**2; }
  return dot / (Math.sqrt(a*b) || 1);
}
button(document.querySelector('footer'), 'Stimmprofil', () => $('vpDlg').showModal());

/* ---------- Bildschirm-/Kameraanalyse ---------- */
async function frameFrom(video){
  const c = document.createElement('canvas'); c.width = video.videoWidth || 640; c.height = video.videoHeight || 480;
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.7).split(',')[1];
}
async function analyse(video, frage){
  if (!CONFIG.CHAT_URL) return note('Dafür muss die KI verbunden sein, Sir.');
  if (!video.srcObject) return note('Es läuft gerade keine Übertragung zum Analysieren.');
  setState('denkt');
  try {
    const img = await frameFrom(video);
    const data = await (await post(CONFIG.CHAT_URL, {messages:[{role:'user', content:[
      {type:'text', text: frage || 'Beschreibe kurz, was zu sehen ist.'},
      {type:'image', source:{type:'base64', media_type:'image/jpeg', data: img}}
    ]}]})).json();
    const answer = data.answer ?? data.content?.find(b=>b.type==='text')?.text ?? data.choices?.[0]?.message?.content;
    add('assistant', answer || 'Dazu kam keine Antwort zurück.');
  } catch (e) { add('mute','Die Analyse ist fehlgeschlagen: ' + e.message); }
  setState('bereit');
}
const beforeLocal2 = local;
local = t => {
  let m;
  if (m = t.match(/^analysiere (?:den )?bildschirm(?: nach| ob| wegen)? ?(.*)/i)) { analyse($('ws'), m[1]); return true; }
  if (m = t.match(/^analysiere (?:die )?kamera(?: nach| ob| wegen)? ?(.*)/i)) { analyse($('cam'), m[1]); return true; }
  return beforeLocal2(t);
};
Object.assign(ACTIONS, {screen: ['Bildschirm analysieren', () => analyse($('ws'))]});
$('gAct').add(new Option(ACTIONS.screen[0], 'screen'));

/* ---------- Mehrstufiger Agent ---------- */
const SAFE_STEPS = {url:'Webseite öffnen', app:'Programm starten', type:'Text tippen', note:'Nur anzeigen (kein Eingriff)'};
async function runGoal(goal){
  if (!CONFIG.CHAT_URL) return note('Dafür muss die KI verbunden sein, Sir.');
  add('mute', 'Ich plane: ' + goal);
  setState('denkt');
  let steps;
  try {
    const data = await (await post(CONFIG.CHAT_URL, {messages:[{role:'user', content:
      'Zerlege dieses Ziel in höchstens 6 Schritte: "' + goal + '". Antworte NUR mit JSON: ' +
      '[{"step":"url|app|type|note","value":"...","why":"kurze Begründung"}]. Nur Werte, die ich wirklich weiss; keine Annahmen über Konten oder Passwörter.'}]})).json();
    steps = JSON.parse((data.answer ?? data.choices[0].message.content).match(/\[[\s\S]*\]/)[0]);
  } catch { add('mute','Dafür konnte ich keinen Plan erstellen, Sir.'); setState('bereit'); return; }
  setState('bereit');
  const list = steps.map((s,i)=>`${i+1}. ${SAFE_STEPS[s.step]||s.step}: ${s.value} (${s.why||''})`).join('\n');
  if (!confirm('Plan für «' + goal + '»:\n\n' + list + '\n\nAlle Schritte ausführen? Du kannst JARVIS jederzeit mit STOPP anhalten.')) return;
  let aborted = false;
  const onStop = () => aborted = true;
  $('stop').addEventListener('click', onStop, {once:true});
  for (const s of steps) {
    if (aborted) { add('mute','Agent gestoppt, Sir.'); break; }
    if (s.step === 'note') add('assistant', s.value);
    else await agent(s.step, s.value);
    await new Promise(r => setTimeout(r, 400));
  }
  if (!aborted) note('Ziel erledigt, Sir — bitte kurz kontrollieren.');
}
const beforeLocal3 = local;
local = t => {
  const m = t.match(/^(?:erledige|führe aus)[:,]? (.+)/i);
  if (m) { runGoal(m[1]); return true; }
  return beforeLocal3(t);
};

/* ---------- Stimmprofil wirklich beim Befehl prüfen ---------- */
let liveSample = null, vpStream = null;
async function ensureVpStream(){
  if (!voiceprint || vpStream) return;
  try {
    vpStream = micStream || await navigator.mediaDevices.getUserMedia({audio:true});
    const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 2048;
    ctx.createMediaStreamSource(vpStream).connect(an);
    const d = new Float32Array(an.frequencyBinCount);
    const loop = () => { if (!listening) return; an.getFloatFrequencyData(d); liveSample = Array.from(d, v => Math.max(v,-120)+120); requestAnimationFrame(loop); };
    loop();
  } catch { add('mute','Stimmprofil: kein Zugriff auf das Mikrofon.'); }
}
const beforeCommand = command;
command = function (t) {
  if (voiceprint && liveSample && voiceSimilarity(liveSample) < 0.8) { add('mute','Das klang nicht nach deiner Stimme, Sir — Befehl ignoriert.'); return; }
  beforeCommand(t);
};
const beforeToggleVoice = toggleVoice;
toggleVoice = function () { beforeToggleVoice(); if (listening) ensureVpStream(); };
