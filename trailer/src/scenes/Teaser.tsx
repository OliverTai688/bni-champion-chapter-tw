import { AbsoluteFill, useCurrentFrame } from "remotion";
import { SceneFrame } from "../components/SceneFrame";
import { Gold } from "../components/Text";
import { prog, rise } from "../motion";
import { C } from "../theme";
import type { SceneProps } from "../timeline";

export const Teaser: React.FC<SceneProps> = ({ frames, cues }) => {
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
        <div
          style={{
            fontSize: 190,
            fontWeight: 600,
            letterSpacing: 8,
            opacity: prog(frame, cues[0], 12),
            scale: 1.18 - 0.18 * prog(frame, cues[0], 40),
          }}
        >
          而這，<Gold>只是開始</Gold>
        </div>
        <div
          style={{
            width: 760 * prog(frame, cues[0] + 14, 30),
            height: 4,
            marginTop: 44,
            borderRadius: 2,
            background: C.gold,
          }}
        />
        <div
          style={{
            marginTop: 40,
            fontSize: 44,
            letterSpacing: 26,
            color: C.gold,
            ...rise(frame, cues[0] + 22, 24),
          }}
        >
          COMING SOON
        </div>
      </AbsoluteFill>
    </SceneFrame>
  );
};
