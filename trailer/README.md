# 長冠軍工具箱 預告片

Standalone [Remotion](https://www.remotion.dev/) project that renders the promo trailer for the site.
It is excluded from the Next.js app's `tsconfig.json` and ESLint config and has its own dependencies.

- Storyboard and narration: [分鏡腳本.md](./分鏡腳本.md)
- Output: `out/長冠軍工具箱_預告片.mp4` and `.srt` (the `out/` folder is git-ignored)

## Pipeline

| Step | Command | Reads | Writes |
| --- | --- | --- | --- |
| Screenshots of the real site | `npm run capture` | local dev site on `localhost:3217` | `public/shots/*.png` |
| Chinese voiceover + caption timings | `npm run voiceover` | `src/script.json` | `public/audio/<scene>.mp3`, `src/timeline.json` |
| Backing track | `npm run music` | `src/timeline.json` | `public/audio/bgm.wav` |
| Preview | `npm run dev` | | Remotion Studio |
| Render | `npm run render` | | `out/*.mp4`, `out/*.srt` |

`voiceover` needs `pip install edge-tts`; `music` needs `pip install numpy`.

`capture` signs in to the leadership console with the local dev password
(`TBX_DEV_PASSWORD`, same default as `.claude/launch.json`) and picks a member
identity through `/login` (`TRAILER_MEMBER`). Point it at another event with
`TRAILER_EVENT=YYYY-MM-DD`.

Scene lengths follow the voiceover: edit a line in `src/script.json`, rerun
`voiceover`, `music` and `render`, and the timing updates itself.
