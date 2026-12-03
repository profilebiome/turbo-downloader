import puppeteer from "puppeteer-core";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args:["--no-sandbox","--disable-gpu"], defaultViewport:{width:1512,height:950}});
const page = await browser.newPage();
await page.goto("http://127.0.0.1:5180/", { waitUntil:"networkidle0" });
await new Promise(r=>setTimeout(r,600));
await page.click(".row__main");
await new Promise(r=>setTimeout(r,300));
await page.click(".topbar .btn--primary");
await new Promise(r=>setTimeout(r,300));
await page.screenshot({ path: ".thinkrail/shots/dbg-dialog.png" });
await page.keyboard.press("Escape");
await new Promise(r=>setTimeout(r,300));
const info = await page.evaluate(() => {
  const btn = document.querySelector('.topbar__actions .icon-btn[aria-label="Abrir ajustes"]');
  const r = btn.getBoundingClientRect();
  const el = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2);
  return {
    rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width) },
    at: el ? `${el.tagName}.${String(el.className).slice(0,40)}` : null,
    dialog: Boolean(document.querySelector(".dialog")),
    overlay: Boolean(document.querySelector(".overlay")),
    toasts: document.querySelectorAll(".toast").length,
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
