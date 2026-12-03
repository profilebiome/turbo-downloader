import puppeteer from "puppeteer-core";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args:["--no-sandbox","--disable-gpu"], defaultViewport:{width:1400,height:900}});
let page = await browser.newPage();
await page.goto("http://127.0.0.1:5180/", { waitUntil:"networkidle0" });
await new Promise(r=>setTimeout(r,600));
const before = await page.evaluate(() => {
  const st = JSON.parse(localStorage.getItem("turbo.downloader.state.v1"));
  return st.downloads.map(d => ({n:d.name.slice(0,22), s:d.status, k:d.kind, r:Math.round(d.received), z:Math.round(d.size)}));
});
console.log("BEFORE", JSON.stringify(before));
const mod = await page.evaluate(() => {
  const key = "turbo.downloader.state.v1";
  const state = JSON.parse(localStorage.getItem(key));
  const t = state.downloads.find(i => i.status === "downloading" && i.kind === "http");
  if (!t) return "no target";
  const size = 4*1024*1024;
  t.size = size; t.received = size - 512*1024; t.capacity = 8*1024*1024;
  t.segments = [{size, received:t.received}];
  localStorage.setItem(key, JSON.stringify(state));
  return t.name;
});
console.log("TARGET", mod);
await page.close();
page = await browser.newPage();
await page.goto("http://127.0.0.1:5180/", { waitUntil:"networkidle0" });
await new Promise(r=>setTimeout(r,3500));
const after = await page.evaluate(() => {
  const st = JSON.parse(localStorage.getItem("turbo.downloader.state.v1"));
  return {
    rows: [...document.querySelectorAll(".row")].map(r => ({ name: r.querySelector(".row__name")?.textContent?.slice(0,20), cls: r.className })),
    toasts: [...document.querySelectorAll(".toast__title")].map(t=>t.textContent),
    stored: st.downloads.filter(d=>d.name.includes("dataset")).map(d=>({s:d.status,r:Math.round(d.received),z:Math.round(d.size)})),
  };
});
console.log("AFTER", JSON.stringify(after, null, 1));
await browser.close();
