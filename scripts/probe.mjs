import puppeteer from "puppeteer-core";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args:["--no-sandbox","--disable-gpu"], defaultViewport:{width:390,height:844}});
const page = await browser.newPage();
await page.goto("http://127.0.0.1:5180/", { waitUntil:"networkidle0" });
await new Promise(r=>setTimeout(r,800));
const wide = await page.evaluate(() => {
  const out = [];
  document.querySelectorAll("*").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.right > innerWidth + 1) {
      out.push({ tag: el.tagName, cls: el.className?.toString().slice(0,60), right: Math.round(r.right), w: Math.round(r.width) });
    }
  });
  return out.slice(0, 15);
});
console.log("MOBILE WIDE:", JSON.stringify(wide, null, 1));
// light theme contrast samples
await page.setViewport({width:1512,height:950});
await page.evaluate(()=>document.querySelector('.topbar__actions .icon-btn[aria-label="Cambiar a tema claro"]')?.click());
await new Promise(r=>setTimeout(r,500));
await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
const bad = await page.evaluate(async () => {
  const res = await window.axe.run(document, { runOnly: { type: "rule", values: ["color-contrast"] } });
  return res.violations[0]?.nodes.slice(0, 8).map(n => ({
    target: n.target.join(" "),
    html: n.html.slice(0, 120),
    data: n.any[0]?.data,
  })) ?? [];
});
console.log("LIGHT CONTRAST:", JSON.stringify(bad, null, 1));
await browser.close();
