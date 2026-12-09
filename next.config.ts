import type { NextConfig } from "next";

const DECK_SKILL = ["./tools/weekly-deck/SKILL.md", "./tools/weekly-deck/references/sections.md"];

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // The 長冠軍產業鏈儀表板 export is about 1 MB with member photos (ARC-013).
      bodySizeLimit: "4mb",
    },
  },
  // The seating playbook is read at run time by the AI seating API and 阿麒 (ARC-009 §6).
  outputFileTracingIncludes: {
    "/api/mcp": ["./docs/02_architecture-and-rules/seating-playbook.md"],
    "/api/v1/ai/**": ["./docs/02_architecture-and-rules/seating-playbook.md"],
    "/api/cron/a-qi/**": ["./docs/02_architecture-and-rules/seating-playbook.md"],
    "/api/line/webhook": ["./docs/02_architecture-and-rules/seating-playbook.md", "./docs/02_architecture-and-rules/weekly-deck-guide.md"],
    "/console/a-qi": ["./docs/02_architecture-and-rules/seating-playbook.md", "./docs/02_architecture-and-rules/weekly-deck-guide.md"],
    "/console/a-qi/**": ["./docs/02_architecture-and-rules/seating-playbook.md", "./docs/02_architecture-and-rules/weekly-deck-guide.md", ...DECK_SKILL],
    // 阿麒 writes the weekly deck's 組裝清單 from the bni-weekly-deck skill (PLN-010 DK-006).
    "/api/deck-builds/**": DECK_SKILL,
    "/deck/**": DECK_SKILL,
  },
  // The older pages now live in the chamber toolbox. Every old address keeps
  // working: printed QR codes point at /w/<slug>, which /e/<key> also resolves.
  async redirects() {
    return [
      { source: "/w/:slug", destination: "/e/:slug", permanent: true },
      { source: "/w/:slug/vote", destination: "/e/:slug/vote", permanent: true },
      { source: "/pre-leave", destination: "/leave", permanent: true },
      { source: "/seats", destination: "/console/events", permanent: false },
      { source: "/seats/print", destination: "/console/events", permanent: false },
      { source: "/seats/:weekId", destination: "/console/events/:weekId/seating/grid", permanent: false },
      { source: "/admin", destination: "/console", permanent: false },
      { source: "/admin/events/:weekId", destination: "/console/events/:weekId", permanent: false },
    ];
  },
};

export default nextConfig;
