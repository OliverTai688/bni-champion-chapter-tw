import { AbsoluteFill, useCurrentFrame } from "remotion";
import { Logo } from "../components/Logo";
import { SceneFrame } from "../components/SceneFrame";
import { Chip, Gold } from "../components/Text";
import { prog, rise } from "../motion";
import type { SceneProps } from "../timeline";

export const Outro: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();

  return (
    <SceneFrame frames={frames}>
      <AbsoluteFill
        style={{
          alignItems: "center",
          justifyContent: "center",
          paddingBottom: 100,
        }}
      >
        <Logo
          tileStyle={{
            opacity: prog(frame, cues[0], 14),
            scale: 0.6 + 0.4 * prog(frame, cues[0], 24),
          }}
          nameStyle={rise(frame, cues[0] + 5, 50)}
          subStyle={rise(frame, cues[0] + 12, 30)}
        />
        <div
          style={{
            marginTop: 64,
            fontSize: 72,
            fontWeight: 600,
            letterSpacing: 4,
            ...rise(frame, cues[1], 40),
          }}
        >
          和夥伴一起，<Gold>持續進化</Gold>
        </div>
        <Chip
          active
          style={{
            marginTop: 50,
            fontSize: 48,
            padding: "18px 56px",
            letterSpacing: 10,
            ...rise(frame, cues[2], 30),
          }}
        >
          敬請期待
        </Chip>
      </AbsoluteFill>
    </SceneFrame>
  );
};
