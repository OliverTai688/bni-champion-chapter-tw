import type { CSSProperties } from "react";
import { C } from "../theme";

export const Eyebrow: React.FC<{
  children: React.ReactNode;
  style?: CSSProperties;
}> = ({ children, style }) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 12,
      padding: "10px 22px",
      borderRadius: 999,
      border: `1.5px solid rgba(217,168,69,0.55)`,
      background: C.goldSoft,
      color: C.gold,
      fontSize: 28,
      fontWeight: 600,
      letterSpacing: 3,
      ...style,
    }}
  >
    <span
      style={{ width: 10, height: 10, borderRadius: 5, background: C.gold }}
    />
    {children}
  </div>
);

export const Headline: React.FC<{
  children: React.ReactNode;
  size?: number;
  style?: CSSProperties;
}> = ({ children, size = 96, style }) => (
  <div
    style={{
      fontSize: size,
      fontWeight: 600,
      lineHeight: 1.16,
      letterSpacing: 1,
      whiteSpace: "pre-line",
      ...style,
    }}
  >
    {children}
  </div>
);

export const Gold: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span style={{ color: C.gold }}>{children}</span>
);

/** Rounded tag used for feature call-outs. */
export const Chip: React.FC<{
  children: React.ReactNode;
  active?: boolean;
  style?: CSSProperties;
}> = ({ children, active = false, style }) => (
  <div
    style={{
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "16px 34px",
      borderRadius: 18,
      fontSize: 40,
      fontWeight: 600,
      border: `2px solid ${active ? C.gold : C.line}`,
      background: active ? C.gold : C.surf,
      color: active ? C.goldInk : C.text,
      boxShadow: active ? "0 14px 50px rgba(217,168,69,0.28)" : "none",
      ...style,
    }}
  >
    {children}
  </div>
);

export const ConceptNote: React.FC = () => (
  <div
    style={{
      position: "absolute",
      right: 96,
      top: 70,
      color: C.faint,
      fontSize: 24,
      letterSpacing: 2,
    }}
  >
    ※ 概念示意，實際功能以上線版本為準
  </div>
);
