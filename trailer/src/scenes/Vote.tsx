import { useCurrentFrame } from "remotion";
import { Phone } from "../components/Devices";
import { SceneFrame } from "../components/SceneFrame";
import { Eyebrow, Gold, Headline } from "../components/Text";
import { rise } from "../motion";
import { C } from "../theme";
import type { SceneProps } from "../timeline";

export const Vote: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();

  return (
    <SceneFrame frames={frames}>
      <div style={{ position: "absolute", left: 130, top: 210, width: 900 }}>
        <Eyebrow style={rise(frame, 2, 24)}>投票 · 抽獎</Eyebrow>
        <Headline size={116} style={{ marginTop: 34 }}>
          <div style={rise(frame, cues[0])}>長冠軍之星</div>
          <div style={rise(frame, cues[1])}>
            <Gold>禮物抽獎</Gold>
          </div>
        </Headline>
        <div
          style={{
            marginTop: 50,
            fontSize: 52,
            color: C.muted,
            ...rise(frame, cues[2], 30),
          }}
        >
          例會的氣氛，<span style={{ color: C.text }}>直接拉滿</span>
        </div>
      </div>
      <Phone
        src="m-vote"
        height={800}
        style={{ left: 1030, top: 96, ...rise(frame, 2, 120, 26) }}
      />
      <Phone
        src="m-lottery"
        height={700}
        style={{ left: 1460, top: 190, ...rise(frame, cues[1], 120, 26) }}
      />
    </SceneFrame>
  );
};
