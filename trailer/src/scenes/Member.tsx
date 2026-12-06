import { useCurrentFrame } from "remotion";
import { Phone } from "../components/Devices";
import { SceneFrame } from "../components/SceneFrame";
import { Chip, Eyebrow, Gold, Headline } from "../components/Text";
import { rise } from "../motion";
import { C } from "../theme";
import type { SceneProps } from "../timeline";

const ITEMS = ["我的座位", "出席紀錄", "燈號分數"];

export const Member: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();

  return (
    <SceneFrame frames={frames}>
      <Phone
        src="m-me"
        height={800}
        style={{ left: 130, top: 96, ...rise(frame, 2, 120, 26) }}
      />
      <Phone
        src="m-me-scorecard"
        height={700}
        style={{ left: 560, top: 190, ...rise(frame, cues[1] + 8, 120, 26) }}
      />
      <div style={{ position: "absolute", left: 1010, top: 170, width: 840 }}>
        <Eyebrow style={rise(frame, 2, 24)}>會員區</Eyebrow>
        <Headline size={116} style={{ marginTop: 34 }}>
          <div style={rise(frame, cues[0])}>我的大小事</div>
          <div style={rise(frame, cues[2])}>
            <Gold>一目了然</Gold>
          </div>
        </Headline>
        <div style={{ display: "flex", gap: 18, marginTop: 50 }}>
          {ITEMS.map((item, index) => (
            <Chip
              key={item}
              style={{
                fontSize: 36,
                padding: "16px 26px",
                ...rise(frame, cues[1] + index * 9, 36),
              }}
            >
              {item}
            </Chip>
          ))}
        </div>
        <div
          style={{
            marginTop: 44,
            padding: "26px 34px",
            borderRadius: 22,
            border: `2px solid rgba(217,168,69,0.55)`,
            background: C.goldSoft,
            fontSize: 44,
            fontWeight: 600,
            ...rise(frame, cues[3], 36),
          }}
        >
          距離<span style={{ color: C.ok }}>綠燈</span>還差幾分？直接告訴你
        </div>
      </div>
    </SceneFrame>
  );
};
