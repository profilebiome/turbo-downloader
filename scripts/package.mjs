import fs from "node:fs";
import path from "node:path";

const dist = path.resolve("dist");
const htmlPath = path.join(dist, "index.html");
let html = fs.readFileSync(htmlPath, "utf8");

const cssHref = html.match(/href="\/(assets\/[^"]+\.css)"/);
const jsSrc = html.match(/src="\/(assets\/[^"]+\.js)"/);

if (!cssHref || !jsSrc) {
  throw new Error("No se encontraron los assets del build para inline.");
}

const css = fs.readFileSync(path.join(dist, cssHref[1]), "utf8");
const js = fs.readFileSync(path.join(dist, jsSrc[1]), "utf8");

const styleTag = `<style>\n${css}\n</style>`;
const scriptTag = `<script type="module">\n${js.replace(/<\/script>/g, "<\\/script>")}\n</script>`;

// Reemplazo con función: evita que los `$` del bundle se interpreten como patrones.
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/g, () => styleTag);
html = html.replace(/<script[^>]*src="\/assets\/[^"]+\.js"[^>]*><\/script>/g, () => scriptTag);
html = html.replace(/\s*<link[^>]*rel="manifest"[^>]*>/g, "");
html = html.replace(/\s*<link[^>]*rel="apple-touch-icon"[^>]*>/g, "");

const out = path.join(dist, "TurboDownloader.html");
fs.writeFileSync(out, html);
const kb = Math.round(fs.statSync(out).size / 1024);
console.log(`TurboDownloader.html generado (${kb} kB)`);
