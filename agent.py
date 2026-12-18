"""Startet die Oberfläche und führt Computeraktionen aus. Nur auf diesem Computer erreichbar."""
import json, subprocess, sys, webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
PORT = 8000
HOSTS = {f"localhost:{PORT}", f"127.0.0.1:{PORT}"}
KEYS = {"playpause", "volumeup", "volumedown"}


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


class Handler(SimpleHTTPRequestHandler):
    def do_POST(self):
        host = self.headers.get("Host")
        # Fremde Webseiten dürfen den Computer nicht steuern
        if (self.path != "/action" or host not in HOSTS or self.headers.get("Origin") != f"http://{host}"
                or self.headers.get("Content-Type") != "application/json"):
            return self.send_error(403)
        try:
            data = json.loads(self.rfile.read(min(int(self.headers["Content-Length"]), 10000)))
            run(data["action"], str(data["value"]))
            result = {"ok": True}
        except Exception as e:
            result = {"error": str(e)}
        print(result)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())


if __name__ == "__main__":
    import os
    server = ThreadingHTTPServer(("127.0.0.1", PORT), partial(Handler, directory=str(HERE)))
    if not os.environ.get("JARVIS_NO_BROWSER"):
        webbrowser.open(f"http://localhost:{PORT}")
    server.serve_forever()
