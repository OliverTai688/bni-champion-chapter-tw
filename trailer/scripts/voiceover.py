"""Generate the Chinese voiceover and caption timings for the trailer.

Reads src/script.json, writes public/audio/<scene>.mp3 and src/timeline.json.
Needs `pip install edge-tts` (Microsoft neural voices, no API key).

    python scripts/voiceover.py
"""

import asyncio
import json
import re
import subprocess
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = json.loads((ROOT / "src" / "script.json").read_text(encoding="utf-8"))
AUDIO_DIR = ROOT / "public" / "audio"
AUDIO_DIR.mkdir(parents=True, exist_ok=True)

SPOKEN = re.compile(r"[^\w]", re.UNICODE)


def spoken(text: str) -> str:
    return SPOKEN.sub("", text)


def probe_seconds(path: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
        capture_output=True,
        text=True,
        check=True,
    )
    return float(out.stdout.strip())


async def synth(scene: dict) -> dict:
    text = "".join(scene["lines"])
    target = AUDIO_DIR / f"{scene['id']}.mp3"
    communicate = edge_tts.Communicate(
        text, SCRIPT["voice"], rate=SCRIPT["rate"], boundary="WordBoundary"
    )
    words = []
    with target.open("wb") as handle:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                handle.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                words.append(
                    {
                        "text": spoken(chunk["text"]),
                        "start": chunk["offset"] / 1e7,
                        "end": (chunk["offset"] + chunk["duration"]) / 1e7,
                    }
                )
    words = [word for word in words if word["text"]]
    duration = probe_seconds(target)

    # Map each caption line onto the word boundaries by counting spoken characters.
    captions = []
    cursor = 0
    for line in scene["lines"]:
        need = len(spoken(line))
        got = 0
        first = cursor
        while cursor < len(words) and got < need:
            got += len(words[cursor]["text"])
            cursor += 1
        chunk = words[first:cursor]
        if not chunk:
            raise RuntimeError(f"no word timings for line {line!r} in {scene['id']}")
        captions.append(
            {
                "text": line.rstrip("，。；！"),
                "start": round(chunk[0]["start"], 3),
                "end": round(chunk[-1]["end"], 3),
            }
        )
    # Hold each caption until the next one starts so the subtitle never flickers.
    for index, caption in enumerate(captions):
        nxt = captions[index + 1]["start"] if index + 1 < len(captions) else duration
        caption["end"] = round(max(caption["end"], nxt - 0.04), 3)

    return {"id": scene["id"], "audio": f"audio/{target.name}", "duration": round(duration, 3), "captions": captions}


async def main() -> None:
    scenes = []
    for scene in SCRIPT["scenes"]:
        result = await synth(scene)
        scenes.append(result)
        print(f"{result['id']:<12} {result['duration']:>6.2f}s  {len(result['captions'])} captions")
    (ROOT / "src" / "timeline.json").write_text(
        json.dumps({"voice": SCRIPT["voice"], "scenes": scenes}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print("total voice", round(sum(scene["duration"] for scene in scenes), 2), "s")


asyncio.run(main())
