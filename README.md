# JARVIS – GitHub-ready Python voice assistant

## What is configured

- **Groq** handles the AI responses.
- **ElevenLabs** generates JARVIS's spoken voice.
- The ElevenLabs **Voice ID** is configured directly in `main.py`.
- API keys are read from environment variables. They are not stored in the source code.

## 1. Add the two GitHub secrets

Open your GitHub repository:

**Settings → Secrets and variables → Actions → New repository secret**

Create these two secrets (the names must match exactly):

| Secret name | Value |
|---|---|
| `GROQ_API_KEY` | Your Groq API key |
| `ELEVENLABS_API_KEY` | Your ElevenLabs API key |

Do not paste API keys into `main.py`, README, or any committed file.

**Important:** GitHub repository secrets are made available to GitHub Actions workflows. They are not automatically downloaded to your own computer when you clone the repository. To run JARVIS locally, create a `.env` file as described below.

## 2. Set your ElevenLabs Voice ID

Open `main.py` and find:

```python
ELEVENLABS_VOICE_ID = "PUT_YOUR_ELEVENLABS_VOICE_ID_HERE"
```

Replace the placeholder with the Voice ID from your ElevenLabs voice page. This is a voice identifier, not your API key.

## 3. Run locally on Windows

Install Python 3.10 or newer, then open a terminal in the project folder:

```powershell
py -m venv .venv
.venv\Scripts\activate
pip install -r requirements-desktop.txt
```

Create a file named `.env` in the same folder as `main.py`:

```env
GROQ_API_KEY=your_groq_api_key
ELEVENLABS_API_KEY=your_elevenlabs_api_key
```

Then start JARVIS:

```powershell
python main.py
```

The `.env` file is excluded from Git by `.gitignore`.

## 4. Upload to GitHub

Upload the contents of this folder to your repository. Do not upload `.env` or your real API keys.

## Notes

- If ElevenLabs is not configured or its service is unavailable, JARVIS tries the computer's local text-to-speech voice.
- A microphone and internet connection are required.
- `requirements.txt` contains only packages that install everywhere (e.g. on CI/build servers). `requirements-desktop.txt` adds `PyAudio` and `pygame-ce` (module name stays `pygame`), which need audio/SDL libraries and are meant for your own computer.
- `pyaudio` can require additional setup on some Windows installations.
- The current wake word is **Jarvis**.
- The current Groq model is set in `GROQ_MODEL` near the top of `main.py`.
