export type DownloadKind = "torrent" | "http";

export type DownloadStatus =
  | "queued"
  | "downloading"
  | "paused"
  | "seeding"
  | "completed"
  | "error";

export type CategoryId = "video" | "audio" | "documents" | "software" | "other";

export type Priority = "alta" | "normal" | "baja";

export type Filter = "all" | DownloadStatus | `category:${CategoryId}`;

export interface Segment {
  size: number;
  received: number;
}

export interface TorrentFile {
  name: string;
  size: number;
  received: number;
}

export interface Download {
  id: string;
  name: string;
  kind: DownloadKind;
  category: CategoryId;
  url: string;
  destination: string;
  size: number;
  received: number;
  status: DownloadStatus;
  priority: Priority;
  /** Bytes per second achievable on this connection. */
  capacity: number;
  speed: number;
  uploadSpeed: number;
  peakSpeed: number;
  uploaded: number;
  peers: number;
  seeds: number;
  connections: number;
  addedAt: number;
  completedAt: number | null;
  error: string | null;
  segments: Segment[];
  files: TorrentFile[];
  history: number[];
}

export interface EngineSettings {
  speedLimit: number;
  uploadLimit: number;
  seedRatio: number;
  notifications: boolean;
  theme: "dark" | "light";
  /** Sin límite de velocidad, 32 conexiones por descarga y toda la cola activa. */
  turbo: boolean;
}

export interface EngineState {
  downloads: Download[];
  settings: EngineSettings;
}

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  color: string;
}

export const CATEGORIES: CategoryMeta[] = [
  { id: "video", label: "Vídeo", color: "#FF5C62" },
  { id: "audio", label: "Música", color: "#C79BFF" },
  { id: "documents", label: "Documentos", color: "#56C6F2" },
  { id: "software", label: "Programas", color: "#F2B544" },
  { id: "other", label: "Otros", color: "#8D8D98" },
];

export const CATEGORY_LABEL: Record<CategoryId, string> = {
  video: "Vídeo",
  audio: "Música",
  documents: "Documentos",
  software: "Programas",
  other: "Otros",
};

export const STATUS_LABEL: Record<DownloadStatus, string> = {
  queued: "En cola",
  downloading: "Descargando",
  paused: "En pausa",
  seeding: "Sembrando",
  completed: "Completada",
  error: "Con error",
};
