import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const PORT = Number(process.env.SITE_PORT ?? 5190);
const SITE = path.resolve("site");
const FILES = path.resolve("public/downloads");
const APP = path.resolve("dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".exe": "application/vnd.microsoft.portable-executable",
  ".zip": "application/zip",
  ".gz": "application/gzip",
  ".txt": "text/plain; charset=utf-8",
};

async function sendFile(res, file, download) {
  try {
    const data = await fsp.readFile(file);
    const headers = {
      "content-type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "content-length": data.length,
      "cache-control": "no-cache",
    };
    if (download) {
      headers["content-disposition"] = `attachment; filename="${path.basename(file)}"`;
    }
    res.writeHead(200, headers);
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

function safeJoin(root, relative) {
  const normalized = path.normalize(relative).replace(/^(\.\.[/\\])+/, "");
  const file = path.join(root, normalized);
  return file.startsWith(root) ? file : null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === "/health") {
    res.writeHead(200, { "content-type": "text/plain" }).end("ok");
    return;
  }

  if (pathname === "/" || pathname === "/index.html") {
    if (await sendFile(res, path.join(SITE, "index.html"))) return;
  }

  if (pathname.startsWith("/files/")) {
    const file = safeJoin(FILES, pathname.slice("/files/".length));
    if (file && (await sendFile(res, file, true))) return;
  }

  if (pathname.startsWith("/app/")) {
    const relative = pathname.slice("/app/".length) || "index.html";
    const file = safeJoin(APP, relative);
    if (file && (await sendFile(res, file))) return;
    if (await sendFile(res, path.join(APP, "index.html"))) return;
  }

  const asset = safeJoin(SITE, pathname.slice(1));
  if (asset && (await sendFile(res, asset))) return;

  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("No encontrado");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Página de descarga en http://127.0.0.1:${PORT}/`);
});
