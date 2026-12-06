// Captures real screens from the local dev site into public/shots for the trailer.
// Usage: node scripts/capture.mjs  (dev server must be running on BASE)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const BASE = process.env.TRAILER_BASE ?? "http://localhost:3217";
const EVENT = process.env.TRAILER_EVENT ?? "2026-10-06";
const MEMBER = process.env.TRAILER_MEMBER ?? "戴宇星";
const PASSWORD = process.env.TBX_DEV_PASSWORD ?? "toolbox-local-dev";
const CHROME =
  process.env.CHROME_PATH ??
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const outDir = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "public",
  "shots",
);
fs.mkdirSync(outDir, { recursive: true });

const DESKTOP = { width: 1280, height: 720, deviceScaleFactor: 3 };
const MOBILE = {
  width: 390,
  height: 844,
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
};

const HIDE_DEV_UI = `nextjs-portal, [data-nextjs-toast], #__next-build-watcher { display: none !important; }
*::-webkit-scrollbar { display: none !important; }`;

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--hide-scrollbars", "--force-color-profile=srgb"],
});

async function shoot(page, name, url, { fullPage = false, before } = {}) {
  await page.goto(BASE + url, { waitUntil: "networkidle2", timeout: 90000 });
  await page.addStyleTag({ content: HIDE_DEV_UI });
  if (before) await before(page);
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage });
  console.log("shot", name, page.url());
}

// ---------- Desktop: public + leadership console ----------
const desktop = await browser.newPage();
await desktop.setViewport(DESKTOP);
await desktop.goto(BASE + "/", { waitUntil: "networkidle2", timeout: 90000 });
const access = await desktop.evaluate(async (password) => {
  const res = await fetch("/api/admin/access", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  return res.status;
}, PASSWORD);
console.log("console access", access);

await shoot(desktop, "d-home", "/");
await shoot(desktop, "d-event", `/e/${EVENT}`);
await shoot(desktop, "d-lottery", `/e/${EVENT}/lottery`);
await shoot(desktop, "d-console", "/console");
await shoot(desktop, "d-console-events", "/console/events");
await shoot(desktop, "d-console-event", `/console/events/${EVENT}`);
await shoot(desktop, "d-console-attendance", `/console/events/${EVENT}/attendance`);
await shoot(desktop, "d-console-seating", `/console/events/${EVENT}/seating`);
await shoot(desktop, "d-console-polls", `/console/events/${EVENT}/polls`);
await shoot(desktop, "d-console-gifts", `/console/events/${EVENT}/gifts`);
await shoot(desktop, "d-console-scorecard", "/console/scorecard");
await shoot(desktop, "d-console-members", "/console/members");
await shoot(desktop, "d-console-venues", "/console/venues");
await shoot(desktop, "d-console-one-to-ones", "/console/one-to-ones");
await desktop.close();

// ---------- Mobile: public + member area ----------
const mobile = await browser.newPage();
await mobile.setViewport(MOBILE);
await shoot(mobile, "m-home", "/");
await shoot(mobile, "m-event", `/e/${EVENT}`);
await shoot(mobile, "m-checkin", `/e/${EVENT}/check-in`);
await shoot(mobile, "m-vote", `/e/${EVENT}/vote`);
await shoot(mobile, "m-lottery", `/e/${EVENT}/lottery`);
await shoot(mobile, "m-leave", "/leave");

// Pick the member identity through the real /login picker.
await mobile.goto(BASE + "/login?next=/me", { waitUntil: "networkidle2" });
const picked = await mobile.evaluate((name) => {
  const option = [...document.querySelectorAll('[role="option"]')].find((el) =>
    el.textContent.includes(name),
  );
  if (!option) return false;
  option.click();
  return true;
}, MEMBER);
console.log("member picked", picked);
if (picked) {
  await new Promise((r) => setTimeout(r, 300));
  await Promise.all([
    mobile.waitForNavigation({ waitUntil: "networkidle2", timeout: 60000 }),
    mobile.evaluate(() =>
      document.querySelector('form button[type="submit"]').click(),
    ),
  ]);
  await shoot(mobile, "m-me", "/me");
  await shoot(mobile, "m-me-events", "/me/events");
  await shoot(mobile, "m-me-scorecard", "/me/scorecard");
  await shoot(mobile, "m-me-one-to-ones", "/me/one-to-ones");
  await shoot(mobile, "m-me-profile", "/me/profile");
}
await mobile.close();
await browser.close();
