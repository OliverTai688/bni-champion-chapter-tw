import { useCurrentFrame } from "remotion";
import { Phone } from "../components/Devices";
import { SceneFrame } from "../components/SceneFrame";
import { Chip, ConceptNote, Eyebrow, Gold, Headline } from "../components/Text";
import { rise } from "../motion";
import { C } from "../theme";
import type { SceneProps } from "../timeline";

const STEPS = [
  { no: "01", title: "約訪", hint: "找到想認識的夥伴" },
  { no: "02", title: "紀錄", hint: "留下會面的重點" },
  { no: "03", title: "下一步", hint: "追蹤引薦與合作" },
];

export const OneToOne: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();

  return (
    <SceneFrame frames={frames}>
      <ConceptNote />
      <Phone
        src="m-me-one-to-ones"
        height={780}
        style={{ left: 130, top: 110, ...rise(frame, 2, 120, 26) }}
      />
      <div style={{ position: "absolute", left: 640, top: 150, width: 1190 }}>
        <Eyebrow style={rise(frame, 2, 24)}>即將登場 · COMING SOON</Eyebrow>
        <Headline size={136} style={{ marginTop: 26, ...rise(frame, cues[0]) }}>
          <Gold>一對一</Gold>模組
        </Headline>
        <div style={{ display: "flex", gap: 24, marginTop: 44 }}>
          {STEPS.map((step, index) => (
            <div
              key={step.no}
              style={{
                width: 350,
                padding: "26px 30px 30px",
                borderRadius: 24,
                background: C.surf,
                border: `2px solid ${C.line}`,
                ...rise(frame, cues[1] + index * 9, 44),
              }}
            >
              <div style={{ fontSize: 28, color: C.gold, letterSpacing: 4 }}>
                {step.no}
              </div>
              <div style={{ marginTop: 6, fontSize: 60, fontWeight: 600 }}>
                {step.title}
              </div>
              <div style={{ marginTop: 8, fontSize: 30, color: C.muted }}>
                {step.hint}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 24, marginTop: 44 }}>
          <Chip style={{ fontSize: 46, ...rise(frame, cues[3], 36) }}>
            建立自己的人脈
          </Chip>
          <Chip active style={{ fontSize: 46, ...rise(frame, cues[4], 36) }}>
            發展公司品牌
          </Chip>
        </div>
      </div>
    </SceneFrame>
  );
};
