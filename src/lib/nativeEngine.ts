import { useEffect, useMemo, useRef, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { CategoryId, Download, Priority } from "./types";

interface NativeItem {
  id: string;
  status: number;
  received: number;
  size: number;
  reason: number;
}

interface TurboDownloaderPlugin {
  enqueue(options: { url: string; name: string }): Promise<{ id: string }>;
  status(options: { ids: string[] }): Promise<{ items: NativeItem[] }>;
  action(options: { id: string; action: "pause" | "resume" | "remove" }): Promise<void>;
}

const plugin = registerPlugin<TurboDownloaderPlugin>("TurboDownloader");

// Códigos de android.app.DownloadManager
const PENDING = 1;
const RUNNING = 2;
const PAUSED = 4;
const SUCCESSFUL = 8;
const FAILED = 16;

const STORAGE_KEY = "turbo.native.tasks.v1";
const HISTORY_LIMIT = 48;

interface NativeTask {
  id: string;
  nativeId: string;
  name: string;
  url: string;
  size: number;
  received: number;
  status: Download["status"];
  addedAt: number;
  completedAt: number | null;
  error: string | null;
  speed: number;
  peakSpeed: number;
  history: number[];
  category: CategoryId;
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

function load(): NativeTask[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as NativeTask[];
    return Array.isArray(parsed)
      ? parsed.map((task) => ({
          ...task,
          status: task.status === "downloading" ? "paused" : task.status,
          speed: 0,
        }))
      : [];
  } catch {
    return [];
  }
}

function categoryOf(name: string): CategoryId {
  const ext = (name.split(".").pop() ?? "").toLowerCase();
  if (["mp4", "mkv", "avi", "mov", "webm"].includes(ext)) return "video";
  if (["mp3", "flac", "wav", "m4a", "ogg"].includes(ext)) return "audio";
  if (["pdf", "epub", "docx", "txt", "zip", "7z"].includes(ext)) return "documents";
  if (["apk", "exe", "iso", "msi", "appimage", "deb"].includes(ext)) return "software";
  return "other";
}

function nameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return decodeURIComponent(parsed.pathname.split("/").filter(Boolean).pop() ?? "descarga.bin");
  } catch {
    return `descarga-${Date.now()}.bin`;
  }
}

function toDownload(task: NativeTask): Download {
  return {
    id: task.id,
    name: task.name,
    kind: "http",
    category: task.category,
    url: task.url,
    destination: "Downloads/TURBO DOWNLOADER",
    size: task.size || task.received,
    received: task.received,
    status: task.status,
    priority: "normal" as Priority,
    capacity: task.peakSpeed,
    speed: task.speed,
    uploadSpeed: 0,
    peakSpeed: task.peakSpeed,
    uploaded: 0,
    peers: 0,
    seeds: 0,
    connections: 1,
    addedAt: task.addedAt,
    completedAt: task.completedAt,
    error: task.error,
    segments: [
      {
        size: task.size || task.received || 1,
        received: task.received,
      },
    ],
    files: [],
    history: task.history,
  };
}

export interface NativeEngine {
  downloads: Download[];
  add: (input: { url: string; name?: string }) => Promise<Download>;
  pause: (id: string) => void;
  resume: (id: string) => void;
  remove: (id: string) => void;
  retry: (id: string) => void;
  pauseAll: () => void;
  resumeAll: () => void;
  clearCompleted: () => void;
}

/** Motor del móvil: descargas reales con el DownloadManager del sistema. */
export function useNativeEngine(enabled: boolean): NativeEngine {
  const [tasks, setTasks] = useState<NativeTask[]>(enabled ? load : []);
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;
  const previous = useRef<Map<string, { received: number; at: number }>>(new Map());

  useEffect(() => {
    if (!enabled) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasksRef.current));
  }, [tasks, enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const poll = async () => {
      const current = tasksRef.current;
      if (current.length === 0) return;
      try {
        const { items } = await plugin.status({ ids: current.map((task) => task.nativeId) });
        if (cancelled) return;
        const byId = new Map(items.map((item) => [item.id, item]));
        const now = Date.now();
        setTasks((list) =>
          list.map((task) => {
            const item = byId.get(task.nativeId);
            if (!item) return task;
            const before = previous.current.get(task.nativeId) ?? {
              received: 0,
              at: now,
            };
            const dt = Math.max(0.2, (now - before.at) / 1000);
            const speed = Math.max(0, (item.received - before.received) / dt);
            previous.current.set(task.nativeId, { received: item.received, at: now });

            let status: Download["status"] = task.status;
            let error: string | null = null;
            if (item.status === RUNNING) status = "downloading";
            else if (item.status === PENDING) status = "queued";
            else if (item.status === PAUSED) status = "paused";
            else if (item.status === SUCCESSFUL) status = "completed";
            else if (item.status === FAILED) {
              status = "error";
              error = `El sistema detuvo la descarga (código ${item.reason}).`;
            }

            return {
              ...task,
              status,
              error,
              size: item.size > 0 ? item.size : task.size,
              received: item.received,
              speed: status === "downloading" ? speed : 0,
              peakSpeed: Math.max(task.peakSpeed, speed),
              completedAt: status === "completed" ? task.completedAt ?? now : task.completedAt,
              history: [...task.history.slice(-(HISTORY_LIMIT - 1)), status === "downloading" ? speed : 0],
            };
          }),
        );
      } catch {
        /* el sistema aún no responde: se reintenta en el siguiente ciclo */
      }
    };

    const timer = window.setInterval(poll, 700);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled]);

  const add = async (input: { url: string; name?: string }): Promise<Download> => {
    const name = input.name?.trim() || nameFromUrl(input.url);
    const { id: nativeId } = await plugin.enqueue({ url: input.url, name });
    const task: NativeTask = {
      id: `n-${nativeId}`,
      nativeId,
      name,
      url: input.url,
      size: 0,
      received: 0,
      status: "queued",
      addedAt: Date.now(),
      completedAt: null,
      error: null,
      speed: 0,
      peakSpeed: 0,
      history: [],
      category: categoryOf(name),
    };
    setTasks((list) => [task, ...list]);
    return toDownload(task);
  };

  const act = (id: string, action: "pause" | "resume" | "remove") => {
    const task = tasksRef.current.find((item) => item.id === id);
    if (!task) return;
    void plugin.action({ id: task.nativeId, action }).catch(() => {});
    if (action === "remove") {
      setTasks((list) => list.filter((item) => item.id !== id));
      return;
    }
    setTasks((list) =>
      list.map((item) =>
        item.id === id
          ? { ...item, status: action === "pause" ? "paused" : "queued", speed: 0 }
          : item,
      ),
    );
  };

  const downloads = useMemo(() => tasks.map(toDownload), [tasks]);

  return {
    downloads,
    add,
    pause: (id) => act(id, "pause"),
    resume: (id) => act(id, "resume"),
    retry: (id) => act(id, "resume"),
    remove: (id) => act(id, "remove"),
    pauseAll: () => tasksRef.current.forEach((task) => act(task.id, "pause")),
    resumeAll: () => tasksRef.current.forEach((task) => act(task.id, "resume")),
    clearCompleted: () =>
      setTasks((list) => list.filter((item) => item.status !== "completed")),
  };
}
