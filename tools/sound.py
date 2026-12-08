# python tools/sound.py sfx "<prompt>" <out.wav> [--seconds 2] [--influence 0.3] [--loop] [--kind oneshot]
# python tools/sound.py speak <voice id> "<text>" <out.wav> [--model eleven_v4]
# python tools/sound.py change <voice id> <in audio> <out.wav> [--kind voice]
# python tools/sound.py voices [search]
import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import uuid
import wave
from dataclasses import dataclass

import numpy

API = "https://api.elevenlabs.io"
KEY_NAME = "ELEVENLABS_API_KEY"
# defaults only: ElevenLabs renames models, so every command takes --model
SOUND_MODEL = "eleven_text_to_sound_v3"
SPEECH_MODEL = "eleven_v4"
VOICE_CHANGE_MODEL = "eleven_multilingual_sts_v2"
# speech lives below 12 kHz, so lossless 24 kHz PCM (every plan) beats a lossy MP3 Unity would encode a second time
VOICE_FORMATS = ("pcm_24000",)
# effects keep their highs; the lossless and higher-rate formats need paid plans, so each refusal falls to the next
EFFECT_FORMATS = ("wav_48000", "opus_48000_192", "mp3_44100_192", "mp3_44100_128")
# an answer that means "not on this plan" rather than "bad request", so the next format is worth a try
PLAN_REFUSALS = (400, 403, 422)
CEILING_DBTP = -1.0


@dataclass(frozen=True)
class Kind:
    loudness: float | None
    stereo: bool
    ceiling: float | None = None


# per-kind levels from the optimize-lights-effects-and-audio skill; a one-shot goes by peak, under a loudness ceiling so a dense sustained one isn't piercing
KINDS = {
    "voice": Kind(-18.0, False),
    "stinger": Kind(-18.0, True),
    "music": Kind(-22.0, True),
    "ambience": Kind(-26.0, False),
    "oneshot": Kind(None, False, -16.0),
}


class Refused(Exception):
    def __init__(self, code: int, message: str):
        super().__init__(message)
        self.code = code


def api_key() -> str:
    key = os.environ.get(KEY_NAME)
    if not key and sys.platform == "win32":
        import winreg

        # a key set with setx after this shell started is only in the registry
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as environment:
                key = winreg.QueryValueEx(environment, KEY_NAME)[0]
        except FileNotFoundError:
            key = None
    if not key:
        sys.exit(
            f"sound: no ElevenLabs key. Set it once in your own terminal with  setx {KEY_NAME} \"<key>\"  "
            "(Profile > API keys on elevenlabs.io), then run this again."
        )
    return key


def request(path: str, body: bytes | None = None, content_type: str = "application/json", method: str = "POST") -> bytes:
    call = urllib.request.Request(API + path, data=body, method=method, headers={"xi-api-key": api_key()})
    if body is not None:
        call.add_header("Content-Type", content_type)
    try:
        with urllib.request.urlopen(call, timeout=180) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", "replace")[:600]
        hint = {401: "the key is wrong or revoked", 403: "the key lacks this permission or the plan this format",
                422: "a field is out of range", 429: "out of credits or too many requests"}.get(error.code, "see the detail")
        raise Refused(error.code, f"sound: ElevenLabs answered {error.code} for {path} ({hint}): {detail}")


# the first format the plan allows, with which one it was
def download(path: str, formats: tuple[str, ...], body: bytes, content_type: str = "application/json") -> tuple[bytes, str]:
    separator = "&" if "?" in path else "?"
    for index, audio_format in enumerate(formats):
        try:
            return request(f"{path}{separator}output_format={audio_format}", body, content_type), audio_format
        except Refused as refusal:
            if refusal.code not in PLAN_REFUSALS or index == len(formats) - 1:
                sys.exit(str(refusal))
            print(f"sound: {audio_format} refused ({refusal.code}), trying {formats[index + 1]}")
    raise AssertionError("formats is never empty")


def ffmpeg() -> str:
    found = shutil.which("ffmpeg")
    if not found:
        sys.exit("sound: ffmpeg is not on the PATH; install it with  winget install Gyan.FFmpeg  and open a new shell.")
    return found


def run_ffmpeg(*arguments: str) -> str:
    result = subprocess.run([ffmpeg(), "-hide_banner", "-nostats", "-y", *arguments], capture_output=True, text=True)
    if result.returncode != 0:
        sys.exit(f"sound: ffmpeg failed ({' '.join(arguments)}):\n{result.stderr[-1500:]}")
    return result.stderr


def source_input(audio_format: str, path: str) -> list[str]:
    # ElevenLabs' pcm_* is headerless 16-bit little-endian mono
    if audio_format.startswith("pcm_"):
        return ["-f", "s16le", "-ar", audio_format.split("_")[1], "-ac", "1", "-i", path]
    return ["-i", path]


def measure(path: str) -> tuple[float, float]:
    report = run_ffmpeg("-i", path, "-af", "loudnorm=print_format=json", "-f", "null", "-")
    values = json.loads(re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", report).group(0))
    return float(values["input_i"]), float(values["input_tp"])


# a plain gain to the kind's loudness, held under the true-peak ceiling: loudnorm itself compresses short clips
def level_gain(path: str, kind: Kind) -> float:
    loudness, true_peak = measure(path)
    headroom = CEILING_DBTP - true_peak
    if math.isinf(loudness):
        return headroom
    if kind.loudness is None:
        return headroom if kind.ceiling is None else min(kind.ceiling - loudness, headroom)
    return min(kind.loudness - loudness, headroom)


# a voice still this loud in its last moment was cut mid-reverb, and stopping there sounds like a word cut short
CUT_END_DB = -45.0
TAIL_SOURCE_SECONDS = 0.35
TAIL_SECONDS = 1.3
TAIL_DECAY_PER_SECOND = 4.0
TAIL_FADE_SECONDS = 0.15
TAIL_BAND_HZ = (150.0, 5000.0)


def level_db(samples: numpy.ndarray) -> float:
    return 20 * math.log10(max(1e-9, float(numpy.sqrt(numpy.mean(samples**2)))))


def tail_impulse(rate: int) -> numpy.ndarray:
    count = int(TAIL_SECONDS * rate)
    spectrum = numpy.fft.rfft(numpy.random.default_rng(7).standard_normal(count))
    frequencies = numpy.fft.rfftfreq(count, 1 / rate)
    spectrum[(frequencies < TAIL_BAND_HZ[0]) | (frequencies > TAIL_BAND_HZ[1])] = 0
    shaped = numpy.fft.irfft(spectrum, count) * numpy.exp(-TAIL_DECAY_PER_SECOND * numpy.arange(count) / rate)
    return shaped / numpy.sqrt(numpy.sum(shaped**2))


# only the last moment feeds the tail, starting at the level the cut leaves, so every sample of the voice stays as it was
def ring_out(path: str) -> None:
    with wave.open(path, "rb") as handle:
        rate = handle.getframerate()
        channels = handle.getnchannels()
        voice = numpy.frombuffer(handle.readframes(handle.getnframes()), dtype=numpy.int16).astype(numpy.float64) / 32768
    if channels != 1 or level_db(voice[-int(0.06 * rate) :]) <= CUT_END_DB:
        return
    start = max(0, len(voice) - int(TAIL_SOURCE_SECONDS * rate))
    last = voice[start:]
    impulse = tail_impulse(rate)
    size = len(last) + len(impulse) - 1
    tail = numpy.fft.irfft(numpy.fft.rfft(last, size) * numpy.fft.rfft(impulse, size), size)
    join = len(last)
    window = int(0.05 * rate)
    tail *= 10 ** ((level_db(voice[-window:]) - level_db(tail[join : join + window])) / 20)
    result = numpy.zeros(start + len(tail))
    result[: len(voice)] = voice
    result[len(voice) :] += tail[join:]
    fade = int(TAIL_FADE_SECONDS * rate)
    result[-fade:] *= numpy.linspace(1, 0, fade)
    with wave.open(path, "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(rate)
        handle.writeframes(numpy.clip(numpy.round(result * 32768), -32768, 32767).astype(numpy.int16).tobytes())


def write_wav(
    audio: bytes, audio_format: str, out: str, kind: Kind, loop_seconds: float | None = None, voice: bool = False
) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        fetched = os.path.join(work, "download.bin")
        decoded = os.path.join(work, "decoded.wav")
        with open(fetched, "wb") as handle:
            handle.write(audio)
        shape = ["-ac", "2" if kind.stereo else "1", "-c:a", "pcm_s16le"]
        # a loop ends on its exact sample count, so no encoder padding opens a gap at the repeat
        if loop_seconds:
            shape = ["-af", f"atrim=end_sample={round(loop_seconds * sample_rate(audio_format))}", *shape]
        run_ffmpeg(*source_input(audio_format, fetched), *shape, decoded)
        if voice:
            ring_out(decoded)
        gain = level_gain(decoded, kind)
        run_ffmpeg("-i", decoded, "-af", f"volume={gain:.2f}dB", "-c:a", "pcm_s16le", out)
    loudness, true_peak = measure(out)
    print(f"WROTE {out}  ({audio_format}, gain {gain:+.1f} dB, {loudness:.1f} LUFS, peak {true_peak:.1f} dBTP)")


def sample_rate(audio_format: str) -> int:
    return int(audio_format.split("_")[1])


def sound_effect(arguments: argparse.Namespace) -> None:
    body = {"text": arguments.prompt, "model_id": arguments.model, "prompt_influence": arguments.influence, "loop": arguments.loop}
    if arguments.seconds:
        body["duration_seconds"] = arguments.seconds
    audio, audio_format = download("/v1/sound-generation", EFFECT_FORMATS, json.dumps(body).encode())
    write_wav(audio, audio_format, arguments.out, KINDS[arguments.kind], arguments.seconds if arguments.loop else None)


def speak(arguments: argparse.Namespace) -> None:
    body = {"text": arguments.text, "model_id": arguments.model}
    audio, audio_format = download(f"/v1/text-to-speech/{arguments.voice}", VOICE_FORMATS, json.dumps(body).encode())
    write_wav(audio, audio_format, arguments.out, KINDS["voice"], voice=True)


def change_voice(arguments: argparse.Namespace) -> None:
    boundary = uuid.uuid4().hex
    with open(arguments.source, "rb") as handle:
        audio = handle.read()
    parts = [
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"model_id\"\r\n\r\n{arguments.model}\r\n".encode(),
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"audio\"; filename=\"{os.path.basename(arguments.source)}\"\r\n"
        "Content-Type: application/octet-stream\r\n\r\n".encode() + audio + b"\r\n",
        f"--{boundary}--\r\n".encode(),
    ]
    changed, audio_format = download(f"/v1/voice-changer/{arguments.voice}", VOICE_FORMATS, b"".join(parts),
                                     f"multipart/form-data; boundary={boundary}")
    write_wav(changed, audio_format, arguments.out, KINDS[arguments.kind], voice=arguments.kind == "voice")


def list_voices(arguments: argparse.Namespace) -> None:
    query = "?page_size=100" + (f"&search={urllib.parse.quote(arguments.search)}" if arguments.search else "")
    try:
        voices = json.loads(request("/v2/voices" + query, method="GET"))["voices"]
    except Refused as refusal:
        sys.exit(str(refusal))
    for voice in voices:
        print(f"{voice['voice_id']}  {voice['name']}  ({voice.get('category', '')})")


def main() -> None:
    parser = argparse.ArgumentParser(description="ElevenLabs sounds and voices as levelled 16-bit WAV for Unity")
    commands = parser.add_subparsers(required=True)
    effect = commands.add_parser("sfx")
    effect.add_argument("prompt")
    effect.add_argument("out")
    effect.add_argument("--seconds", type=float)
    effect.add_argument("--influence", type=float, default=0.3)
    effect.add_argument("--loop", action="store_true")
    effect.add_argument("--kind", choices=sorted(KINDS), default="oneshot")
    effect.add_argument("--model", default=SOUND_MODEL)
    effect.set_defaults(run=sound_effect)
    speech = commands.add_parser("speak")
    speech.add_argument("voice")
    speech.add_argument("text")
    speech.add_argument("out")
    speech.add_argument("--model", default=SPEECH_MODEL)
    speech.set_defaults(run=speak)
    changer = commands.add_parser("change")
    changer.add_argument("voice")
    changer.add_argument("source")
    changer.add_argument("out")
    changer.add_argument("--kind", choices=sorted(KINDS), default="voice")
    changer.add_argument("--model", default=VOICE_CHANGE_MODEL)
    changer.set_defaults(run=change_voice)
    voices = commands.add_parser("voices")
    voices.add_argument("search", nargs="?")
    voices.set_defaults(run=list_voices)
    arguments = parser.parse_args()
    arguments.run(arguments)


if __name__ == "__main__":
    main()
