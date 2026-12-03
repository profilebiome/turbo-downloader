import puppeteer from "puppeteer-core";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args:["--no-sandbox","--disable-gpu"], defaultViewport:{width:390,height:844}});
const page = await browser.newPage();
await page.goto("http://127.0.0.1:5180/", { waitUntil:"networkidle0" });
await new Promise(r=>setTimeout(r,800));
const info = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll("*").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > innerWidth + 1) {
      out.push({ tag: el.tagName, cls: (el.className?.toString()||"").slice(0,50), w: Math.round(r.width), sw: el.scrollWidth });
    }
  });
  const tb = document.querySelector(".topbar");
  return {
    app: document.querySelector(".app").getBoundingClientRect().width,
    topbar: tb.getBoundingClientRect().width,
    topbarChildren: [...tb.children].map(c => ({ cls: c.className, w: Math.round(c.getBoundingClientRect().width), display: getComputedStyle(c).display })),
    wide: out.slice(0, 20),
  };
});
console.log(JSON.stringify(info, null, 1));
await browser.close();
