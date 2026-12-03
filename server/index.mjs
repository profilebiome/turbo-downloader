import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const PORT = Number(process.env.PORT ?? 5180);
const ROOT = path.resolve("dist");
const DL_DIR = path.resolve(process.env.DOWNLOADS_DIR ?? "downloads");
const STATE_FILE = path.join(DL_DIR, ".state.json");
const STATE_VERSION = 1;

const MB = 1024 * 1024;
const settings = { speedLimit: 0 };

/** @type {Map<string, Task>} */
const tasks = new Map();

function now() {
  return Date.now();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function filenameFrom(url, disposition) {
  if (disposition) {
    const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
    if (star) {
      try {
        return decodeURIComponent(star[1]);
      } catch {
        /* ignora */
      }
    }
    const plain = /filename="?([^";]+)"?/i.exec(disposition);
    if (plain) return plain[1];
  }
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    if (last) return decodeURIComponent(last);
    return parsed.hostname;
  } catch {
    return `descarga-${Date.now()}`;
  }
}

function categoryOf(name) {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  if (["mp4", "mkv", "avi", "mov", "webm", "ts", "m4v"].includes(ext)) return "video";
  if (["mp3", "flac", "wav", "m4a", "ogg", "opus"].includes(ext)) return "audio";
  if (["pdf", "epub", "docx", "doc", "txt", "xlsx", "pptx", "zip", "7z"].includes(ext))
    return "documents";
  if (["exe", "msi", "iso", "appimage", "deb", "rpm", "dmg", "tar", "gz"].includes(ext))
    return "software";
  return "other";
}

function sanitizeName(name) {
  return name.replace(/[\\/:*?"<>|]/g, "_").slice(0, 180) || `descarga-${Date.now()}`;
}

function uniquePath(dir, name) {
  const parsed = path.parse(name);
  let candidate = path.join(dir, name);
  let i = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${parsed.name} (${i})${parsed.ext}`);
    i += 1;
  }
  return candidate;
}

/* ---------------------------------------------------------------------------
   Limitador global de ancho de banda (token bucket simple)
   ------------------------------------------------------------------------- */

let budget = 0;
let budgetStamp = Date.now();

async function takeBandwidth(bytes) {
  const limit = settings.speedLimit;
  if (!limit || limit <= 0) return;
  for (;;) {
    const t = now();
    budget = Math.min(limit, budget + ((t - budgetStamp) / 1000) * limit);
    budgetStamp = t;
    if (budget >= bytes) {
      budget -= bytes;
      return;
    }
    const wait = Math.max(10, Math.min(120, ((bytes - budget) / limit) * 1000));
    await sleep(wait);
  }
}

/* ---------------------------------------------------------------------------
   Tareas de descarga reales
   ------------------------------------------------------------------------- */

function makeSegments(size, count) {
  if (!size || size <= 0) return [{ start: 0, end: null, received: 0 }];
  const total = Math.max(1, Math.min(count, 16));
  const chunk = Math.floor(size / total);
  return Array.from({ length: total }, (_, i) => ({
    start: i * chunk,
    end: i === total - 1 ? size - 1 : (i + 1) * chunk - 1,
    received: 0,
  }));
}

function publicTask(task) {
  const { controller, handle, ...rest } = task;
  void controller;
  void handle;
  return rest;
}

function serialize() {
  return {
    version: STATE_VERSION,
    settings,
    tasks: [...tasks.values()].map((t) => ({
      ...publicTask(t),
      status: t.status === "downloading" ? "paused" : t.status,
      speed: 0,
    })),
  };
}

let saveTimer = null;
function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    fsp
      .mkdir(DL_DIR, { recursive: true })
      .then(() => fsp.writeFile(STATE_FILE, JSON.stringify(serialize(), null, 2)))
      .catch(() => {});
  }, 800);
}

async function loadState() {
  try {
    const raw = await fsp.readFile(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.tasks)) return;
    if (parsed.settings && typeof parsed.settings.speedLimit === "number") {
      settings.speedLimit = parsed.settings.speedLimit;
    }
    for (const t of parsed.tasks) {
      tasks.set(t.id, {
        ...t,
        status: t.status === "downloading" ? "paused" : t.status,
        speed: 0,
        peakSpeed: t.peakSpeed ?? 0,
        history: [],
        controller: null,
        handle: null,
      });
    }
  } catch {
    /* sin estado previo */
  }
}

function broadcast() {
  const payload = JSON.stringify({
    tasks: [...tasks.values()].map(publicTask),
    settings,
  });
  for (const res of sseClients) {
    res.write(`data: ${payload}\n\n`);
  }
}

const sseClients = new Set();
setInterval(() => {
  let changed = false;
  for (const task of tasks.values()) {
    if (task.status !== "downloading") {
      if (task.speed !== 0) {
        task.speed = 0;
        changed = true;
      }
      continue;
    }
    const dt = (now() - task.sampleAt) / 1000;
    if (dt > 0) {
      const speed = Math.max(0, (task.received - task.sampleBytes) / dt);
      task.sampleAt = now();
      task.sampleBytes = task.received;
      task.speed = speed;
      task.peakSpeed = Math.max(task.peakSpeed ?? 0, speed);
      changed = true;
    }
  }
  if (changed) broadcast();
}, 500);

async function probe(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    let res = await fetch(url, { method: "HEAD", signal: controller.signal, redirect: "follow" });
    if (!res.ok || !res.headers.get("content-length")) {
      res = await fetch(url, {
        method: "GET",
        headers: { Range: "bytes=0-0" },
        signal: controller.signal,
        redirect: "follow",
      });
    }
    const lengthHeader = res.headers.get("content-range");
    const size = lengthHeader
      ? Number(/\/(\d+)$/.exec(lengthHeader)?.[1] ?? 0)
      : Number(res.headers.get("content-length") ?? 0);
    const ranges = (res.headers.get("accept-ranges") ?? "").toLowerCase().includes("bytes");
    const name = filenameFrom(url, res.headers.get("content-disposition"));
    if (res.body) {
      try {
        await res.body.cancel();
      } catch {
        /* ignora */
      }
    }
    return { size, ranges, name };
  } finally {
    clearTimeout(timer);
  }
}

async function runSegment(task, segment) {
  const received = segment.received ?? 0;
  const headers = {};
  if (segment.end !== null) {
    headers.Range = `bytes=${segment.start + received}-${segment.end}`;
  }
  const res = await fetch(task.url, {
    headers,
    signal: task.controller.signal,
    redirect: "follow",
  });
  if (!res.ok && res.status !== 206) {
    throw new Error(`El servidor respondió ${res.status}`);
  }
  if (!res.body) throw new Error("El servidor no devolvió contenido");

  let position = segment.start + received;
  const reader = res.body.getReader();
  for (;;) {
    if (task.status === "paused" || task.status === "deleted") {
      await reader.cancel().catch(() => {});
      return;
    }
    const { done, value } = await reader.read();
    if (done) break;
    if (!value || value.length === 0) continue;
    await takeBandwidth(value.length);
    await task.handle.write(value, 0, value.length, position);
    position += value.length;
    segment.received = (segment.received ?? 0) + value.length;
    task.received += value.length;
  }
}

async function startTask(task) {
  if (task.status === "downloading") return;
  task.status = "downloading";
  task.error = null;
  task.sampleAt = now();
  task.sampleBytes = task.received;
  task.controller = new AbortController();
  broadcast();
  scheduleSave();

  let file = null;
  try {
    file = await fsp.open(task.filePath, fs.existsSync(task.filePath) ? "r+" : "w+");
    task.handle = file;
    const results = await Promise.allSettled(
      task.segments.map((segment) => runSegment(task, segment)),
    );
    if (task.status !== "downloading") return;
    const failed = results.find((result) => result.status === "rejected");
    if (failed && failed.status === "rejected") throw failed.reason;

    task.received = task.segments.reduce((sum, segment) => sum + (segment.received ?? 0), 0);
    if (task.size <= 0) task.size = task.received;
    task.status = "completed";
    task.completedAt = now();
    task.speed = 0;
    task.segments = task.segments.map((segment) => ({
      ...segment,
      received: (segment.end ?? task.size - 1) - segment.start + 1,
    }));
    broadcast();
    scheduleSave();
  } catch (error) {
    if (task.status !== "downloading") return;
    task.status = "error";
    task.error = error instanceof Error ? error.message : String(error);
    task.speed = 0;
    broadcast();
    scheduleSave();
  } finally {
    // Cerrar siempre el descriptor: Node 26 aborta el proceso si lo recoge el GC abierto.
    task.handle = null;
    if (file) await file.close().catch(() => {});
  }
}

function pauseTask(task) {
  if (task.status !== "downloading") return;
  task.status = "paused";
  task.speed = 0;
  task.controller?.abort();
  task.controller = null;
  broadcast();
  scheduleSave();
}

function retryTask(task) {
  task.status = "paused";
  task.error = null;
  task.received = 0;
  for (const segment of task.segments) segment.received = 0;
  task.controller?.abort();
  task.controller = null;
  startTask(task);
}

/* ---------------------------------------------------------------------------
   HTTP: API + estáticos
   ------------------------------------------------------------------------- */

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json; charset=utf-8",
  ".zip": "application/zip",
  ".gz": "application/gzip",
  ".tar": "application/x-tar",
  ".txt": "text/plain; charset=utf-8",
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return {};
  }
}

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

async function serveStatic(res, pathname) {
  const safe = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
  let file = path.join(ROOT, safe);
  if (pathname.endsWith("/")) file = path.join(file, "index.html");
  if (!file.startsWith(ROOT)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const stat = await fsp.stat(file);
    if (stat.isDirectory()) file = path.join(file, "index.html");
    const data = await fsp.readFile(file);
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      "content-type": MIME[ext] ?? "application/octet-stream",
      "content-length": data.length,
      "cache-control": ext === ".html" ? "no-store" : "public, max-age=60",
    });
    res.end(data);
  } catch {
    try {
      const data = await fsp.readFile(path.join(ROOT, "index.html"));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(data);
    } catch {
      res.writeHead(404).end("No encontrado");
    }
  }
}

process.on("unhandledRejection", (error) => {
  console.error("unhandledRejection:", error);
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  const { pathname } = url;

  // La app Android (WebView) llama a este motor desde otro origen.
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }

  try {
    if (pathname === "/api/health") {
      sendJson(res, 200, { ok: true, version: STATE_VERSION, downloads: tasks.size });
      return;
    }

    // Archivo de prueba local (ceros) con soporte de rangos: banco de pruebas y auditoría.
    const fixture = /^\/api\/fixture\/(\d{1,3})$/.exec(pathname);
    if (fixture) {
      const size = Math.min(Number(fixture[1]), 200) * MB;
      const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
      const start = range ? Number(range[1]) : 0;
      const end = range && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
      const length = Math.max(0, end - start + 1);
      res.writeHead(range ? 206 : 200, {
        "content-type": "application/octet-stream",
        "content-length": length,
        "accept-ranges": "bytes",
        "content-disposition": `attachment; filename="prueba-${size / MB}mb.bin"`,
        ...(range ? { "content-range": `bytes ${start}-${end}/${size}` } : {}),
      });
      const chunk = Buffer.alloc(256 * 1024);
      let sent = 0;
      const push = () => {
        while (sent < length) {
          const piece = Math.min(chunk.length, length - sent);
          sent += piece;
          if (!res.write(piece === chunk.length ? chunk : chunk.subarray(0, piece))) {
            res.once("drain", push);
            return;
          }
        }
        res.end();
      };
      push();
      return;
    }

    if (pathname === "/api/events") {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-store",
        connection: "keep-alive",
      });
      res.write("retry: 2000\n\n");
      res.write(
        `data: ${JSON.stringify({ tasks: [...tasks.values()].map(publicTask), settings })}\n\n`,
      );
      sseClients.add(res);
      req.on("close", () => sseClients.delete(res));
      return;
    }

    if (pathname === "/api/downloads" && req.method === "GET") {
      sendJson(res, 200, { tasks: [...tasks.values()].map(publicTask), settings });
      return;
    }

    if (pathname === "/api/downloads" && req.method === "POST") {
      const body = await readBody(req);
      const target = typeof body.url === "string" ? body.url.trim() : "";
      if (!/^https?:\/\//i.test(target)) {
        sendJson(res, 400, { error: "URL no válida" });
        return;
      }
      const info = await probe(target);
      const name = sanitizeName(body.name?.trim() || info.name);
      await fsp.mkdir(DL_DIR, { recursive: true });
      const filePath = uniquePath(DL_DIR, name);
      const connections = Math.max(1, Math.min(Number(body.connections) || 8, 16));
      const task = {
        id: `dl-${crypto.randomUUID().slice(0, 8)}`,
        name,
        kind: "http",
        category: categoryOf(name),
        url: target,
        destination: DL_DIR,
        filePath,
        size: info.size,
        received: 0,
        status: "queued",
        priority: body.priority ?? "normal",
        connections: info.ranges ? connections : 1,
        speed: 0,
        uploadSpeed: 0,
        peakSpeed: 0,
        uploaded: 0,
        peers: 0,
        seeds: 0,
        addedAt: now(),
        completedAt: null,
        error: null,
        segments: makeSegments(info.size, info.ranges ? connections : 1),
        files: [],
        history: [],
        sampleAt: now(),
        sampleBytes: 0,
        controller: null,
        handle: null,
      };
      tasks.set(task.id, task);
      sendJson(res, 201, publicTask(task));
      startTask(task);
      return;
    }

    const actionMatch = /^\/api\/downloads\/([\w-]+)\/(pause|resume|retry)$/.exec(pathname);
    if (actionMatch && req.method === "POST") {
      const task = tasks.get(actionMatch[1]);
      if (!task) {
        sendJson(res, 404, { error: "No existe" });
        return;
      }
      const action = actionMatch[2];
      if (action === "pause") pauseTask(task);
      if (action === "resume") startTask(task);
      if (action === "retry") retryTask(task);
      sendJson(res, 200, publicTask(task));
      return;
    }

    const deleteMatch = /^\/api\/downloads\/([\w-]+)$/.exec(pathname);
    if (deleteMatch && req.method === "DELETE") {
      const task = tasks.get(deleteMatch[1]);
      if (task) {
        task.status = "deleted";
        task.controller?.abort();
        tasks.delete(task.id);
        if (url.searchParams.get("file") === "1" && task.filePath) {
          await fsp.rm(task.filePath, { force: true }).catch(() => {});
        }
        broadcast();
        scheduleSave();
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === "/api/settings" && req.method === "POST") {
      const body = await readBody(req);
      if (typeof body.speedLimit === "number" && body.speedLimit >= 0) {
        settings.speedLimit = body.speedLimit;
      }
      broadcast();
      scheduleSave();
      sendJson(res, 200, settings);
      return;
    }

    // Los paquetes descargables también se sirven desde el motor.
    if (pathname.startsWith("/downloads/")) {
      const file = path.join(path.resolve("artifacts"), path.normalize(pathname.slice("/downloads/".length)));
      if (file.startsWith(path.resolve("artifacts")) && (await sendFile(res, file, true))) return;
    }

    if (pathname.startsWith("/api/")) {
      sendJson(res, 404, { error: "Ruta no encontrada" });
      return;
    }

    await serveStatic(res, pathname);
  } catch (error) {
    sendJson(res, 500, { error: error instanceof Error ? error.message : "Error interno" });
  }
});

await loadState();
await fsp.mkdir(DL_DIR, { recursive: true });
server.listen(PORT, "127.0.0.1", () => {
  console.log(`Turbo Downloader en http://127.0.0.1:${PORT}/`);
  console.log(`Descargas reales en ${DL_DIR}`);
});
