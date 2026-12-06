import type { CSSProperties } from "react";
import { Img, staticFile } from "remotion";
import { C } from "../theme";

const shot = (name: string) => staticFile(`shots/${name}.png`);

/** Phone mock showing a real mobile screenshot of the site. */
export const Phone: React.FC<{
  src: string;
  height?: number;
  style?: CSSProperties;
}> = ({ src, height = 760, style }) => {
  const width = Math.round((height * 390) / 844) + 20;
  return (
    <div
      style={{
        position: "absolute",
        boxSizing: "border-box",
        width,
        height: height + 20,
        padding: 10,
        borderRadius: height * 0.075,
        background: "#05070a",
        boxShadow: `0 0 0 2px #3a414d, 0 50px 110px rgba(0,0,0,0.6), 0 0 90px rgba(217,168,69,0.10)`,
        ...style,
      }}
    >
      <Img
        src={shot(src)}
        style={{
          display: "block",
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: "top",
          borderRadius: height * 0.062,
        }}
      />
    </div>
  );
};

/** Browser window mock. Children are layered inside the 16:9 viewport. */
export const Browser: React.FC<{
  width: number;
  url: string;
  style?: CSSProperties;
  children: React.ReactNode;
}> = ({ width, url, style, children }) => {
  const bar = 46;
  return (
    <div
      style={{
        position: "absolute",
        width,
        height: bar + (width * 9) / 16,
        borderRadius: 18,
        overflow: "hidden",
        background: C.surf,
        boxShadow: `0 0 0 2px #323945, 0 50px 120px rgba(0,0,0,0.6), 0 0 110px rgba(217,168,69,0.08)`,
        ...style,
      }}
    >
      <div
        style={{
          height: bar,
          display: "flex",
          alignItems: "center",
          gap: 9,
          padding: "0 18px",
          background: "#14181d",
          borderBottom: `1px solid ${C.line}`,
        }}
      >
        {["#d86b69", "#d9a845", "#5bbe9f"].map((color) => (
          <span
            key={color}
            style={{
              width: 12,
              height: 12,
              borderRadius: 6,
              background: color,
              opacity: 0.85,
            }}
          />
        ))}
        <span
          style={{
            marginLeft: 14,
            padding: "4px 18px",
            borderRadius: 999,
            background: C.surf2,
            color: C.muted,
            fontSize: 17,
            letterSpacing: 0.4,
          }}
        >
          {url}
        </span>
      </div>
      <div
        style={{
          position: "relative",
          width,
          height: (width * 9) / 16,
          overflow: "hidden",
          background: "#111418",
        }}
      >
        {children}
      </div>
    </div>
  );
};

/** A desktop screenshot filling the browser viewport, with optional zoom/pan. */
export const Shot: React.FC<{
  src: string;
  opacity?: number;
  scale?: number;
  origin?: string;
}> = ({ src, opacity = 1, scale = 1, origin = "50% 30%" }) => (
  <Img
    src={shot(src)}
    style={{
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      objectFit: "cover",
      opacity,
      scale,
      transformOrigin: origin,
    }}
  />
);
