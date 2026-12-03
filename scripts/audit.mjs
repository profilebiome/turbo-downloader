import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.AUDIT_URL ?? "http://127.0.0.1:5180";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const OUT = path.resolve(".thinkrail/shots");
const AXE = path.resolve("node_modules/axe-core/axe.min.js");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const api = (p, init) => fetch(`${BASE}${p}`, init).then((r) => r.json());

fs.mkdirSync(OUT, { recursive: true });

const previous = await api("/api/downloads").catch(() => ({ tasks: [] }));
for (const task of previous.tasks ?? []) {
  await fetch(`${BASE}/api/downloads/${task.id}?file=1`, { method: "DELETE" }).catch(() => {});
}

const browser = await puppeteer.launch({
  executablePath: EDGE,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu", "--force-device-scale-factor=1"],
  defaultViewport: { width: 1512, height: 950, deviceScaleFactor: 1 },
});

let page = await browser.newPage();
const consoleErrors = [];
const attachListeners = (target) => {
  target.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  target.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
};
attachListeners(page);

const rect = (selector) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      x: Math.round(r.x),
      y: Math.round(r.y),
      w: Math.round(r.width),
      h: Math.round(r.height),
      display: getComputedStyle(el).display,
    };
  }, selector);

const overflow = () =>
  page.evaluate(() => ({
    doc: document.documentElement.scrollWidth,
    win: innerWidth,
    horizontalScroll: document.documentElement.scrollWidth > innerWidth + 1,
  }));

const runAxe = () =>
  page.evaluate(async () => {
    const result = await window.axe.run(document, {
      resultTypes: ["violations"],
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"],
      },
    });
    return result.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      count: v.nodes.length,
      sample: v.nodes[0] ? v.nodes[0].target.join(" ") : null,
      summary: v.nodes[0]?.failureSummary?.split("\n").slice(1, 3).join(" | ") ?? null,
    }));
  });

const created = [];
const report = { layout: {}, screens: {}, axe: {}, functional: {}, consoleErrors };

await page.goto(BASE, { waitUntil: "domcontentloaded", timeout: 30000 });
await page.waitForSelector(".statsbar", { timeout: 15000 });
await page.addScriptTag({ path: AXE });
await sleep(900);

report.functional.backend = await api("/api/health");

// Descarga larga para poder pausarla y medirla.
const big = await api("/api/downloads", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ url: `${BASE}/api/fixture/200`, connections: 8, name: "auditoria-200mb.bin" }),
});
created.push(big.id);
await page.waitForSelector(".row", { timeout: 20000 });
await sleep(1200);

report.mode = await page.evaluate(
  () => document.querySelector(".sidebar__footer")?.textContent?.trim() ?? null,
);

report.layout = {
  viewport: await page.evaluate(() => ({ w: innerWidth, h: innerHeight })),
  row: await rect(".row"),
  rowMain: await rect(".row__main"),
  head: await rect(".list-head"),
  columns: await page.evaluate(() =>
    getComputedStyle(document.querySelector(".workspace")).gridTemplateColumns,
  ),
  overflow: await overflow(),
};
report.axe["1512-dark"] = await runAxe();
await page.screenshot({ path: path.join(OUT, "01-inicio.png") });

// Pausa real desde la fila (la descarga larga sigue activa).
const pausedFromUi = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll(".row__actions button")];
  const target = buttons.find((b) => b.getAttribute("aria-label")?.startsWith("Pausar"));
  target?.click();
  return target?.getAttribute("aria-label") ?? null;
});
await sleep(1000);
const afterPause = await api("/api/downloads");
const pausedTask = afterPause.tasks.find((t) => t.id === big.id);
report.functional.pause = {
  clicked: pausedFromUi,
  serverStatus: pausedTask?.status ?? null,
  received: pausedTask?.received ?? 0,
  ok: pausedTask?.status === "paused" && pausedTask.received > 0,
};

// Panel de detalle.
await page.click(".row__main");
await sleep(400);
report.screens.detail = {
  name: await page.evaluate(() => document.querySelector(".detail__name")?.textContent ?? null),
  rect: await rect(".detail"),
};
await page.screenshot({ path: path.join(OUT, "02-detalle.png") });

// Diálogo.
await page.click(".topbar .btn--primary");
await sleep(350);
report.screens.dialog = {
  rect: await rect(".dialog"),
  focused: await page.evaluate(() => document.activeElement?.id ?? document.activeElement?.tagName),
  torrentDisabled: await page.evaluate(
    () => document.querySelector('[role="tab"][aria-disabled="true"]')?.textContent ?? null,
  ),
};
await page.screenshot({ path: path.join(OUT, "03-dialogo.png") });
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector(".dialog"), { timeout: 5000 });
await sleep(250);

// Ajustes.
await page.$eval('.topbar__actions .icon-btn[aria-label="Abrir ajustes"]', (el) => el.click());
await page.waitForSelector(".sheet", { timeout: 5000 });
await sleep(300);
report.screens.sheet = { rect: await rect(".sheet") };
await page.screenshot({ path: path.join(OUT, "04-ajustes.png") });
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector(".sheet"), { timeout: 5000 });
await sleep(250);

// Modo turbo.
const turboOn = await page.evaluate(
  () => document.querySelector(".chip--turbo")?.getAttribute("aria-pressed") ?? null,
);
await page.$eval(".chip--turbo", (el) => el.click());
await sleep(300);
const turboOff = await page.evaluate(
  () => document.querySelector(".chip--turbo")?.getAttribute("aria-pressed") ?? null,
);
await page.$eval(".chip--turbo", (el) => el.click());
await sleep(300);
report.functional.turbo = { on: turboOn, off: turboOff, ok: turboOn === "true" && turboOff === "false" };

// Persistencia: recargar y comprobar que la tarea sigue ahí y en pausa.
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".statsbar", { timeout: 15000 });
await sleep(1200);
await page.addScriptTag({ path: AXE });
const afterReload = await page.evaluate(() => ({
  rows: document.querySelectorAll(".row").length,
  paused: [...document.querySelectorAll(".row--paused .row__name")].map((el) => el.textContent),
}));
report.functional.persistence = {
  afterReload,
  ok: afterReload.rows >= 1 && afterReload.paused.length >= 1,
};
await page.screenshot({ path: path.join(OUT, "06-sin-detalle.png") });

// Alta desde el diálogo con un archivo pequeño y aviso de finalización.
await page.click(".topbar .btn--primary");
await sleep(300);
await page.type("#dl-url", `${BASE}/api/fixture/2`);
await page.click('.dialog__foot button[type="submit"]');
await sleep(600);
const added = await page.evaluate(() => ({
  dialogClosed: !document.querySelector(".dialog"),
  rows: document.querySelectorAll(".row").length,
  names: [...document.querySelectorAll(".row__name")].map((el) => el.textContent),
}));
const toastTitle = await page
  .waitForFunction(
    () => {
      const titles = [...document.querySelectorAll(".toast__title")].map((el) => el.textContent);
      return titles.includes("Descarga completada") ? titles.join("|") : false;
    },
    { timeout: 20000 },
  )
  .then((handle) => handle.jsonValue())
  .catch(() => null);
report.functional.add = { ...added, completedToast: toastTitle };

const listAfter = await api("/api/downloads");
const recent = listAfter.tasks.filter((t) => !created.includes(t.id));
for (const t of recent) created.push(t.id);

// Atajo Espacio sobre un botón enfocado.
await page.focus('.topbar__actions .icon-btn[aria-label="Abrir ajustes"]');
await page.keyboard.press(" ");
await sleep(400);
const sheetOpen = await page.evaluate(() => Boolean(document.querySelector(".sheet")));
await page.keyboard.press("Escape");
await page.waitForFunction(() => !document.querySelector(".sheet"), { timeout: 5000 });
await sleep(250);
report.functional.spaceGuard = { sheetOpen, ok: sheetOpen };

// Tema claro.
await page.$eval('.topbar__actions .icon-btn[aria-label="Cambiar a tema claro"]', (el) => el.click());
await sleep(400);
report.axe["1512-light"] = await runAxe();
await page.screenshot({ path: path.join(OUT, "05-claro.png") });
await page.$eval('.topbar__actions .icon-btn[aria-label="Cambiar a tema oscuro"]', (el) => el.click());
await sleep(300);

// Tablet y móvil.
await page.setViewport({ width: 1024, height: 800, deviceScaleFactor: 1 });
await sleep(500);
report.axe["1024"] = await runAxe();
report.screens.tablet = { overflow: await overflow() };
await page.screenshot({ path: path.join(OUT, "07-tablet.png") });

await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
await sleep(500);
report.axe["390"] = await runAxe();
report.screens.mobile = { overflow: await overflow() };
await page.screenshot({ path: path.join(OUT, "08-movil.png") });

await page.$eval(".topbar__search-toggle", (el) => el.click());
await sleep(350);
report.functional.mobileSearch = await page.evaluate(() => ({
  display: getComputedStyle(document.querySelector(".topbar__search")).display,
  focused: document.activeElement?.getAttribute("type") ?? null,
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
}));
await page.keyboard.press("Escape");
await sleep(200);
await page.screenshot({ path: path.join(OUT, "09-movil-lista.png") });

// 200 % de zoom.
await page.setViewport({ width: 756, height: 475, deviceScaleFactor: 1 });
await sleep(500);
report.axe["756-zoom200"] = await runAxe();
report.screens.zoom200 = { overflow: await overflow() };
await page.screenshot({ path: path.join(OUT, "10-zoom200.png") });

// Limpieza de las descargas de prueba.
for (const id of created) {
  await fetch(`${BASE}/api/downloads/${id}?file=1`, { method: "DELETE" }).catch(() => {});
}

fs.writeFileSync(path.resolve(".thinkrail/audit.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

await browser.close();
