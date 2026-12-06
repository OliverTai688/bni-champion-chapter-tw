import { useCurrentFrame } from "remotion";
import { Phone } from "../components/Devices";
import { SceneFrame } from "../components/SceneFrame";
import { Chip, Eyebrow, Gold, Headline } from "../components/Text";
import { rise } from "../motion";
import { C } from "../theme";
import type { SceneProps } from "../timeline";

const CHOICES = ["找代理", "請假", "會出席"];

export const Leave: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();

  return (
    <SceneFrame frames={frames}>
      <Phone
        src="m-leave"
        height={800}
        style={{ left: 130, top: 96, ...rise(frame, 2, 120, 26) }}
      />
      <Phone
        src="m-me-events"
        height={700}
        style={{ left: 560, top: 190, ...rise(frame, cues[2], 120, 26) }}
      />
      <div style={{ position: "absolute", left: 1010, top: 200, width: 820 }}>
        <Eyebrow style={rise(frame, 2, 24)}>請假 · 代理登記</Eyebrow>
        <Headline size={116} style={{ marginTop: 34, ...rise(frame, cues[0]) }}>
          {"不能出席？\n"}
          <Gold>先登記</Gold>
        </Headline>
        <div style={{ display: "flex", gap: 20, marginTop: 54 }}>
          {CHOICES.map((choice, index) => (
            <Chip
              key={choice}
              active={index === 0}
              style={rise(frame, cues[1] + index * 7, 36)}
            >
              {choice}
            </Chip>
          ))}
        </div>
        <div
          style={{
            marginTop: 50,
            fontSize: 46,
            color: C.muted,
            ...rise(frame, cues[2] + 6, 30),
          }}
        >
          幹部排座位時，<span style={{ color: C.ok }}>立刻看得到</span>
        </div>
      </div>
    </SceneFrame>
  );
};
