import { useCurrentFrame } from "remotion";
import { Phone } from "../components/Devices";
import { SceneFrame } from "../components/SceneFrame";
import { Chip, Eyebrow, Gold, Headline } from "../components/Text";
import { prog, rise } from "../motion";
import type { SceneProps } from "../timeline";

const ACTIONS = ["簽到", "座位", "投票", "抽獎"];

export const Home: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();

  return (
    <SceneFrame frames={frames}>
      <div style={{ position: "absolute", left: 130, top: 200, width: 900 }}>
        <Eyebrow style={rise(frame, 2, 24)}>首頁入口</Eyebrow>
        <Headline size={124} style={{ marginTop: 34, ...rise(frame, cues[0]) }}>
          {"打開首頁\n"}
          <Gold>一鍵直達</Gold>
        </Headline>
        <div style={{ display: "flex", gap: 22, marginTop: 60 }}>
          {ACTIONS.map((action, index) => (
            <Chip
              key={action}
              active={index === 0}
              style={{
                fontSize: 46,
                padding: "20px 40px",
                ...rise(frame, cues[1] + index * 7, 36),
              }}
            >
              {action}
            </Chip>
          ))}
        </div>
      </div>
      <Phone
        src="m-home"
        height={800}
        style={{
          left: 1250,
          top: 96,
          scale: 1 + 0.03 * prog(frame, 0, frames),
          ...rise(frame, 2, 120, 26),
        }}
      />
    </SceneFrame>
  );
};
