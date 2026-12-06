// Writes out/長冠軍工具箱_預告片.srt from the same timings the video uses.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
const timeline = read("src/timeline.json");
const { fps, leadFrames, tailFrames } = read("src/timing.json");

const stamp = (seconds) => {
  const ms = Math.round(seconds * 1000);
  const pad = (value, size = 2) => String(value).padStart(size, "0");
  return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
};

let cursor = 0;
let index = 0;
const blocks = [];
for (const scene of timeline.scenes) {
  const offset = (cursor + leadFrames) / fps;
  for (const caption of scene.captions) {
    index += 1;
    blocks.push(`${index}\n${stamp(offset + caption.start)} --> ${stamp(offset + caption.end)}\n${caption.text}\n`);
  }
  cursor += leadFrames + Math.ceil(scene.duration * fps) + tailFrames;
}

fs.mkdirSync(path.join(root, "out"), { recursive: true });
const target = path.join(root, "out", "長冠軍工具箱_預告片.srt");
fs.writeFileSync(target, blocks.join("\n"), "utf8");
console.log(`${index} captions -> ${target}`);
