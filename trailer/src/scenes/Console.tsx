import { useCurrentFrame } from "remotion";
import { Browser, Shot } from "../components/Devices";
import { SceneFrame } from "../components/SceneFrame";
import { Eyebrow, Gold, Headline } from "../components/Text";
import { prog, rise, slide } from "../motion";
import { C } from "../theme";
import type { SceneProps } from "../timeline";

const TAGS = ["出席", "排座", "投票", "禮物", "燈號"];

export const Console: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();
  const step = (cues[2] - cues[1]) / 4;

  // Each screen cuts in on the word that names it in the voiceover.
  const shots = [
    { src: "d-console", at: 0, tag: -1 },
    { src: "d-console-attendance", at: cues[1], tag: 0 },
    { src: "d-console-seating", at: cues[1] + step, tag: 1 },
    { src: "d-console-polls", at: cues[1] + step * 2, tag: 2 },
    { src: "d-console-gifts", at: cues[1] + step * 3, tag: 3 },
    { src: "d-console-scorecard", at: cues[2], tag: 4 },
    { src: "d-console-event", at: cues[3], tag: -1 },
  ];
  const current = shots.reduce(
    (found, shot) => (frame >= shot.at ? shot : found),
    shots[0],
  );
  const allOn = frame >= cues[3];

  return (
    <SceneFrame frames={frames}>
      <div style={{ position: "absolute", left: 110, top: 120, width: 400 }}>
        <Eyebrow style={rise(frame, 2, 24)}>領導團隊</Eyebrow>
        <Headline size={120} style={{ marginTop: 30, ...rise(frame, cues[0]) }}>
          <Gold>中控台</Gold>
        </Headline>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 16,
            marginTop: 48,
          }}
        >
          {TAGS.map((tag, index) => {
            const on = allOn || current.tag === index;
            return (
              <div
                key={tag}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 20,
                  width: 300,
                  padding: "14px 28px",
                  borderRadius: 16,
                  fontSize: 40,
                  fontWeight: 600,
                  border: `2px solid ${on ? C.gold : C.line}`,
                  background: on ? C.goldSoft : C.surf,
                  color: on ? C.gold : C.muted,
                  ...rise(frame, cues[0] + 10 + index * 4, 30),
                }}
              >
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    background: on ? C.gold : C.wall,
                  }}
                />
                {tag}
              </div>
            );
          })}
        </div>
      </div>
      <Browser
        width={1290}
        url="長冠軍工具箱 / 領導團隊中控"
        style={{ left: 530, top: 112, ...slide(frame, 4, 100) }}
      >
        {shots.map((shot) => (
          <Shot
            key={shot.src}
            src={shot.src}
            opacity={prog(frame, shot.at, 6)}
            scale={1 + 0.06 * prog(frame, shot.at, 110)}
          />
        ))}
      </Browser>
    </SceneFrame>
  );
};
