import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Logo } from "../components/Logo";
import { SceneFrame } from "../components/SceneFrame";
import { Chip, Gold, Headline } from "../components/Text";
import { prog, rise } from "../motion";
import { C } from "../theme";
import type { SceneProps } from "../timeline";

const STEPS = ["簽到", "座位", "投票", "抽獎", "散會"];

export const Intro: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();
  const reveal = cues[3];

  return (
    <SceneFrame frames={frames}>
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: 90,
          opacity: 1 - prog(frame, reveal - 12, 12),
          translate: `0px ${-prog(frame, reveal - 12, 12) * 60}px`,
        }}
      >
        <div
          style={{
            fontSize: 66,
            color: C.muted,
            letterSpacing: 6,
            ...rise(frame, cues[0]),
          }}
        >
          每一週的例會
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 22,
            marginTop: 54,
          }}
        >
          {STEPS.map((step, index) => (
            <div
              key={step}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 22,
                ...rise(frame, cues[1] + index * 6, 30),
              }}
            >
              {index > 0 ? (
                <span style={{ color: C.wall, fontSize: 40 }}>→</span>
              ) : null}
              <Chip active={index === 0}>{step}</Chip>
            </div>
          ))}
        </div>
        <Headline
          size={156}
          style={{ marginTop: 64, ...rise(frame, cues[2], 60) }}
        >
          其實可以<Gold>更從容</Gold>
        </Headline>
      </AbsoluteFill>

      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: 90,
        }}
      >
        <Logo
          tileStyle={{
            opacity: prog(frame, reveal, 14),
            scale: 0.6 + 0.4 * prog(frame, reveal, 24),
          }}
          nameStyle={rise(frame, reveal + 5, 50)}
          subStyle={rise(frame, reveal + 12, 30)}
        />
        <div
          style={{
            marginTop: 70,
            fontSize: 64,
            fontWeight: 600,
            letterSpacing: 3,
            ...rise(frame, cues[4], 40),
          }}
        >
          分會的大小事，收進<Gold>同一個地方</Gold>
        </div>
      </AbsoluteFill>
    </SceneFrame>
  );
};
