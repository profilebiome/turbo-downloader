import { formatBytes } from "../lib/format";
import { APP_VERSION } from "../lib/version";
import { CATEGORIES, type CategoryId, type Download, type Filter } from "../lib/types";
import {
  AlertIcon,
  ArrowDownIcon,
  CheckIcon,
  DownloadIcon,
  FilmIcon,
  FileIcon,
  FileTextIcon,
  HardDriveIcon,
  MusicIcon,
  PackageIcon,
  PauseCircleIcon,
  QueueIcon,
  SeedIcon,
} from "./Icons";
import type { ComponentType, SVGProps } from "react";

type IconType = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

interface SidebarProps {
  mode: "unknown" | "real" | "demo" | "native";
  downloads: Download[];
  filter: Filter;
  open: boolean;
  onFilter: (filter: Filter) => void;
  onClose: () => void;
}

const STATUS_ITEMS: { id: Filter; label: string; icon: IconType }[] = [
  { id: "all", label: "Todas", icon: DownloadIcon },
  { id: "downloading", label: "Descargando", icon: ArrowDownIcon },
  { id: "queued", label: "En cola", icon: QueueIcon },
  { id: "paused", label: "En pausa", icon: PauseCircleIcon },
  { id: "seeding", label: "Sembrando", icon: SeedIcon },
  { id: "completed", label: "Completadas", icon: CheckIcon },
  { id: "error", label: "Con error", icon: AlertIcon },
];

const CATEGORY_ICONS: Record<CategoryId, IconType> = {
  video: FilmIcon,
  audio: MusicIcon,
  documents: FileTextIcon,
  software: PackageIcon,
  other: FileIcon,
};

export function Sidebar({ mode, downloads, filter, open, onFilter, onClose }: SidebarProps) {
  const countFor = (item: Filter): number => {
    if (item === "all") return downloads.length;
    if (item.startsWith("category:")) {
      const category = item.slice("category:".length) as CategoryId;
      return downloads.filter((d) => d.category === category).length;
    }
    return downloads.filter((d) => d.status === item).length;
  };

  const usedBytes = downloads.reduce((total, d) => total + d.received, 0);
  const diskTotal = 1.8 * 1024 ** 4;
  const diskUsed = 1.42 * 1024 ** 4;

  return (
    <aside className={`sidebar${open ? " is-open" : ""}`} aria-label="Navegación">
      <div className="sidebar__scroll">
        <nav aria-label="Biblioteca">
          <p className="sidebar__heading">Estado</p>
          <ul className="sidebar__list">
            {STATUS_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = filter === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`nav-item${active ? " is-active" : ""}`}
                    aria-current={active ? "true" : undefined}
                    onClick={() => {
                      onFilter(item.id);
                      onClose();
                    }}
                  >
                    <Icon size={17} className="nav-item__icon" />
                    <span className="nav-item__label">{item.label}</span>
                    <span className="nav-item__count">{countFor(item.id)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <nav aria-label="Categorías">
          <p className="sidebar__heading">Categorías</p>
          <ul className="sidebar__list">
            {CATEGORIES.map((category) => {
              const id: Filter = `category:${category.id}`;
              const active = filter === id;
              const Icon = CATEGORY_ICONS[category.id];
              return (
                <li key={category.id}>
                  <button
                    type="button"
                    className={`nav-item${active ? " is-active" : ""}`}
                    aria-current={active ? "true" : undefined}
                    onClick={() => {
                      onFilter(id);
                      onClose();
                    }}
                  >
                    <span className="nav-item__dot" style={{ background: category.color }} />
                    <Icon size={17} className="nav-item__icon" />
                    <span className="nav-item__label">{category.label}</span>
                    <span className="nav-item__count">{countFor(id)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="storage">
          <div className="storage__head">
            <span className="storage__title">
              <HardDriveIcon size={15} />
              Disco C:
            </span>
            <span className="storage__value">{Math.round((diskUsed / diskTotal) * 100)}%</span>
          </div>
          <div className="storage__bar" aria-hidden="true">
            <span style={{ width: `${(diskUsed / diskTotal) * 100}%` }} />
          </div>
          <p className="storage__meta">
            {formatBytes(diskTotal - diskUsed)} libres de {formatBytes(diskTotal)}
          </p>
          <p className="storage__meta storage__meta--muted">
            Descargado en esta sesión: {formatBytes(usedBytes)}
          </p>
        </div>
      </div>

      <div className="sidebar__footer">
        <span className="status-dot" aria-hidden="true" />
        <span>
          {mode === "real"
            ? "Motor real"
            : mode === "native"
              ? "Motor Android"
              : mode === "demo"
                ? "Modo demo · sin servidor"
                : "Conectando…"}{" "}
          · v{APP_VERSION}
        </span>
      </div>
    </aside>
  );
}
