import puppeteer from "puppeteer-core";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args:["--no-sandbox","--disable-gpu"], defaultViewport:{width:1440,height:1000}});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type()==="error") errors.push(m.text()); });
await page.goto("https://profilebiome.github.io/turbo-downloader/?v=" + Date.now(), { waitUntil:"networkidle0", timeout: 30000 });
await new Promise(r=>setTimeout(r,500));
await page.screenshot({ path: ".thinkrail/shots/pages.png", fullPage: false });
const info = await page.evaluate(() => ({
  title: document.title,
  h1: document.querySelector("h1")?.textContent?.replace(/\s+/g," "),
  links: [...document.querySelectorAll("a[href*='releases/latest/download']")].map(a=>a.getAttribute("href")),
  apkCard: [...document.querySelectorAll(".dl-box h3")].map(h=>h.textContent.trim()),
  appLinks: [...document.querySelectorAll("a[href='#requisitos']")].length,
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
}));
console.log(JSON.stringify({ ...info, errors }, null, 1));
await browser.close();
