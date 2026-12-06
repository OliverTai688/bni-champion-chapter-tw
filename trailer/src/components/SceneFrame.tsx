import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { FONT, C } from "../theme";

/** Wraps a scene and fades it in and out so cuts land softly on the shared backdrop. */
export const SceneFrame: React.FC<{
  frames: number;
  children: React.ReactNode;
}> = ({ frames, children }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(
    frame,
    [0, 9, frames - 9, frames - 1],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  return (
    <AbsoluteFill style={{ opacity, fontFamily: FONT, color: C.text }}>
      {children}
    </AbsoluteFill>
  );
};
