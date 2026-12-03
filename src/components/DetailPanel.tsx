import { formatBytes, formatEta, formatPercent, formatRelative, formatSpeed } from "../lib/format";
import { primaryActionFor } from "../lib/actions";
import { CATEGORY_LABEL, STATUS_LABEL, type Download } from "../lib/types";
import { SegmentBar } from "./SegmentBar";
import { Sparkline } from "./Sparkline";
import {
  AlertIcon,
  CopyIcon,
  FolderIcon,
  PauseIcon,
  PlayIcon,
  RotateIcon,
  TrashIcon,
  XIcon,
} from "./Icons";

interface DetailPanelProps {
  download: Download | null;
  seedRatio: number;
  onClose: () => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (download: Download) => void;
  onOpenFolder: (download: Download) => void;
  onCopyLink: (download: Download) => void;
}

export function DetailPanel({
  download,
  seedRatio,
  onClose,
  onPause,
  onResume,
  onRetry,
  onRemove,
  onOpenFolder,
  onCopyLink,
}: DetailPanelProps) {
  if (!download) {
    return (
      <aside className="detail detail--empty" aria-label="Detalle de la descarga">
        <p className="detail__placeholder">Selecciona una descarga.</p>
      </aside>
    );
  }

  const seeding = download.status === "seeding";
  const completed = download.status === "completed";
  const ratio = download.size > 0 ? download.uploaded / download.size : 0;
  const targetRatio = Math.max(0.1, seedRatio);
  const eta = download.speed > 0 ? (download.size - download.received) / download.speed : null;
  const primary = primaryActionFor(download.status);

  const quick: { value: string; label: string }[] = seeding
    ? [
        { value: formatSpeed(download.uploadSpeed), label: "subida" },
        { value: `${ratio.toFixed(2)}×`, label: "ratio" },
        { value: `${targetRatio.toFixed(1)}×`, label: "objetivo" },
      ]
    : completed
      ? [
          { value: formatBytes(download.size), label: "tamaño" },
          { value: formatRelative(download.completedAt ?? download.addedAt), label: "terminada" },
          {
            value: download.kind === "torrent" ? `${ratio.toFixed(2)}×` : "—",
            label: "ratio final",
          },
        ]
      : [
          { value: formatSpeed(download.speed), label: "bajada" },
          { value: eta ? formatEta(eta) : "—", label: "restante" },
          { value: formatSpeed(download.uploadSpeed), label: "subida" },
        ];

  const primaryLabel =
    primary === "pause"
      ? "Pausar"
      : primary === "resume"
        ? "Reanudar"
        : primary === "retry"
          ? "Reintentar"
          : "Abrir carpeta";

  const primaryIcon =
    primary === "pause" ? (
      <PauseIcon size={16} />
    ) : primary === "resume" ? (
      <PlayIcon size={16} />
    ) : primary === "retry" ? (
      <RotateIcon size={16} />
    ) : (
      <FolderIcon size={16} />
    );

  const handlePrimary = () => {
    if (primary === "pause") onPause(download.id);
    else if (primary === "resume") onResume(download.id);
    else if (primary === "retry") onRetry(download.id);
    else onOpenFolder(download);
  };

  return (
    <aside className="detail" aria-label={`Detalle de ${download.name}`}>
      <div className="detail__head">
        <span className={`detail__badge detail__badge--${download.kind}`}>
          {download.kind === "torrent" ? "Torrent" : "HTTP"}
        </span>
        <span className={`chip chip--status chip--${download.status}`}>
          {STATUS_LABEL[download.status]}
        </span>
        <button
          type="button"
          className="icon-btn icon-btn--sm detail__close"
          onClick={onClose}
          aria-label="Cerrar el panel de detalle"
        >
          <XIcon size={16} />
        </button>
      </div>

      <h2 className="detail__name" title={download.name}>
        {download.name}
      </h2>

      <div className="detail__hero">
        <div className="detail__numbers">
          <span className="detail__percent">
            {seeding ? `${ratio.toFixed(2)}×` : formatPercent(download.received, download.size)}
          </span>
          <span className="detail__bytes">
            {seeding
              ? `${formatBytes(download.uploaded)} subidos`
              : `${formatBytes(download.received)} de ${formatBytes(download.size)}`}
          </span>
        </div>
        <SegmentBar
          download={download}
          variant="detail"
          progress={seeding ? Math.min(1, ratio / targetRatio) : undefined}
        />
        <div className="detail__quick">
          {quick.map((item) => (
            <span key={item.label}>
              <span className="num">{item.value}</span>
              <span className="detail__quick-label">{item.label}</span>
            </span>
          ))}
        </div>
      </div>

      {download.error && (
        <div className="alert" role="alert">
          <AlertIcon size={17} />
          <div>
            <p className="alert__title">Descarga detenida</p>
            <p className="alert__text">{download.error}</p>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => onRetry(download.id)}
            >
              <RotateIcon size={15} />
              Reintentar
            </button>
          </div>
        </div>
      )}

      <div className="detail__chart">
        <div className="detail__chart-head">
          <span>{seeding ? "Velocidad de subida" : "Velocidad de descarga"}</span>
          <span className="detail__chart-peak">
            {seeding ? `objetivo ${targetRatio.toFixed(1)}×` : `máx. ${formatSpeed(download.peakSpeed)}`}
          </span>
        </div>
        {download.history.some((value) => value > 0) ? (
          <Sparkline
            values={download.history}
            height={64}
            color={seeding ? "var(--cyan)" : "var(--accent)"}
            label={`Historial de velocidad de ${download.name}`}
          />
        ) : (
          <p className="detail__chart-empty">Sin actividad todavía</p>
        )}
      </div>

      <dl className="stats">
        <div>
          <dt>Conexiones</dt>
          <dd>{download.connections}</dd>
        </div>
        <div>
          <dt>{download.kind === "torrent" ? "Seeds / peers" : "Tipo"}</dt>
          <dd>
            {download.kind === "torrent"
              ? `${download.seeds} / ${download.peers}`
              : "HTTP por rangos"}
          </dd>
        </div>
        <div>
          <dt>Ratio</dt>
          <dd>{download.kind === "torrent" ? ratio.toFixed(2) : "—"}</dd>
        </div>
        <div>
          <dt>Subido</dt>
          <dd>{download.kind === "torrent" ? formatBytes(download.uploaded) : "—"}</dd>
        </div>
        <div>
          <dt>Categoría</dt>
          <dd>{CATEGORY_LABEL[download.category]}</dd>
        </div>
        <div>
          <dt>Añadida</dt>
          <dd>{formatRelative(download.addedAt)}</dd>
        </div>
        <div className="stats__wide">
          <dt>Destino</dt>
          <dd className="stats__path" title={download.destination}>
            {download.destination}
          </dd>
        </div>
      </dl>

      {download.files.length > 0 && (
        <div className="files">
          <div className="files__head">
            <span>Archivos</span>
            <span>{download.files.length}</span>
          </div>
          <ul className="files__list">
            {download.files.map((file) => {
              const done = file.size > 0 && file.received >= file.size;
              return (
                <li key={file.name} className="files__item">
                  <span className={`files__check${done ? " is-done" : ""}`} aria-hidden="true" />
                  <span className="files__name" title={file.name}>
                    {file.name}
                  </span>
                  <span className="files__size num num--dim">{formatBytes(file.size)}</span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <p className="detail__note">
        Progreso persistido en disco. Se reanuda tras cerrar la aplicación o reiniciar el equipo.
      </p>

      <div className="detail__actions">
        <button type="button" className="btn btn--primary btn--block" onClick={handlePrimary}>
          {primaryIcon}
          {primaryLabel}
        </button>
        <div className="detail__actions-row">
          <button
            type="button"
            className="icon-btn"
            onClick={() => onOpenFolder(download)}
            aria-label="Abrir carpeta de destino"
            title="Abrir carpeta"
          >
            <FolderIcon />
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => onCopyLink(download)}
            aria-label="Copiar el enlace de la descarga"
            title="Copiar enlace"
          >
            <CopyIcon />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--danger"
            onClick={() => onRemove(download)}
            aria-label="Eliminar la descarga de la lista"
            title="Eliminar"
          >
            <TrashIcon />
          </button>
        </div>
      </div>
    </aside>
  );
}
