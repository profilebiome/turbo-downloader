import puppeteer from "puppeteer-core";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args:["--no-sandbox","--disable-gpu"], defaultViewport:{width:1024,height:800}});
const page = await browser.newPage();
await page.goto("http://127.0.0.1:5180/", { waitUntil:"networkidle0" });
await new Promise(r=>setTimeout(r,700));
const info = await page.evaluate(() => {
  const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), w: Math.round(b.width), display: getComputedStyle(el).display }; };
  return {
    appClass: document.querySelector(".app").className,
    workspaceCols: getComputedStyle(document.querySelector(".workspace")).gridTemplateColumns,
    main: r(".main"), sidebar: r(".sidebar"), detail: r(".detail"), toolbar: r(".toolbar"),
    row: r(".row"), rowMain: r(".row__main"),
    rowColumns: getComputedStyle(document.querySelector(".row__main")).gridTemplateColumns,
    headColumns: getComputedStyle(document.querySelector(".list-head")).gridTemplateColumns,
    toolbarTitle: r(".toolbar__title"), toolbarActions: r(".toolbar__actions"),
    colSpeedDisplay: getComputedStyle(document.querySelector(".col-speed")).display,
    colName: getComputedStyle(document.documentElement).getPropertyValue("--col-name"),
  };
});
console.log(JSON.stringify(info, null, 1));
await page.screenshot({ path: ".thinkrail/shots/probe-1024.png" });
await browser.close();
