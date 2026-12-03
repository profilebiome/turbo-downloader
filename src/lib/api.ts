export interface ServerSegment {
  start: number;
  end: number | null;
  received: number;
}

export interface ServerTask {
  id: string;
  name: string;
  kind: "http" | "torrent";
  category: string;
  url: string;
  destination: string;
  filePath?: string;
  size: number;
  received: number;
  status: string;
  priority: string;
  connections: number;
  speed: number;
  uploadSpeed: number;
  peakSpeed: number;
  uploaded: number;
  peers: number;
  seeds: number;
  addedAt: number;
  completedAt: number | null;
  error: string | null;
  segments: ServerSegment[];
  files: { name: string; size: number; received: number }[];
}

export interface ServerSnapshot {
  tasks: ServerTask[];
  settings: { speedLimit: number };
}

const DEFAULT_BASE = "";

/** Base del motor. En escritorio es el mismo origen; en Android se apunta al PC. */
export function apiBase(): string {
  try {
    const saved = window.localStorage.getItem("turbo.api");
    if (saved) return saved.replace(/\/$/, "");
  } catch {
    /* sin almacenamiento */
  }
  return DEFAULT_BASE;
}

export function setApiBase(base: string): void {
  try {
    if (base.trim()) window.localStorage.setItem("turbo.api", base.trim().replace(/\/$/, ""));
    else window.localStorage.removeItem("turbo.api");
  } catch {
    /* ignora */
  }
}

async function json<T>(input: string, init?: RequestInit): Promise<T> {
  const res = await fetch(apiBase() + input, init);
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(detail.error ?? `Error ${res.status}`);
  }
  return (await res.json()) as T;
}

export async function probeBackend(): Promise<boolean> {
  // El archivo autónomo (file://) no tiene backend: modo demostración directo.
  if (typeof location !== "undefined" && location.protocol === "file:") return false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const res = await fetch(`${apiBase()}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

export function listTasks(): Promise<ServerSnapshot> {
  return json<ServerSnapshot>("/api/downloads");
}

export function createTask(input: {
  url: string;
  name?: string;
  connections: number;
  priority?: string;
}): Promise<ServerTask> {
  return json<ServerTask>("/api/downloads", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function taskAction(id: string, action: "pause" | "resume" | "retry"): Promise<ServerTask> {
  return json<ServerTask>(`/api/downloads/${id}/${action}`, { method: "POST" });
}

export async function deleteTask(id: string): Promise<void> {
  await fetch(`/api/downloads/${id}`, { method: "DELETE" });
}

export async function pushSettings(patch: { speedLimit?: number }): Promise<void> {
  await fetch("/api/settings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
}
