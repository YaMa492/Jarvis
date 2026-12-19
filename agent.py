"""Startet die Oberfläche, führt Computeraktionen aus und spricht direkt mit Groq und ElevenLabs.
Nur auf diesem Computer erreichbar. Schlüssel kommen aus Umgebungsvariablen, nicht aus dem Browser.

Start (PowerShell):
    $env:GROQ_API_KEY="dein-groq-schluessel"
    $env:ELEVENLABS_API_KEY="dein-elevenlabs-schluessel"   # optional, nur für Sprachausgabe
    python agent.py
"""
import json, os, subprocess, sys, urllib.error, urllib.request, webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
PORT = 8000
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
KEYS = {"playpause", "volumeup", "volumedown"}
GROQ_KEY = os.environ.get("GROQ_API_KEY", "")
ELEVEN_KEY = os.environ.get("ELEVENLABS_API_KEY", "")
ELEVEN_VOICE = os.environ.get("ELEVENLABS_VOICE_ID", "EXAVITQu4vr4xnSDxMaL")
VISION_MODEL, TEXT_MODEL = "llama-3.2-11b-vision-preview", "llama-3.3-70b-versatile"


def run(action, value):
    if action == "url" and value.startswith("https://"):
        webbrowser.open(value)
    elif action == "app":
        apps = json.loads((HERE / "apps.json").read_text("utf-8"))
        if value not in apps:
            raise ValueError(f"«{value}» steht nicht in apps.json.")
        subprocess.Popen([apps[value]])
    elif action in ("type", "key"):
        import pyautogui, pyperclip  # Maus in eine Bildschirmecke = Notabbruch
        if action == "key" and value in KEYS:
            pyautogui.press(value)
        elif action == "type":
            pyperclip.copy(value)
            pyautogui.hotkey("command" if sys.platform == "darwin" else "ctrl", "v")
        else:
            raise ValueError("Taste nicht erlaubt.")
    else:
        raise ValueError("Aktion nicht erlaubt.")


def to_groq_content(content):
    if isinstance(content, str):
        return content
    out = []
    for b in content:
        if b.get("type") == "image":
            src = b["source"]
            out.append({"type": "image_url", "image_url": {"url": f"data:{src['media_type']};base64,{src['data']}"}})
        else:
            out.append({"type": "text", "text": b.get("text", "")})
    return out


def call_json(url, headers, payload, timeout=60):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except urllib.error.URLError as e:
        raise RuntimeError(str(e.reason))


def chat(messages):
    if not GROQ_KEY:
        raise RuntimeError('GROQ_API_KEY ist nicht gesetzt. Vor dem Start: $env:GROQ_API_KEY="..."')
    messages = messages[-30:]
    model = VISION_MODEL if any(isinstance(m.get("content"), list) and any(
        b.get("type") == "image" for b in m["content"]) for m in messages) else TEXT_MODEL
    payload = {"model": model, "messages": [{"role": m["role"], "content": to_groq_content(m["content"])} for m in messages],
               "max_tokens": 1024}
    status, body = call_json("https://api.groq.com/openai/v1/chat/completions",
                              {"Authorization": f"Bearer {GROQ_KEY}", "Content-Type": "application/json"}, payload)
    if status != 200:
        raise RuntimeError(f"Groq antwortet mit {status}: {body[:300].decode('utf-8', 'replace')}")
    data = json.loads(body)
    answer = data.get("choices", [{}])[0].get("message", {}).get("content")
    if not answer:
        raise RuntimeError("Groq hat keinen Text geliefert.")
    return {"answer": answer, "model": data.get("model", model)}


def voice(text):
    if not ELEVEN_KEY:
        raise RuntimeError("ELEVENLABS_API_KEY ist nicht gesetzt. Sprachausgabe bleibt ohne das stumm.")
    text = str(text)[:2000]
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVEN_VOICE}",
        data=json.dumps({"text": text, "model_id": "eleven_multilingual_v2"}).encode(),
        headers={"xi-api-key": ELEVEN_KEY, "Content-Type": "application/json", "Accept": "audio/mpeg"}, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"ElevenLabs antwortet mit {e.code}: {e.read()[:300].decode('utf-8', 'replace')}")
    except urllib.error.URLError as e:
        raise RuntimeError(str(e.reason))


class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        host = self.headers.get("Host")
        # Fremde Webseiten dürfen weder den Computer steuern noch über diesen Umweg an die Schlüssel kommen
        if (self.path not in ("/action", "/chat", "/voice") or host not in HOSTS
                or self.headers.get("Origin") != f"http://{host}" or self.headers.get("Content-Type") != "application/json"):
            return self.send_error(403)
        try:
            data = json.loads(self.rfile.read(min(int(self.headers["Content-Length"]), 2_000_000)))
            if self.path == "/action":
                run(data["action"], str(data["value"]))
                result = {"ok": True}
            elif self.path == "/chat":
                result = chat(data["messages"])
            else:
                audio = voice(data["text"])
                self.send_response(200)
                self.send_header("Content-Type", "audio/mpeg")
                self.end_headers()
                self.wfile.write(audio)
                return
        except Exception as e:
            result = {"error": str(e)}
        print(result if self.path != "/chat" else {"answer": "…"})
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())


if __name__ == "__main__":
    if not GROQ_KEY:
        print("Hinweis: GROQ_API_KEY ist nicht gesetzt — der Chat bleibt ohne Antwort.")
    if not ELEVEN_KEY:
        print("Hinweis: ELEVENLABS_API_KEY ist nicht gesetzt — JARVIS liest nicht vor (Browser-Stimme geht trotzdem).")
    server = ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(HERE)))
    if not os.environ.get("JARVIS_NO_BROWSER"):
        webbrowser.open(f"http://localhost:{PORT}")
    server.serve_forever()
