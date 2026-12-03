import puppeteer from "puppeteer-core";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args:["--no-sandbox","--disable-gpu"], defaultViewport:{width:1440,height:1000}});
const page = await browser.newPage();
const errors = [];
page.on("pageerror", e => errors.push(e.message));
page.on("console", m => { if (m.type()==="error") errors.push(m.text()); });
await page.goto("http://127.0.0.1:5190/", { waitUntil:"networkidle0" });
await new Promise(r=>setTimeout(r,600));
await page.screenshot({ path: ".thinkrail/shots/landing.png", fullPage: true });
const info = await page.evaluate(() => ({
  title: document.title,
  h1: document.querySelector("h1")?.textContent?.replace(/\s+/g," "),
  buttons: [...document.querySelectorAll("a.btn")].map(a => a.textContent.trim()),
  links: [...document.querySelectorAll("a[href^='/files/']")].map(a => a.getAttribute("href")),
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
  height: document.documentElement.scrollHeight,
}));
console.log(JSON.stringify({ ...info, errors }, null, 1));
await browser.close();
