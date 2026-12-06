import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C } from "../theme";

/** Persistent dark stage with slow-drifting gold glows, matching the site theme. */
export const Backdrop: React.FC = () => {
  const frame = useCurrentFrame();
  const a = Math.sin(frame / 140);
  const b = Math.cos(frame / 190);

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(900px 620px at ${22 + a * 6}% ${18 + b * 5}%, rgba(217,168,69,0.20), transparent 70%),
            radial-gradient(1000px 700px at ${82 + b * 5}% ${88 + a * 4}%, rgba(111,169,230,0.10), transparent 70%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(rgba(237,233,224,0.035) 1px, transparent 1px),
            linear-gradient(90deg, rgba(237,233,224,0.035) 1px, transparent 1px)`,
          backgroundSize: "96px 96px",
          backgroundPosition: `${-frame * 0.25}px ${-frame * 0.12}px`,
        }}
      />
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};
