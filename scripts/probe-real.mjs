import puppeteer from "puppeteer-core";

const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
  defaultViewport: { width: 1512, height: 950 },
});
const page = await browser.newPage();
const errors = [];
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(e.message));

await page.goto("http://127.0.0.1:5180/", { waitUntil: "domcontentloaded" });
await new Promise((r) => setTimeout(r, 800));

const mode = await page.evaluate(
  () => document.querySelector(".sidebar__footer")?.textContent?.trim() ?? null,
);

await page.click(".topbar .btn--primary");
await new Promise((r) => setTimeout(r, 300));
await page.type("#dl-url", "http://127.0.0.1:5180/api/fixture/32");
await page.click('.dialog__foot button[type="submit"]');

const samples = [];
for (let i = 0; i < 40; i += 1) {
  await new Promise((r) => setTimeout(r, 400));
  const state = await page.evaluate(() => {
    const row = document.querySelector(".row");
    if (!row) return null;
    return {
      name: row.querySelector(".row__name")?.textContent ?? "",
      status: row.className,
      speed: row.querySelector(".col-speed .num")?.textContent ?? "",
      progress: row.querySelector(".progress-meta .num")?.textContent ?? "",
      toast: document.querySelector(".toast__title")?.textContent ?? null,
    };
  });
  if (state) samples.push(state);
  if (state && /row--completed/.test(state.status)) break;
}

await page.screenshot({ path: ".thinkrail/shots/real.png" });
console.log(JSON.stringify({ mode, samples: samples.slice(-6), errors }, null, 1));
await browser.close();
