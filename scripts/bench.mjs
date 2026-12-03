import fs from "node:fs/promises";

const BASE = "http://127.0.0.1:5180";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, init) {
  const res = await fetch(`${BASE}${path}`, init);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function run({ label, url, connections, limit = 0 }) {
  await fetch(`${BASE}/api/settings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ speedLimit: limit }),
  });
  const task = await api("/api/downloads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, connections, name: `bench-${label}.bin` }),
  });
  const started = Date.now();
  let peak = 0;
  let done = false;
  for (let i = 0; i < 900; i += 1) {
    await sleep(120);
    const snap = await api("/api/downloads");
    const current = snap.tasks.find((t) => t.id === task.id);
    if (!current) break;
    peak = Math.max(peak, current.speed);
    if (current.status === "completed") {
      done = true;
      break;
    }
    if (current.status === "error") throw new Error(current.error ?? "error");
  }
  const seconds = (Date.now() - started) / 1000;
  const mb = task.size / (1024 * 1024);
  await fetch(`${BASE}/api/downloads/${task.id}?file=1`, { method: "DELETE" });
  await fetch(`${BASE}/api/settings`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ speedLimit: 0 }),
  });
  return {
    label,
    connections,
    limitMb: limit / (1024 * 1024),
    mb: Math.round(mb),
    seconds: Number(seconds.toFixed(2)),
    averageMbps: Number((mb / seconds).toFixed(1)),
    peakMbps: Number((peak / (1024 * 1024)).toFixed(1)),
    done,
  };
}

const results = [];
for (const connections of [1, 4, 8, 16]) {
  results.push(
    await run({
      label: `local-${connections}c`,
      url: `${BASE}/api/fixture/128`,
      connections,
    }),
  );
}

results.push(
  await run({
    label: "local-16c-limit20",
    url: `${BASE}/api/fixture/128`,
    connections: 16,
    limit: 20 * 1024 * 1024,
  }),
);

results.push(
  await run({
    label: "remoto-node",
    url: "https://nodejs.org/dist/v22.11.0/node-v22.11.0-win-x64.zip",
    connections: 16,
  }),
);

console.log(JSON.stringify(results, null, 1));
await fs.writeFile(".thinkrail/bench.json", JSON.stringify(results, null, 2));
