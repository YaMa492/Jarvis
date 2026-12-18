import os
import re
import tempfile
import time
import webbrowser

import requests
import speech_recognition as sr
from dotenv import load_dotenv
from openai import OpenAI

import musicLibrary

# Local development: reads .env. On GitHub Actions, provide the same
# variables through repository Actions secrets.
load_dotenv()

# Put your ElevenLabs Voice ID here (not your API key).
ELEVENLABS_VOICE_ID = "PUT_YOUR_ELEVENLABS_VOICE_ID_HERE"

GROQ_MODEL = "llama-3.3-70b-versatile"
ELEVENLABS_MODEL = "eleven_multilingual_v2"


def speak(text: str) -> None:
    """Speak text with ElevenLabs; fall back to the computer voice if needed."""
    print(f"JARVIS: {text}")

    api_key = os.getenv("ELEVENLABS_API_KEY")
    if not api_key:
        print("ELEVENLABS_API_KEY is missing. Using local system voice.")
        speak_fallback(text)
        return

    if ELEVENLABS_VOICE_ID == "PUT_YOUR_ELEVENLABS_VOICE_ID_HERE":
        print("Set ELEVENLABS_VOICE_ID in main.py. Using local system voice.")
        speak_fallback(text)
        return

    url = f"https://api.elevenlabs.io/v1/text-to-speech/{ELEVENLABS_VOICE_ID}"
    headers = {
        "xi-api-key": api_key,
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
    }
    payload = {
        "text": text,
        "model_id": ELEVENLABS_MODEL,
        "voice_settings": {
            "stability": 0.45,
            "similarity_boost": 0.8,
        },
    }

    try:
        response = requests.post(
            url, headers=headers, json=payload, timeout=60
        )
        response.raise_for_status()

        with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as audio_file:
            audio_file.write(response.content)
            audio_path = audio_file.name

        try:
            import pygame  # optional: nur auf dem Desktop installiert

            if not pygame.mixer.get_init():
                pygame.mixer.init()
            pygame.mixer.music.load(audio_path)
            pygame.mixer.music.play()
            while pygame.mixer.music.get_busy():
                time.sleep(0.1)
            pygame.mixer.music.unload()
        finally:
            try:
                os.remove(audio_path)
            except OSError:
                pass

    except requests.RequestException as exc:
        print(f"ElevenLabs API error: {exc}")
        speak_fallback(text)
    except ImportError:
        print("pygame is not installed. Using local system voice.")
        speak_fallback(text)
    except Exception as exc:
        print(f"Audio playback error: {exc}")
        speak_fallback(text)


def speak_fallback(text: str) -> None:
    """Use Windows/macOS/Linux system speech if ElevenLabs is unavailable."""
    try:
        import pyttsx3
        engine = pyttsx3.init()
        engine.say(text)
        engine.runAndWait()
    except Exception as exc:
        print(f"Local text-to-speech is unavailable: {exc}")


def ai_process(command: str) -> str:
    groq_api_key = os.getenv("GROQ_API_KEY")
    if not groq_api_key:
        return "The Groq API key is missing. Please configure GROQ_API_KEY."

    try:
        client = OpenAI(
            api_key=groq_api_key,
            base_url="https://api.groq.com/openai/v1",
        )
        response = client.chat.completions.create(
            model=GROQ_MODEL,
            messages=[
                {
                    "role": "system",
                    "content": "You are JARVIS, a concise, capable desktop voice assistant.",
                },
                {"role": "user", "content": command},
            ],
            max_tokens=400,
            temperature=0.7,
        )
        return response.choices[0].message.content or "I have no response."
    except Exception as exc:
        print(f"Groq API error: {exc}")
        return "I couldn't reach the AI service. Please check the Groq API key and connection."


def process_command(command: str) -> None:
    text = command.lower().strip()

    if "open google" in text:
        webbrowser.open("https://google.com")
    elif "open facebook" in text:
        webbrowser.open("https://facebook.com")
    elif "open youtube" in text:
        webbrowser.open("https://youtube.com")
    elif re.search(r"\bopen x\b", text):
        webbrowser.open("https://x.com")
    elif text.startswith("play "):
        song = text.removeprefix("play ").strip()
        library = {name.lower(): url for name, url in musicLibrary.music.items()}
        link = library.get(song)
        if link:
            webbrowser.open(link)
        else:
            speak(f"I couldn't find {song} in your music library.")
    else:
        speak(ai_process(command))


def main() -> None:
    recognizer = sr.Recognizer()

    try:
        with sr.Microphone():
            pass
    except (AttributeError, OSError) as exc:
        print(
            "No microphone available or PyAudio is not installed "
            f"({exc}).\nInstall the desktop requirements: "
            "pip install -r requirements-desktop.txt"
        )
        return

    speak("Initializing JARVIS. Say Jarvis when you need me.")

    while True:
        try:
            with sr.Microphone() as source:
                print("Waiting for wake word: Jarvis...")
                recognizer.adjust_for_ambient_noise(source, duration=0.4)
                audio = recognizer.listen(
                    source, timeout=5, phrase_time_limit=3
                )

            wake_word = recognizer.recognize_google(audio).lower()
            if "jarvis" not in wake_word:
                continue

            speak("Yes, Sir?")
            with sr.Microphone() as source:
                print("Listening for your command...")
                audio = recognizer.listen(
                    source, timeout=5, phrase_time_limit=8
                )

            command = recognizer.recognize_google(audio)
            print(f"You: {command}")
            process_command(command)

        except sr.WaitTimeoutError:
            continue
        except sr.UnknownValueError:
            print("I couldn't understand that.")
        except KeyboardInterrupt:
            speak("Shutting down. Goodbye.")
            break
        except Exception as exc:
            print(f"Error: {exc}")


if __name__ == "__main__":
    main()
