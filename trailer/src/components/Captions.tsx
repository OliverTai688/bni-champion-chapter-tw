import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { SCENES } from "../timeline";
import { FONT } from "../theme";

const ALL = SCENES.flatMap((scene) => scene.captions);

/** Burned-in Traditional Chinese subtitles, timed from the voiceover word boundaries. */
export const Captions: React.FC = () => {
  const frame = useCurrentFrame();
  const active = ALL.find((c) => frame >= c.from && frame < c.to);
  if (!active) return null;

  return (
    <AbsoluteFill
      style={{
        justifyContent: "flex-end",
        alignItems: "center",
        paddingBottom: 46,
        fontFamily: FONT,
      }}
    >
      <div
        style={{
          padding: "12px 34px 14px",
          borderRadius: 16,
          background: "rgba(6,8,10,0.72)",
          color: "#ffffff",
          fontSize: 50,
          fontWeight: 600,
          letterSpacing: 2,
          textShadow: "0 2px 10px rgba(0,0,0,0.8)",
          opacity: interpolate(frame, [active.from, active.from + 4], [0.2, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          }),
        }}
      >
        {active.text}
      </div>
    </AbsoluteFill>
  );
};
