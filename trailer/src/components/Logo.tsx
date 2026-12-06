import type { CSSProperties } from "react";
import { C } from "../theme";

/** The site's 「冠」 gold tile + product name lockup. */
export const Logo: React.FC<{
  tileStyle?: CSSProperties;
  nameStyle?: CSSProperties;
  subStyle?: CSSProperties;
}> = ({ tileStyle, nameStyle, subStyle }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 48 }}>
    <div
      style={{
        width: 200,
        height: 200,
        borderRadius: 50,
        background: C.gold,
        color: C.goldInk,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 124,
        fontWeight: 900,
        boxShadow: "0 30px 100px rgba(217,168,69,0.35)",
        ...tileStyle,
      }}
    >
      冠
    </div>
    <div>
      <div
        style={{
          fontSize: 142,
          fontWeight: 600,
          lineHeight: 1.1,
          letterSpacing: 4,
          ...nameStyle,
        }}
      >
        長冠軍工具箱
      </div>
      <div
        style={{
          marginTop: 10,
          fontSize: 44,
          color: C.muted,
          letterSpacing: 6,
          ...subStyle,
        }}
      >
        BNI 長冠軍分會
      </div>
    </div>
  </div>
);
