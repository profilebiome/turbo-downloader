import type { CategoryId, Download, DownloadKind, Segment, TorrentFile } from "./types";

const MB = 1024 * 1024;
const GB = 1024 * MB;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const DEFAULT_DESTINATION = "C:\\Users\\drako\\Downloads";

function segments(size: number, count: number, progress: number): Segment[] {
  const base = Math.floor(size / count);
  const parts: Segment[] = Array.from({ length: count }, (_, i) => ({
    size: i === count - 1 ? size - base * (count - 1) : base,
    received: 0,
  }));
  // Reparte el progreso de forma desigual, como haría un motor real.
  const weights = parts.map((_, i) => 1 + ((i * 7) % 5) / 6);
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  parts.forEach((part, i) => {
    const share = (weights[i] ?? 1) / totalWeight;
    part.received = Math.min(part.size, Math.floor(size * progress * share));
  });
  return parts;
}

function files(names: string[], size: number, progress: number): TorrentFile[] {
  const each = Math.floor(size / names.length);
  return names.map((name, i) => ({
    name,
    size: i === names.length - 1 ? size - each * (names.length - 1) : each,
    received: Math.floor(each * progress),
  }));
}

function history(base: number, samples = 48, seed = 1): number[] {
  return Array.from({ length: samples }, (_, i) => {
    const wave = Math.sin((i + seed) * 0.55) * 0.16 + Math.cos((i + seed) * 0.21) * 0.1;
    const noise = (Math.sin((i + seed) * 12.9898) * 43758.5453) % 1;
    return Math.max(0, base * (1 + wave + noise * 0.12));
  });
}

interface SeedInput {
  id: string;
  name: string;
  kind: DownloadKind;
  category: CategoryId;
  url: string;
  destination?: string;
  size: number;
  progress: number;
  status: Download["status"];
  capacity: number;
  speed?: number;
  uploadSpeed?: number;
  uploaded?: number;
  peers?: number;
  seeds?: number;
  connections?: number;
  addedAgo: number;
  completedAgo?: number;
  error?: string;
  fileNames?: string[];
}

function make(input: SeedInput): Download {
  const received = Math.floor(input.size * input.progress);
  const speed = input.speed ?? 0;
  return {
    id: input.id,
    name: input.name,
    kind: input.kind,
    category: input.category,
    url: input.url,
    destination: input.destination ?? DEFAULT_DESTINATION,
    size: input.size,
    received,
    status: input.status,
    priority: "normal",
    capacity: input.capacity,
    speed,
    uploadSpeed: input.uploadSpeed ?? 0,
    peakSpeed: Math.round(input.capacity * 1.08),
    uploaded: input.uploaded ?? 0,
    peers: input.peers ?? 0,
    seeds: input.seeds ?? 0,
    connections: input.connections ?? (input.kind === "torrent" ? 24 : 16),
    addedAt: Date.now() - input.addedAgo,
    completedAt: input.completedAgo ? Date.now() - input.completedAgo : null,
    error: input.error ?? null,
    segments: segments(input.size, input.kind === "torrent" ? 1 : 16, input.progress),
    files: input.fileNames ? files(input.fileNames, input.size, input.progress) : [],
    history: input.status === "downloading" ? history(speed) : [],
  };
}

export function createSeedDownloads(): Download[] {
  return [
    make({
      id: "dl-ubuntu",
      name: "ubuntu-24.04.3-desktop-amd64.iso",
      kind: "http",
      category: "software",
      url: "https://releases.ubuntu.com/24.04.3/ubuntu-24.04.3-desktop-amd64.iso",
      size: 6.1 * GB,
      progress: 0.42,
      status: "downloading",
      capacity: 24 * MB,
      speed: 19.4 * MB,
      connections: 16,
      addedAgo: 12 * MIN,
    }),
    make({
      id: "dl-blade-runner",
      name: "Blade.Runner.2049.2017.2160p.HDR.mkv",
      kind: "torrent",
      category: "video",
      url: "magnet:?xt=urn:btih:9f2c8a1d4e6b0c3a5d7e8f9012345678abcdef01&dn=Blade.Runner.2049",
      destination: "D:\\Media\\Películas",
      size: 24.6 * GB,
      progress: 0.68,
      status: "downloading",
      capacity: 11 * MB,
      speed: 8.6 * MB,
      peers: 38,
      seeds: 126,
      connections: 52,
      addedAgo: 3 * HOUR,
      fileNames: [
        "Blade.Runner.2049.2160p.mkv",
        "Blade.Runner.2049.2160p.esp.srt",
        "Blade.Runner.2049.2160p.eng.srt",
      ],
    }),
    make({
      id: "dl-rust-course",
      name: "Curso-Rust-Modulo-4-videos.zip",
      kind: "http",
      category: "video",
      url: "https://cdn.cursos.dev/rust/modulo-4.zip",
      size: 1.42 * GB,
      progress: 0.71,
      status: "paused",
      capacity: 14 * MB,
      connections: 16,
      addedAgo: 1 * DAY,
    }),
    make({
      id: "dl-daft-punk",
      name: "Daft Punk - Discovery (FLAC)",
      kind: "torrent",
      category: "audio",
      url: "magnet:?xt=urn:btih:1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d&dn=Discovery+FLAC",
      destination: "D:\\Media\\Música",
      size: 512 * MB,
      progress: 1,
      status: "seeding",
      capacity: 6 * MB,
      uploadSpeed: 1.3 * MB,
      uploaded: 379 * MB,
      peers: 12,
      seeds: 41,
      connections: 18,
      addedAgo: 5 * HOUR,
      completedAgo: 40 * MIN,
      fileNames: ["01 One More Time.flac", "02 Aerodynamic.flac", "03 Digital Love.flac"],
    }),
    make({
      id: "dl-win11",
      name: "Win11_24H2_Spanish_x64.iso",
      kind: "http",
      category: "software",
      url: "https://software.download.prss.microsoft.com/win11/24H2.iso",
      size: 5.8 * GB,
      progress: 1,
      status: "completed",
      capacity: 26 * MB,
      connections: 16,
      addedAgo: 2 * DAY,
      completedAgo: 2 * DAY - 6 * MIN,
    }),
    make({
      id: "dl-dell-manual",
      name: "Dell-XPS-15-manual-usuario.pdf",
      kind: "http",
      category: "documents",
      url: "https://dl.dell.com/manuals/xps15/es-mx.pdf",
      size: 18.4 * MB,
      progress: 1,
      status: "completed",
      capacity: 8 * MB,
      connections: 8,
      addedAgo: 3 * DAY,
      completedAgo: 3 * DAY - 4_000,
    }),
    make({
      id: "dl-nvidia",
      name: "nvidia-studio-566.36-win10.exe",
      kind: "http",
      category: "software",
      url: "https://us.download.nvidia.com/Windows/566.36/566.36-desktop-win10.exe",
      size: 612 * MB,
      progress: 0.05,
      status: "error",
      capacity: 18 * MB,
      connections: 16,
      addedAgo: 25 * MIN,
      error: "El servidor respondió 403 (prohibido). Vuelve a intentarlo o usa otro enlace.",
    }),
    make({
      id: "dl-arch",
      name: "archlinux-2025.01.01-x86_64.iso",
      kind: "http",
      category: "software",
      url: "https://mirror.rackspace.com/archlinux/iso/2025.01.01/archlinux-x86_64.iso",
      size: 1.2 * GB,
      progress: 0,
      status: "queued",
      capacity: 20 * MB,
      connections: 16,
      addedAgo: 8 * MIN,
    }),
    make({
      id: "dl-dataset",
      name: "dataset-entrenamiento-imagenes.zip",
      kind: "http",
      category: "other",
      url: "https://storage.huggingface.co/datasets/vision/train-images.zip",
      destination: "E:\\Datasets",
      size: 3.2 * GB,
      progress: 0.12,
      status: "downloading",
      capacity: 32 * MB,
      speed: 24.1 * MB,
      connections: 16,
      addedAgo: 4 * HOUR,
    }),
    make({
      id: "dl-assets",
      name: "proyecto-final-assets.7z",
      kind: "http",
      category: "other",
      url: "https://drive.example.com/proyecto-final/assets.7z",
      size: 8.6 * GB,
      progress: 0.55,
      status: "paused",
      capacity: 16 * MB,
      connections: 16,
      addedAgo: 2 * DAY,
    }),
  ];
}
