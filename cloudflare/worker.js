/**
 * JARVIS – Cloudflare Worker: ein Anschluss für Groq (Chat) und ElevenLabs (Stimme).
 * Schlüssel liegen nur hier als Secrets, nie im Browser.
 *
 * Einrichtung:
 *   npm create cloudflare@latest jarvis-worker -- --type=javascript
 *   (diesen Inhalt nach cloudflare/worker.js kopieren, wrangler.toml ins Projektverzeichnis)
 *   wrangler secret put GROQ_API_KEY
 *   wrangler secret put ELEVENLABS_API_KEY
 *   wrangler deploy
 *
 * Ergebnis-Adressen für public/index.html:
 *   CHAT_URL  = https://DEIN-WORKER.workers.dev/chat
 *   VOICE_URL = https://DEIN-WORKER.workers.dev/voice
 */

const VISION_MODEL = 'llama-3.2-11b-vision-preview';
const TEXT_MODEL = 'llama-3.3-70b-versatile';
const MAX_MESSAGES = 30;

function cors(env) {
  const origin = env.ALLOWED_ORIGIN || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  };
}
function json(data, status, env) {
  return new Response(JSON.stringify(data), {status, headers: {...cors(env), 'Content-Type': 'application/json'}});
}
function hasImage(messages) {
  return messages.some(m => Array.isArray(m.content) && m.content.some(b => b.type === 'image'));
}
function toGroqContent(content) {
  if (typeof content === 'string') return content;
  // {type:'image', source:{type:'base64', media_type, data}} -> Groq/OpenAI-Bildformat
  return content.map(b => b.type === 'image'
    ? {type: 'image_url', image_url: {url: `data:${b.source.media_type};base64,${b.source.data}`}}
    : {type: 'text', text: b.text});
}

async function chat(request, env) {
  if (!env.GROQ_API_KEY) return json({error: 'GROQ_API_KEY ist auf dem Worker nicht gesetzt.'}, 500, env);
  let body;
  try { body = await request.json(); } catch { return json({error: 'Ungültiges JSON.'}, 400, env); }
  const messages = Array.isArray(body.messages) ? body.messages.slice(-MAX_MESSAGES) : null;
  if (!messages || !messages.length) return json({error: 'Feld "messages" fehlt oder ist leer.'}, 400, env);

  const model = hasImage(messages) ? VISION_MODEL : TEXT_MODEL;
  const payload = {
    model,
    messages: messages.map(m => ({role: m.role, content: toGroqContent(m.content)})),
    max_tokens: 1024,
  };

  let r;
  try {
    r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {'Authorization': `Bearer ${env.GROQ_API_KEY}`, 'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
  } catch (e) {
    return json({error: 'Groq war nicht erreichbar: ' + e.message}, 502, env);
  }
  if (!r.ok) {
    const detail = await r.text().catch(() => '');
    return json({error: `Groq antwortet mit ${r.status}.`, detail: detail.slice(0, 500)}, 502, env);
  }
  const data = await r.json();
  const answer = data.choices?.[0]?.message?.content;
  if (!answer) return json({error: 'Groq hat keinen Text geliefert.'}, 502, env);
  return json({answer, model: data.model || model}, 200, env);
}

async function voice(request, env) {
  if (!env.ELEVENLABS_API_KEY) return json({error: 'ELEVENLABS_API_KEY ist auf dem Worker nicht gesetzt.'}, 500, env);
  let body;
  try { body = await request.json(); } catch { return json({error: 'Ungültiges JSON.'}, 400, env); }
  const text = (body.text || '').toString().slice(0, 2000);
  if (!text.trim()) return json({error: 'Feld "text" fehlt oder ist leer.'}, 400, env);

  const voiceId = env.ELEVENLABS_VOICE_ID || 'EXAVITQu4vr4xnSDxMaL'; // Standardstimme, in wrangler.toml änderbar
  let r;
  try {
    r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: {'xi-api-key': env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json', 'Accept': 'audio/mpeg'},
      body: JSON.stringify({text, model_id: 'eleven_multilingual_v2'}),
    });
  } catch (e) {
    return json({error: 'ElevenLabs war nicht erreichbar: ' + e.message}, 502, env);
  }
  if (!r.ok) {
    const detail = await r.text().catch(() => '');
    return json({error: `ElevenLabs antwortet mit ${r.status}.`, detail: detail.slice(0, 500)}, 502, env);
  }
  return new Response(r.body, {status: 200, headers: {...cors(env), 'Content-Type': 'audio/mpeg'}});
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, {headers: cors(env)});
    const {pathname} = new URL(request.url);
    if (pathname === '/chat' || pathname === '/voice') {
      if (request.method !== 'POST') return json({error: 'Nur POST wird für API-Endpunkte unterstützt.'}, 405, env);
      if (pathname === '/chat') return chat(request, env);
      return voice(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
