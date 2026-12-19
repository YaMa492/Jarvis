/* Eingebaute Konnektoren ohne Schlüssel: Wikipedia und Wetter (Open-Meteo). Laufen direkt im Browser. */
if (!plugins.some(p => p.builtin)) {
  plugins.push(
    {name: 'wikipedia', builtin: true, on: true, desc: 'Sucht einen Begriff auf Wikipedia.'},
    {name: 'wetter', builtin: true, on: true, desc: 'Aktuelles Wetter für einen Ort (Open-Meteo, kein Schlüssel nötig).'}
  );
  save('jarvisPlugins', plugins);
}
listPlugins();

async function wikipedia(query) {
  const r = await fetch('https://de.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(query.trim()));
  if (!r.ok) throw new Error('Dazu habe ich nichts gefunden, Sir.');
  const d = await r.json();
  return d.extract || 'Keine Zusammenfassung vorhanden.';
}
const WCODE = {0:'klarer Himmel',1:'meist klar',2:'teils bewölkt',3:'bedeckt',45:'Nebel',51:'leichter Niesel',
  61:'Regen',63:'mässiger Regen',65:'starker Regen',71:'Schnee',80:'Regenschauer',95:'Gewitter'};
async function wetter(ort) {
  const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=de&name=' + encodeURIComponent(ort))).json();
  const loc = g.results?.[0];
  if (!loc) throw new Error('Den Ort «' + ort + '» kenne ich nicht, Sir.');
  const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,weather_code`)).json();
  const c = w.current;
  return `${loc.name}: ${Math.round(c.temperature_2m)}°C, ${WCODE[c.weather_code] || 'Wetterlage ' + c.weather_code}.`;
}

const beforeUse = usePlugin;
usePlugin = async function (name, query) {
  const key = name.toLowerCase();
  const builtins = {wikipedia, wetter};
  if (builtins[key]) {
    const p = plugins.find(x => x.name === key);
    if (p && !p.on) return note('«' + key + '» ist ausgeschaltet, Sir.');
    try { add('assistant', await builtins[key](query)); }
    catch (e) { add('mute', e.message); }
    return;
  }
  return beforeUse(name, query);
};

const beforeLocal = local;
local = t => {
  let m;
  if (m = t.match(/^wie ist das wetter (?:in|für) (.+?)[.?!]?$/i)) { usePlugin('wetter', m[1]); return true; }
  if (m = t.match(/^(?:was ist|wer ist|erkläre) (.+?)[.?!]?$/i)) { usePlugin('wikipedia', m[1]); return true; }
  return beforeLocal(t);
};
