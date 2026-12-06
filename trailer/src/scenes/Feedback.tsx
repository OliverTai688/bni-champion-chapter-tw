import { useCurrentFrame } from "remotion";
import { SceneFrame } from "../components/SceneFrame";
import { ConceptNote, Eyebrow, Gold, Headline } from "../components/Text";
import { rise, slide } from "../motion";
import { C } from "../theme";
import type { SceneProps } from "../timeline";

const NOTES = [
  "一對一可以加上提醒嗎？",
  "投票結果想看歷史紀錄",
  "簽到流程還能再快一點",
];

export const Feedback: React.FC<SceneProps> = ({ frames, cues }) => {
  const frame = useCurrentFrame();

  return (
    <SceneFrame frames={frames}>
      <ConceptNote />
      <div style={{ position: "absolute", left: 130, top: 190, width: 820 }}>
        <Eyebrow style={rise(frame, 2, 24)}>即將登場 · COMING SOON</Eyebrow>
        <Headline size={136} style={{ marginTop: 26, ...rise(frame, cues[0]) }}>
          <Gold>回饋</Gold>模組
        </Headline>
        <div
          style={{
            marginTop: 44,
            fontSize: 58,
            fontWeight: 600,
            lineHeight: 1.4,
          }}
        >
          <div style={rise(frame, cues[1], 30)}>你的每一個建議</div>
          <div style={rise(frame, cues[2], 30)}>
            讓商會系統<Gold>更完整</Gold>
          </div>
        </div>
      </div>
      {NOTES.map((note, index) => {
        const done = frame >= cues[3] + index * 6;
        return (
          <div
            key={note}
            style={{
              position: "absolute",
              left: 960 + index * 30,
              top: 230 + index * 190,
              width: 840,
              boxSizing: "border-box",
              display: "flex",
              alignItems: "center",
              gap: 24,
              padding: "28px 30px",
              borderRadius: 28,
              background: C.surf,
              border: `2px solid ${done ? "rgba(91,190,159,0.6)" : C.line}`,
              ...slide(frame, cues[1] + index * 9, 120),
            }}
          >
            <div
              style={{
                flexShrink: 0,
                width: 76,
                height: 76,
                borderRadius: 38,
                background: C.surf2,
                border: `2px solid ${C.gold}`,
                color: C.gold,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 36,
                fontWeight: 600,
              }}
            >
              夥
            </div>
            <div style={{ flex: 1, fontSize: 38, fontWeight: 600 }}>{note}</div>
            <div
              style={{
                flexShrink: 0,
                padding: "8px 18px",
                borderRadius: 999,
                fontSize: 26,
                fontWeight: 600,
                color: done ? C.ok : C.muted,
                background: done ? "rgba(91,190,159,0.16)" : C.surf2,
                ...rise(frame, cues[2] + index * 6, 16),
              }}
            >
              {done ? "已排入更新" : "已收到"}
            </div>
          </div>
        );
      })}
    </SceneFrame>
  );
};
