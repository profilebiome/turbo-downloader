import { useCallback, useEffect, useRef, useState } from "react";
import { isNativeAndroid, useNativeEngine } from "./nativeEngine";
import {
  createTask,
  deleteTask,
  listTasks,
  probeBackend,
  pushSettings,
  taskAction,
  type ServerTask,
} from "./api";
import { clamp } from "./format";
import { createSeedDownloads, DEFAULT_DESTINATION } from "./seed";
import {
  CATEGORY_LABEL,
  type CategoryId,
  type Download,
  type DownloadKind,
  type EngineSettings,
  type EngineState,
  type Priority,
  type Segment,
  type TorrentFile,
} from "./types";

const STORAGE_KEY = "turbo.downloader.state.v3";
const TICK_MS = 500;
const HISTORY_LIMIT = 48;
const PERSIST_DELAY_MS = 1500;
const PERSISTED_HISTORY = 8;
const MB = 1024 * 1024;

export const DEFAULT_SETTINGS: EngineSettings = {
  speedLimit: 0,
  uploadLimit: 0,
  seedRatio: 1,
  notifications: true,
  theme: "dark",
  turbo: true,
};

const PRIORITY_RANK: Record<Priority, number> = { alta: 0, normal: 1, baja: 2 };
const STATUSES = new Set([
  "queued",
  "downloading",
  "paused",
  "seeding",
  "completed",
  "error",
]);
const CATEGORY_IDS = new Set(Object.keys(CATEGORY_LABEL));

export interface NewDownloadInput {
  url: string;
  kind: DownloadKind;
  name?: string;
  category?: CategoryId;
  size?: number;
  destination?: string;
  priority?: Priority;
}

function detectCategory(name: string): CategoryId {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["mp4", "mkv", "avi", "mov", "webm", "ts", "m4v"].includes(ext)) return "video";
  if (["mp3", "flac", "wav", "m4a", "ogg", "opus"].includes(ext)) return "audio";
  if (["pdf", "epub", "docx", "doc", "txt", "xlsx", "pptx", "cbz"].includes(ext)) {
    return "documents";
  }
  if (["exe", "msi", "iso", "zip", "7z", "rar", "dmg", "appx"].includes(ext)) return "software";
  return "other";
}

function nameFromUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith("magnet:")) {
    const match = /[?&]dn=([^&]+)/.exec(trimmed);
    if (match?.[1]) return decodeURIComponent(match[1].replace(/\+/g, " "));
    return "Torrent sin título";
  }
  try {
    const parsed = new URL(trimmed);
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    return last ? decodeURIComponent(last) : parsed.hostname;
  } catch {
    return "Descarga sin título";
  }
}

function emptySegments(size: number, count: number): Segment[] {
  const base = Math.floor(size / count);
  return Array.from({ length: count }, (_, i) => ({
    size: i === count - 1 ? size - base * (count - 1) : base,
    received: 0,
  }));
}

function fillSegments(segments: Segment[], delta: number): Segment[] {
  const remaining = segments.reduce((acc, s) => acc + (s.size - s.received), 0);
  if (remaining <= 0) return segments;
  return segments.map((s) => {
    const open = s.size - s.received;
    if (open <= 0) return s;
    return { ...s, received: Math.min(s.size, s.received + (open / remaining) * delta) };
  });
}

function completeSegments(segments: Segment[]): Segment[] {
  return segments.map((s) => ({ ...s, received: s.size }));
}

function updateFiles(files: TorrentFile[], received: number): TorrentFile[] {
  let offset = 0;
  return files.map((file) => {
    const start = offset;
    offset += file.size;
    return { ...file, received: Math.min(file.size, Math.max(0, received - start)) };
  });
}

function finish(download: Download, now: number): Download {
  const torrent = download.kind === "torrent";
  return {
    ...download,
    received: download.size,
    status: torrent ? "seeding" : "completed",
    speed: 0,
    uploadSpeed: 0,
    segments: completeSegments(download.segments),
    files: download.files.map((f) => ({ ...f, received: f.size })),
    completedAt: now,
    history: [...download.history.slice(-(HISTORY_LIMIT - 1)), 0],
  };
}

function step(state: EngineState, now: number, dt: number): EngineState {
  const { downloads, settings } = state;
  let changed = false;

  // 1. Velocidad objetivo de cada descarga activa.
  const speeds = new Map<string, number>();
  const uploadSpeeds = new Map<string, number>();
  for (const d of downloads) {
    if (d.status === "downloading") {
      const remaining = d.size - d.received;
      if (remaining > 0) {
        const jitter = 0.84 + Math.random() * 0.28;
        const boost = settings.turbo ? 1.45 : 1;
        speeds.set(d.id, Math.min(remaining / dt, d.capacity * boost * jitter));
      }
    } else if (d.status === "seeding") {
      uploadSpeeds.set(d.id, d.capacity * 0.34 * (0.8 + Math.random() * 0.4));
    }
  }

  // 2. Límite global: reparte el ancho de banda entre bajada y subida.
  //    En modo turbo no se aplica ningún límite.
  if (!settings.turbo && settings.speedLimit > 0) {
    const totalDownload = [...speeds.values()].reduce((a, b) => a + b, 0);
    if (totalDownload > settings.speedLimit) {
      const scale = settings.speedLimit / totalDownload;
      speeds.forEach((value, id) => speeds.set(id, value * scale));
    }
  }

  if (!settings.turbo && settings.uploadLimit > 0) {
    const totalUpload = [...uploadSpeeds.values()].reduce((a, b) => a + b, 0);
    if (totalUpload > settings.uploadLimit) {
      const scale = settings.uploadLimit / totalUpload;
      uploadSpeeds.forEach((value, id) => uploadSpeeds.set(id, value * scale));
    }
  }

  let next = downloads.map((d) => {
    if (d.status === "seeding") {
      const upload = uploadSpeeds.get(d.id) ?? 0;
      const uploaded = d.uploaded + upload * dt;
      const ratio = uploaded / d.size;
      changed = true;
      if (ratio >= settings.seedRatio) {
        return {
          ...d,
          uploaded,
          uploadSpeed: 0,
          speed: 0,
          status: "completed" as const,
          history: [...d.history.slice(-(HISTORY_LIMIT - 1)), 0],
        };
      }
      return {
        ...d,
        uploaded,
        uploadSpeed: upload,
        history: [...d.history.slice(-(HISTORY_LIMIT - 1)), upload],
      };
    }

    if (d.status !== "downloading") return d;

    const target = speeds.get(d.id) ?? 0;
    const received = Math.min(d.size, d.received + target * dt);
    const delta = received - d.received;
    changed = true;

    if (received >= d.size) {
      return finish({ ...d, received, speed: target }, now);
    }

    return {
      ...d,
      received,
      speed: target,
      peakSpeed: Math.max(d.peakSpeed, target),
      segments: fillSegments(d.segments, delta),
      files: updateFiles(d.files, received),
      history: [...d.history.slice(-(HISTORY_LIMIT - 1)), target],
    };
  });

  // 3. Sin límite de descargas simultáneas: toda la cola arranca, por prioridad.
  const queued = next
    .filter((d) => d.status === "queued")
    .sort(
      (a, b) =>
        PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.addedAt - b.addedAt,
    );
  if (queued.length > 0) {
    const promoted = new Set(queued.map((d) => d.id));
    next = next.map((d) =>
      promoted.has(d.id) ? { ...d, status: "downloading" as const, error: null } : d,
    );
    changed = true;
  }

  return changed ? { ...state, downloads: next } : state;
}

/* ---------------------------------------------------------------------------
   Persistencia: el estado guardado es la única fuente de verdad al arrancar,
   así que se valida campo a campo antes de confiar en él.
   ------------------------------------------------------------------------- */

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function sanitizeSegments(raw: unknown, size: number, received: number): Segment[] {
  if (!Array.isArray(raw) || raw.length === 0) return [{ size, received }];
  const segments = raw.flatMap((item): Segment[] => {
    if (!item || typeof item !== "object") return [];
    const segment = item as Partial<Segment>;
    if (!isFiniteNumber(segment.size) || segment.size <= 0) return [];
    return [
      {
        size: segment.size,
        received: clamp(isFiniteNumber(segment.received) ? segment.received : 0, 0, segment.size),
      },
    ];
  });
  return segments.length > 0 ? segments : [{ size, received }];
}

function sanitizeFiles(raw: unknown): TorrentFile[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): TorrentFile[] => {
    if (!item || typeof item !== "object") return [];
    const file = item as Partial<TorrentFile>;
    if (typeof file.name !== "string" || !isFiniteNumber(file.size)) return [];
    return [
      {
        name: file.name,
        size: file.size,
        received: clamp(isFiniteNumber(file.received) ? file.received : 0, 0, file.size),
      },
    ];
  });
}

function sanitizeDownload(raw: unknown): Download | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<Download>;
  if (typeof d.id !== "string" || typeof d.name !== "string") return null;
  if (typeof d.status !== "string" || !STATUSES.has(d.status)) return null;
  if (d.kind !== "http" && d.kind !== "torrent") return null;
  if (!isFiniteNumber(d.size) || d.size <= 0) return null;

  const size = d.size;
  const received = clamp(isFiniteNumber(d.received) ? d.received : 0, 0, size);
  const status = d.status as Download["status"];

  return {
    id: d.id,
    name: d.name,
    kind: d.kind,
    category:
      typeof d.category === "string" && CATEGORY_IDS.has(d.category)
        ? (d.category as CategoryId)
        : "other",
    url: typeof d.url === "string" ? d.url : "",
    destination: typeof d.destination === "string" ? d.destination : DEFAULT_DESTINATION,
    size,
    received,
    status,
    priority: d.priority === "alta" || d.priority === "baja" ? d.priority : "normal",
    capacity: isFiniteNumber(d.capacity) && d.capacity > 0 ? d.capacity : 8 * MB,
    speed: isFiniteNumber(d.speed) ? d.speed : 0,
    uploadSpeed: isFiniteNumber(d.uploadSpeed) ? d.uploadSpeed : 0,
    peakSpeed: isFiniteNumber(d.peakSpeed) ? d.peakSpeed : 0,
    uploaded: isFiniteNumber(d.uploaded) ? d.uploaded : 0,
    peers: isFiniteNumber(d.peers) ? d.peers : 0,
    seeds: isFiniteNumber(d.seeds) ? d.seeds : 0,
    connections: isFiniteNumber(d.connections) ? d.connections : 0,
    addedAt: isFiniteNumber(d.addedAt) ? d.addedAt : Date.now(),
    completedAt: isFiniteNumber(d.completedAt) ? d.completedAt : null,
    error: typeof d.error === "string" ? d.error : null,
    segments: sanitizeSegments(d.segments, size, received),
    files: sanitizeFiles(d.files),
    history: Array.isArray(d.history)
      ? d.history.filter(isFiniteNumber).slice(-HISTORY_LIMIT)
      : [],
  };
}

function sanitizeSettings(raw: unknown): EngineSettings {
  const s = (raw && typeof raw === "object" ? raw : {}) as Partial<EngineSettings>;
  return {
    speedLimit:
      isFiniteNumber(s.speedLimit) && s.speedLimit >= 0
        ? s.speedLimit
        : DEFAULT_SETTINGS.speedLimit,
    uploadLimit:
      isFiniteNumber(s.uploadLimit) && s.uploadLimit >= 0
        ? s.uploadLimit
        : DEFAULT_SETTINGS.uploadLimit,
    seedRatio:
      isFiniteNumber(s.seedRatio) && s.seedRatio >= 0 && s.seedRatio <= 3
        ? s.seedRatio
        : DEFAULT_SETTINGS.seedRatio,
    notifications:
      typeof s.notifications === "boolean" ? s.notifications : DEFAULT_SETTINGS.notifications,
    theme: s.theme === "light" || s.theme === "dark" ? s.theme : DEFAULT_SETTINGS.theme,
    turbo: typeof s.turbo === "boolean" ? s.turbo : DEFAULT_SETTINGS.turbo,
  };
}

function withTurboConnections(state: EngineState): EngineState {
  const connections = state.settings.turbo ? 32 : 16;
  return {
    ...state,
    downloads: state.downloads.map((d) =>
      d.kind === "http" && d.status !== "completed" ? { ...d, connections } : d,
    ),
  };
}

function loadState(): EngineState {
  if (typeof window === "undefined") {
    return withTurboConnections({
      downloads: createSeedDownloads(),
      settings: DEFAULT_SETTINGS,
    });
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed = JSON.parse(raw) as { downloads?: unknown; settings?: unknown };
      if (Array.isArray(parsed.downloads)) {
        // Una cola vacía es un estado válido: no se vuelve a sembrar la demo.
        const downloads = parsed.downloads
          .map(sanitizeDownload)
          .filter((d): d is Download => d !== null);
        return withTurboConnections({ downloads, settings: sanitizeSettings(parsed.settings) });
      }
    }
  } catch {
    // Estado ilegible: se regenera la demo y se sobrescribe en el siguiente guardado.
  }
  return withTurboConnections({
    downloads: createSeedDownloads(),
    settings: DEFAULT_SETTINGS,
  });
}

function persist(state: EngineState): void {
  try {
    const slim: EngineState = {
      settings: state.settings,
      downloads: state.downloads.map((d) => ({
        ...d,
        history: d.history.slice(-PERSISTED_HISTORY),
      })),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
  } catch {
    // Sin almacenamiento disponible: la sesión sigue en memoria.
  }
}

export type EngineMode = "unknown" | "real" | "demo" | "native";

const SERVER_STATUSES = new Set([
  "queued",
  "downloading",
  "paused",
  "seeding",
  "completed",
  "error",
]);

function toDownload(task: ServerTask, previous?: Download): Download {
  const history = [
    ...(previous?.history.slice(-(HISTORY_LIMIT - 1)) ?? []),
    task.speed,
  ].slice(-HISTORY_LIMIT);
  return {
    id: task.id,
    name: task.name,
    kind: task.kind === "torrent" ? "torrent" : "http",
    category: (task.category as CategoryId) ?? "other",
    url: task.url,
    destination: task.destination,
    size: task.size,
    received: task.received,
    status: SERVER_STATUSES.has(task.status)
      ? (task.status as Download["status"])
      : "queued",
    priority: task.priority === "alta" || task.priority === "baja" ? task.priority : "normal",
    capacity: Math.max(task.peakSpeed ?? 0, task.speed, 1),
    speed: task.speed,
    uploadSpeed: task.uploadSpeed ?? 0,
    peakSpeed: task.peakSpeed ?? 0,
    uploaded: task.uploaded ?? 0,
    peers: task.peers ?? 0,
    seeds: task.seeds ?? 0,
    connections: task.connections,
    addedAt: task.addedAt,
    completedAt: task.completedAt,
    error: task.error,
    segments: task.segments.map((segment) => ({
      size:
        segment.end !== null
          ? segment.end - segment.start + 1
          : Math.max(0, task.size - segment.start),
      received: segment.received,
    })),
    files: task.files ?? [],
    history,
  };
}

function mergeTasks(tasks: ServerTask[], previous: Download[]): Download[] {
  const byId = new Map(previous.map((d) => [d.id, d]));
  return tasks.map((task) => toDownload(task, byId.get(task.id)));
}

export interface EngineApi extends EngineState {
  mode: EngineMode;
  add: (input: NewDownloadInput) => Promise<Download>;
  pause: (id: string) => void;
  resume: (id: string) => void;
  remove: (id: string) => void;
  retry: (id: string) => void;
  pauseAll: () => void;
  resumeAll: () => void;
  clearCompleted: () => void;
  updateSettings: (patch: Partial<EngineSettings>) => void;
  resetDemo: () => void;
}

export function useDownloadEngine(): EngineApi {
  const [state, setState] = useState<EngineState>(loadState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [mode, setMode] = useState<EngineMode>("unknown");
  const modeRef = useRef(mode);
  modeRef.current = mode;

  const nativeEngine = useNativeEngine(mode === "native");

  // Android usa el gestor de descargas del sistema; el PC usa el motor local.
  useEffect(() => {
    if (isNativeAndroid()) {
      setState((prev) => ({ ...prev, downloads: [] }));
      setMode("native");
      return;
    }
    let cancelled = false;
    probeBackend().then((ok) => {
      if (cancelled) return;
      if (ok) setState((prev) => ({ ...prev, downloads: [] }));
      setMode(ok ? "real" : "demo");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const lastTick = useRef(Date.now());
  useEffect(() => {
    if (mode !== "demo") return;
    const id = window.setInterval(() => {
      const now = Date.now();
      // El intervalo real no siempre es 500 ms (pestaña oculta, hilo ocupado):
      // el progreso avanza con el tiempo transcurrido, no con un valor fijo.
      const dt = clamp((now - lastTick.current) / 1000, 0.05, 5);
      lastTick.current = now;
      setState((prev) => step(prev, now, dt));
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [mode]);

  // Motor real: instantánea inicial + flujo SSE con el progreso.
  useEffect(() => {
    if (mode !== "real") return;
    let cancelled = false;
    listTasks()
      .then((snapshot) => {
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          downloads: mergeTasks(snapshot.tasks, prev.downloads),
        }));
      })
      .catch(() => {});

    const source = new EventSource("/api/events");
    source.onmessage = (event) => {
      try {
        const snapshot = JSON.parse(event.data) as { tasks: ServerTask[] };
        setState((prev) => ({
          ...prev,
          downloads: mergeTasks(snapshot.tasks, prev.downloads),
        }));
      } catch {
        /* mensaje incompleto */
      }
    };
    return () => {
      cancelled = true;
      source.close();
    };
  }, [mode]);

  // Guardado espaciado: no se reinicia con cada tick y no serializa el historial completo.
  const persistTimer = useRef<number | null>(null);
  useEffect(() => {
    if (mode !== "demo") return;
    if (persistTimer.current !== null) return;
    persistTimer.current = window.setTimeout(() => {
      persistTimer.current = null;
      persist(stateRef.current);
    }, PERSIST_DELAY_MS);
  }, [state, mode]);

  // Última escritura al cerrar o minimizar: el progreso no se pierde.
  useEffect(() => {
    const flush = () => persist(stateRef.current);
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
      if (persistTimer.current !== null) {
        window.clearTimeout(persistTimer.current);
        persistTimer.current = null;
      }
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = state.settings.theme;
  }, [state.settings.theme]);

  const patch = useCallback((fn: (drafts: Download[]) => Download[]) => {
    setState((prev) => ({ ...prev, downloads: fn(prev.downloads) }));
  }, []);

  const add = useCallback(
    async (input: NewDownloadInput): Promise<Download> => {
      if (modeRef.current === "real") {
        if (input.kind === "torrent") {
          throw new Error(
            "Los torrents necesitan el motor BitTorrent, que aún no está integrado.",
          );
        }
        const connections = stateRef.current.settings.turbo ? 8 : 4;
        const task = await createTask({
          url: input.url,
          name: input.name,
          connections,
          priority: input.priority,
        });
        const download = toDownload(task);
        setState((prev) => ({ ...prev, downloads: [download, ...prev.downloads] }));
        return download;
      }
      const name = input.name?.trim() || nameFromUrl(input.url);
      const size = input.size ?? Math.round((0.4 + Math.random() * 5.6) * 1024 * MB);
      const kind = input.kind;
      const capacity =
        kind === "torrent" ? (5 + Math.random() * 7) * MB : (16 + Math.random() * 14) * MB;
      const created: Download = {
        id: `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        kind,
        category: input.category ?? detectCategory(name),
        url: input.url,
        destination: input.destination?.trim() || DEFAULT_DESTINATION,
        size,
        received: 0,
        status: "queued",
        priority: input.priority ?? "normal",
        capacity,
        speed: 0,
        uploadSpeed: 0,
        peakSpeed: 0,
        uploaded: 0,
        peers: kind === "torrent" ? 8 + Math.floor(Math.random() * 40) : 0,
        seeds: kind === "torrent" ? 20 + Math.floor(Math.random() * 120) : 0,
        connections:
          kind === "torrent"
            ? 20 + Math.floor(Math.random() * 40)
            : stateRef.current.settings.turbo
              ? 32
              : 16,
        addedAt: Date.now(),
        completedAt: null,
        error: null,
        segments: emptySegments(size, kind === "torrent" ? 1 : 16),
        files: kind === "torrent" ? [{ name, size, received: 0 }] : [],
        history: [],
      };
      patch((drafts) => [created, ...drafts]);
      return created;
    },
    [patch],
  );

  const pause = useCallback(
    (id: string) => {
      if (modeRef.current === "real") {
        void taskAction(id, "pause").catch(() => {});
        setState((prev) => ({
          ...prev,
          downloads: prev.downloads.map((d) =>
            d.id === id ? { ...d, status: "paused", speed: 0, uploadSpeed: 0 } : d,
          ),
        }));
        return;
      }
      patch((drafts) =>
        drafts.map((d) =>
          d.id === id &&
          (d.status === "downloading" || d.status === "seeding" || d.status === "queued")
            ? { ...d, status: "paused", speed: 0, uploadSpeed: 0 }
            : d,
        ),
      );
    },
    [patch],
  );

  const resume = useCallback(
    (id: string) => {
      if (modeRef.current === "real") {
        void taskAction(id, "resume").catch(() => {});
        setState((prev) => ({
          ...prev,
          downloads: prev.downloads.map((d) =>
            d.id === id ? { ...d, status: "queued", error: null } : d,
          ),
        }));
        return;
      }
      patch((drafts) =>
        drafts.map((d) =>
          d.id === id && (d.status === "paused" || d.status === "error")
            ? { ...d, status: "queued", error: null }
            : d,
        ),
      );
    },
    [patch],
  );

  const remove = useCallback(
    (id: string) => {
      if (modeRef.current === "real") {
        void deleteTask(id).catch(() => {});
        setState((prev) => ({
          ...prev,
          downloads: prev.downloads.filter((d) => d.id !== id),
        }));
        return;
      }
      patch((drafts) => drafts.filter((d) => d.id !== id));
    },
    [patch],
  );

  const retry = useCallback(
    (id: string) => {
      if (modeRef.current === "real") {
        void taskAction(id, "retry").catch(() => {});
        setState((prev) => ({
          ...prev,
          downloads: prev.downloads.map((d) =>
            d.id === id ? { ...d, status: "queued", error: null, received: 0 } : d,
          ),
        }));
        return;
      }
      patch((drafts) =>
        drafts.map((d) =>
          d.id === id && d.status === "error"
            ? { ...d, status: "queued", error: null }
            : d,
        ),
      );
    },
    [patch],
  );

  const pauseAll = useCallback(() => {
    if (modeRef.current === "real") {
      for (const d of stateRef.current.downloads) {
        if (d.status === "downloading" || d.status === "queued") {
          void taskAction(d.id, "pause").catch(() => {});
        }
      }
      setState((prev) => ({
        ...prev,
        downloads: prev.downloads.map((d) =>
          d.status === "downloading" || d.status === "queued" || d.status === "seeding"
            ? { ...d, status: "paused", speed: 0, uploadSpeed: 0 }
            : d,
        ),
      }));
      return;
    }
    patch((drafts) =>
      drafts.map((d) =>
        d.status === "downloading" || d.status === "queued" || d.status === "seeding"
          ? { ...d, status: "paused", speed: 0, uploadSpeed: 0 }
          : d,
      ),
    );
  }, [patch]);

  const resumeAll = useCallback(() => {
    if (modeRef.current === "real") {
      for (const d of stateRef.current.downloads) {
        if (d.status === "paused" || d.status === "error") {
          void taskAction(d.id, "resume").catch(() => {});
        }
      }
      setState((prev) => ({
        ...prev,
        downloads: prev.downloads.map((d) =>
          d.status === "paused" || d.status === "error"
            ? { ...d, status: "queued", error: null }
            : d,
        ),
      }));
      return;
    }
    patch((drafts) =>
      drafts.map((d) =>
        d.status === "paused" || d.status === "error" ? { ...d, status: "queued", error: null } : d,
      ),
    );
  }, [patch]);

  const clearCompleted = useCallback(() => {
    if (modeRef.current === "real") {
      for (const d of stateRef.current.downloads) {
        if (d.status === "completed") void deleteTask(d.id).catch(() => {});
      }
      setState((prev) => ({
        ...prev,
        downloads: prev.downloads.filter((d) => d.status !== "completed"),
      }));
      return;
    }
    patch((drafts) => drafts.filter((d) => d.status !== "completed"));
  }, [patch]);

  const updateSettings = useCallback((settings: Partial<EngineSettings>) => {
    if (modeRef.current === "real" && settings.speedLimit !== undefined) {
      void pushSettings({ speedLimit: settings.speedLimit }).catch(() => {});
    }
    setState((prev) => {
      const next = { ...prev.settings, ...settings };
      const turboChanged = settings.turbo !== undefined && settings.turbo !== prev.settings.turbo;
      if (!turboChanged) return { ...prev, settings: next };
      // Las descargas HTTP ajustan su número de conexiones al modo activo.
      const connections = next.turbo ? 32 : 16;
      return {
        ...prev,
        settings: next,
        downloads: prev.downloads.map((d) =>
          d.kind === "http" && d.status !== "completed"
            ? { ...d, connections }
            : d,
        ),
      };
    });
  }, []);

  const resetDemo = useCallback(() => {
    if (modeRef.current === "real") return;
    setState(
      withTurboConnections({
        downloads: createSeedDownloads(),
        settings: stateRef.current.settings,
      }),
    );
  }, []);

  if (mode === "native") {
    return {
      ...state,
      mode,
      downloads: nativeEngine.downloads,
      add: async (input: NewDownloadInput) =>
        nativeEngine.add({ url: input.url, name: input.name }),
      pause: nativeEngine.pause,
      resume: nativeEngine.resume,
      remove: nativeEngine.remove,
      retry: nativeEngine.retry,
      pauseAll: nativeEngine.pauseAll,
      resumeAll: nativeEngine.resumeAll,
      clearCompleted: nativeEngine.clearCompleted,
      updateSettings,
      resetDemo: () => {},
    };
  }

  return {
    ...state,
    mode,
    add,
    pause,
    resume,
    remove,
    retry,
    pauseAll,
    resumeAll,
    clearCompleted,
    updateSettings,
    resetDemo,
  };
}
