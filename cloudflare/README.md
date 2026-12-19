# Cloudflare-Worker für JARVIS (Groq + ElevenLabs)

Dieser eine Worker beantwortet sowohl den Chat (Groq) als auch die Sprachausgabe (ElevenLabs).
Die Schlüssel liegen nur hier als Secrets, nie im Browser.

## Einrichten
1. Kostenlosen Account auf groq.com (API-Schlüssel unter console.groq.com) und auf elevenlabs.io anlegen.
2. Node.js installieren, dann im Projektverzeichnis (oder im Ordner `cloudflare/`, falls dieser als Build-Verzeichnis eingestellt ist):

       npm install -g wrangler
       wrangler login
       wrangler secret put GROQ_API_KEY
       wrangler secret put ELEVENLABS_API_KEY
       wrangler deploy

3. Wrangler zeigt am Ende eine Adresse wie `https://jarvis-worker.DEINNAME.workers.dev`.
   In `public/index.html` (bei Deploy aus dem Repository-Root: `cloudflare/public/index.html`) oben im Skript einträgt:

       CHAT_URL:  'https://jarvis-worker.DEINNAME.workers.dev/chat',
       VOICE_URL: 'https://jarvis-worker.DEINNAME.workers.dev/voice'

## Eigene Stimme
Auf elevenlabs.io/app/voice-library eine Stimme suchen, ihre ID kopieren und in `wrangler.toml`
bei `ELEVENLABS_VOICE_ID` eintragen, dann `wrangler deploy` wiederholen.

## Zugriff einschränken
`ALLOWED_ORIGIN` steht auf `"*"`, das heisst: jede Webseite könnte den Worker aufrufen, wenn sie
die Adresse kennt. Sobald JARVIS eine feste Adresse hat (z. B. `http://localhost:8000`), diese in
`wrangler.toml` bei `ALLOWED_ORIGIN` eintragen und neu deployen.

## Geprüft
Mit Miniflare (einem Cloudflare-Testwerkzeug) wirklich ausgeführt: fehlende Felder, falscher Pfad,
falsche Methode und die CORS-Freigabe funktionieren korrekt. Die echten Antworten von Groq und
ElevenLabs selbst liessen sich im Testumfeld nicht prüfen, da es keinen Internetzugang zu diesen
Diensten hat — teste das einmal nach dem Deploy mit einer echten Anfrage.

## Kosten
Groq und Cloudflare Workers haben kostenlose Kontingente. ElevenLabs hat ein kleines kostenloses
Kontingent pro Monat, danach kostet es. Richte kein Zahlungsmittel ein, wenn du sicher kostenlos
bleiben willst.
