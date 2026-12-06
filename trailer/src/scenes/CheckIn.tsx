import { useCurrentFrame } from "remotion";
import { Browser, Phone, Shot } from "../components/Devices";
import { SceneFrame } from "../components/SceneFrame";
import { Chip, Eyebrow, Gold, Headline } from "../components/Text";
import { prog, rise, slide } from "../motion";
import type { SceneProps } from "../timeline";

export const CheckIn: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();

  return (
    <SceneFrame frames={frames}>
      <div style={{ position: "absolute", left: 110, top: 52 }}>
        <Eyebrow style={rise(frame, 2, 24)}>簽到 · 座位</Eyebrow>
        <Headline size={76} style={{ marginTop: 20, ...rise(frame, cues[1]) }}>
          手機點一下，<Gold>完成簽到</Gold>
        </Headline>
      </div>
      <Browser
        width={1130}
        url="長冠軍工具箱 / 活動頁"
        style={{ left: 670, top: 248, ...slide(frame, 10, 90) }}
      >
        <Shot
          src="d-event"
          scale={1 + 0.5 * prog(frame, cues[2], 40)}
          origin="56% 92%"
        />
      </Browser>
      <Phone
        src="m-checkin"
        height={650}
        style={{ left: 150, top: 256, ...rise(frame, 4, 110, 26) }}
      />
      <Chip
        active
        style={{
          position: "absolute",
          left: 1470,
          top: 208,
          fontSize: 38,
          ...rise(frame, cues[2], 30),
        }}
      >
        即時座位圖
      </Chip>
    </SceneFrame>
  );
};
