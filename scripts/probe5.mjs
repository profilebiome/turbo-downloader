import puppeteer from "puppeteer-core";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args:["--no-sandbox","--disable-gpu"], defaultViewport:{width:1024,height:800}});
const page = await browser.newPage();
await page.goto("http://127.0.0.1:5180/", { waitUntil:"networkidle0" });
await new Promise(r=>setTimeout(r,800));
const info = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll("*").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.right > innerWidth + 1 && r.width > 0) out.push({ tag: el.tagName, cls: (el.className?.toString()||"").slice(0,44), right: Math.round(r.right), w: Math.round(r.width) });
  });
  const tb = document.querySelector(".topbar");
  return {
    doc: document.documentElement.scrollWidth,
    topbarW: tb.getBoundingClientRect().width,
    topbarKids: [...tb.children].map(c => ({ cls: c.className, w: Math.round(c.getBoundingClientRect().width), right: Math.round(c.getBoundingClientRect().right), display: getComputedStyle(c).display })),
    wide: out.slice(0, 12),
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
