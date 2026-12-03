import { memo, type ReactNode } from "react";
import { formatBytes, formatEta, formatPercent, formatSpeed } from "../lib/format";
import { primaryActionFor } from "../lib/actions";
import { CATEGORY_LABEL, STATUS_LABEL, type Download } from "../lib/types";
import { SegmentBar } from "./SegmentBar";
import {
  CheckIcon,
  ChevronDownIcon,
  DownloadIcon,
  FilmIcon,
  FileIcon,
  FileTextIcon,
  FolderIcon,
  MusicIcon,
  PackageIcon,
  PauseIcon,
  PlayIcon,
  RotateIcon,
  TrashIcon,
} from "./Icons";
import type { ComponentType, SVGProps } from "react";

export type SortKey = "recent" | "name" | "size" | "progress" | "speed";

type IconType = ComponentType<SVGProps<SVGSVGElement> & { size?: number }>;

const CATEGORY_ICONS: Record<Download["category"], IconType> = {
  video: FilmIcon,
  audio: MusicIcon,
  documents: FileTextIcon,
  software: PackageIcon,
  other: FileIcon,
};

interface DownloadListProps {
  stats?: ReactNode;
  downloads: Download[];
  selectedId: string | null;
  filterLabel: string;
  query: string;
  sort: SortKey;
  hasCompleted: boolean;
  onSort: (sort: SortKey) => void;
  onSelect: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (download: Download) => void;
  onOpenFolder: (download: Download) => void;
  onPauseAll: () => void;
  onResumeAll: () => void;
  onClearCompleted: () => void;
  onAdd: () => void;
  onClearSearch: () => void;
}

function etaFor(download: Download): string {
  if (download.status !== "downloading" || download.speed <= 0) return "";
  return formatEta((download.size - download.received) / download.speed);
}

function hintFor(download: Download): string {
  if (download.status === "downloading") return `${download.connections} conexiones`;
  if (download.status === "seeding") {
    return `${download.seeds} seeds · ${download.peers} peers`;
  }
  return "";
}

interface RowProps {
  download: Download;
  selected: boolean;
  onSelect: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (download: Download) => void;
  onOpenFolder: (download: Download) => void;
}

const Row = memo(function Row({
  download,
  selected,
  onSelect,
  onPause,
  onResume,
  onRetry,
  onRemove,
  onOpenFolder,
}: RowProps) {
  const Icon = CATEGORY_ICONS[download.category];
  const primary = primaryActionFor(download.status);
  const progress = formatPercent(download.received, download.size);
  const hint = hintFor(download);

  return (
    <li
      className={`row${selected ? " is-selected" : ""} row--${download.status}`}
      onClick={() => onSelect(download.id)}
    >
      <button
        type="button"
        className="row__main"
        aria-current={selected ? "true" : undefined}
        onClick={(event) => {
          event.stopPropagation();
          onSelect(download.id);
        }}
      >
        <span
          className="row__icon"
          style={{ ["--cat" as string]: `var(--cat-${download.category})` }}
        >
          <Icon size={19} />
        </span>

        <span className="row__identity">
          <span className="row__name">{download.name}</span>
          <span className="row__meta">
            <span className={`kind kind--${download.kind}`}>
              {download.kind === "torrent" ? "Torrent" : "HTTP"}
            </span>
            <span className="row__status">
              <span className="dot" aria-hidden="true" />
              {STATUS_LABEL[download.status]}
            </span>
            <span className="row__size num">{formatBytes(download.size)}</span>
            {download.priority !== "normal" && (
              <span className={`prio prio--${download.priority}`}>
                {download.priority === "alta" ? "Prioridad alta" : "Prioridad baja"}
              </span>
            )}
            <span className="row__category">{CATEGORY_LABEL[download.category]}</span>
            <span className="row__dest" title={download.destination}>
              {download.destination}
            </span>
          </span>
        </span>

        <span className="col-progress">
          <SegmentBar download={download} />
          <span className="progress-meta">
            <span className="num">{progress}</span>
            <span className="progress-meta__hint">{hint}</span>
          </span>
        </span>

        <span className="col-speed">
          <span className="num num--speed">{formatSpeed(download.speed)}</span>
          <span className="num num--dim">
            {download.status === "seeding"
              ? `↑ ${formatSpeed(download.uploadSpeed)}`
              : etaFor(download)}
          </span>
        </span>

        <span className="row__chevron" aria-hidden="true">
          <ChevronDownIcon size={16} />
        </span>
      </button>

      <span className="row__actions" onClick={(event) => event.stopPropagation()}>
        {primary === "pause" && (
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            onClick={() => onPause(download.id)}
            aria-label={`Pausar ${download.name}`}
            title="Pausar"
          >
            <PauseIcon size={15} />
          </button>
        )}
        {primary === "resume" && (
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            onClick={() => onResume(download.id)}
            aria-label={`Reanudar ${download.name}`}
            title="Reanudar"
          >
            <PlayIcon size={15} />
          </button>
        )}
        {primary === "retry" && (
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            onClick={() => onRetry(download.id)}
            aria-label={`Reintentar ${download.name}`}
            title="Reintentar"
          >
            <RotateIcon size={16} />
          </button>
        )}
        <button
          type="button"
          className="icon-btn icon-btn--sm"
          onClick={() => onOpenFolder(download)}
          aria-label={`Abrir la carpeta de ${download.name}`}
          title="Abrir carpeta"
        >
          <FolderIcon size={16} />
        </button>
        <button
          type="button"
          className="icon-btn icon-btn--sm icon-btn--danger"
          onClick={() => onRemove(download)}
          aria-label={`Eliminar ${download.name}`}
          title="Eliminar de la lista"
        >
          <TrashIcon size={16} />
        </button>
      </span>
    </li>
  );
});

function EmptyState({
  filterLabel,
  query,
  onAdd,
  onClearSearch,
}: {
  filterLabel: string;
  query: string;
  onAdd: () => void;
  onClearSearch: () => void;
}) {
  if (query.trim()) {
    return (
      <div className="empty">
        <div className="empty__art" aria-hidden="true">
          <DownloadIcon size={30} />
        </div>
        <h2 className="empty__title">Sin resultados</h2>
        <p className="empty__text">Ninguna descarga coincide con «{query.trim()}».</p>
        <button type="button" className="btn btn--ghost" onClick={onClearSearch}>
          Limpiar búsqueda
        </button>
      </div>
    );
  }

  return (
    <div className="empty">
      <div className="empty__art" aria-hidden="true">
        <DownloadIcon size={30} />
      </div>
      <h2 className="empty__title">
        {filterLabel === "Descargas" ? "Sin descargas" : "Sin elementos en este filtro"}
      </h2>
      <p className="empty__text">
        {filterLabel === "Descargas"
          ? "Añade una URL, un enlace magnet o un archivo .torrent."
          : "Cambia el filtro o añade una nueva descarga."}
      </p>
      <button type="button" className="btn btn--primary" onClick={onAdd}>
        Nueva descarga
      </button>
    </div>
  );
}

export const DownloadList = memo(function DownloadList({
  stats,
  downloads,
  selectedId,
  filterLabel,
  query,
  sort,
  hasCompleted,
  onSort,
  onSelect,
  onPause,
  onResume,
  onRetry,
  onRemove,
  onOpenFolder,
  onPauseAll,
  onResumeAll,
  onClearCompleted,
  onAdd,
  onClearSearch,
}: DownloadListProps) {
  return (
    <main className="main" aria-label="Lista de descargas">
      {stats}
      <div className="toolbar">
        <div className="toolbar__title">
          <h1>{filterLabel}</h1>
          <span className="toolbar__count">{downloads.length} elementos</span>
        </div>

        <div className="toolbar__actions">
          <label className="select">
            <span className="select__label">Ordenar</span>
            <select
              aria-label="Ordenar descargas"
              value={sort}
              onChange={(event) => onSort(event.target.value as SortKey)}
            >
              <option value="recent">Más recientes</option>
              <option value="name">Nombre</option>
              <option value="size">Tamaño</option>
              <option value="progress">Progreso</option>
              <option value="speed">Velocidad</option>
            </select>
          </label>

          <span className="toolbar__divider" aria-hidden="true" />

          <button type="button" className="btn btn--ghost" onClick={onPauseAll} title="Pausar todas">
            <PauseIcon size={15} />
            <span className="btn__label">Pausar</span>
          </button>
          <button type="button" className="btn btn--ghost" onClick={onResumeAll} title="Reanudar todas">
            <PlayIcon size={15} />
            <span className="btn__label">Reanudar</span>
          </button>
          {hasCompleted && (
            <button
              type="button"
              className="btn btn--ghost btn--quiet"
              onClick={onClearCompleted}
              title="Quitar completadas de la lista"
            >
              <CheckIcon size={15} />
              <span className="btn__label">Limpiar</span>
            </button>
          )}
        </div>
      </div>

      <div className="list-head" aria-hidden="true">
        <span>Descarga</span>
        <span className="col-progress">Progreso</span>
        <span className="col-speed">Velocidad</span>
        <span className="col-actions" />
      </div>

      {downloads.length === 0 ? (
        <EmptyState
          filterLabel={filterLabel}
          query={query}
          onAdd={onAdd}
          onClearSearch={onClearSearch}
        />
      ) : (
        <ul className="download-list">
          {downloads.map((download) => (
            <Row
              key={download.id}
              download={download}
              selected={download.id === selectedId}
              onSelect={onSelect}
              onPause={onPause}
              onResume={onResume}
              onRetry={onRetry}
              onRemove={onRemove}
              onOpenFolder={onOpenFolder}
            />
          ))}
        </ul>
      )}
    </main>
  );
});
