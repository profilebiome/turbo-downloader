import puppeteer from "puppeteer-core";
import path from "node:path";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const file = "file:///" + path.resolve("dist/TurboDownloader.html").split(path.sep).join("/");

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
  defaultViewport: { width: 1400, height: 900 },
});
const page = await browser.newPage();
const errors = [];
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(e.message));

await page.goto(file, { waitUntil: "networkidle0" });
await new Promise((r) => setTimeout(r, 900));

const info = await page.evaluate(() => ({
  rows: document.querySelectorAll(".row").length,
  kpis: document.querySelectorAll(".kpi").length,
  turbo: document.querySelector(".chip--turbo")?.className ?? null,
  title: document.title,
  storage: (() => {
    try {
      localStorage.setItem("probe", "1");
      localStorage.removeItem("probe");
      return true;
    } catch {
      return false;
    }
  })(),
}));

console.log(JSON.stringify({ ...info, errors }, null, 1));
await page.screenshot({ path: ".thinkrail/shots/standalone.png" });
await browser.close();
