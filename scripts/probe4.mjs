import puppeteer from "puppeteer-core";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await puppeteer.launch({ executablePath: EDGE, headless: true, args:["--no-sandbox","--disable-gpu"], defaultViewport:{width:1400,height:900}});
const page = await browser.newPage();
page.on("console", m => { if (m.type()==="error") console.log("ERR", m.text()); });
await page.goto("http://127.0.0.1:5180/", { waitUntil:"networkidle0" });
await new Promise(r=>setTimeout(r,500));
const prepared = await page.evaluate(() => {
  const st = JSON.parse(localStorage.getItem("turbo.downloader.state.v1"));
  console.log("notifications", st.settings.notifications);
  const t = st.downloads.find(i => i.status === "downloading" && i.kind === "http");
  const size = 4*1024*1024;
  t.size = size; t.received = size - 512*1024; t.capacity = 8*1024*1024;
  t.segments = [{size, received:t.received}];
  return JSON.stringify(st);
});
await page.evaluateOnNewDocument((json) => localStorage.setItem("turbo.downloader.state.v1", json), prepared);
await page.reload({ waitUntil:"networkidle0" });
for (let i=0;i<8;i++) {
  await new Promise(r=>setTimeout(r,500));
  const s = await page.evaluate(() => ({
    toasts: [...document.querySelectorAll(".toast")].map(t=>t.textContent?.slice(0,60)),
    completed: document.querySelectorAll(".row--completed").length,
  }));
  console.log(i*500+500, JSON.stringify(s));
}
await browser.close();
