import type { Download } from "../lib/types";

interface SegmentBarProps {
  download: Download;
  variant?: "row" | "detail";
  /** Fuerza el progreso mostrado (por ejemplo, el ratio de siembra). */
  progress?: number;
}

/**
 * Barra de progreso de una descarga.
 *
 * Una sola pista continua: el relleno siempre representa el porcentaje real
 * (las celdas por conexión se veían como puntos llenos y falseaban la lectura).
 * - Descargando / sembrando: relleno con degradado y barrido luminoso.
 * - En cola: barra indeterminada, porque todavía no hay bytes que mostrar.
 * - En pausa, completada y con error: color de estado, sin animación.
 */
export function SegmentBar({ download, variant = "row", progress }: SegmentBarProps) {
  const total = download.size || 1;
  const ratio = progress ?? Math.min(1, download.received / total);
  const pending = progress === undefined && download.status === "queued";
  const animated =
    download.status === "downloading" ||
    download.status === "seeding" ||
    download.status === "queued";

  return (
    <div
      className={`segbar segbar--${download.status} segbar--${variant}${
        animated ? " segbar--animated" : ""
      }${pending ? " segbar--pending" : ""}`}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      aria-label={`Progreso de ${download.name}`}
    >
      <span className="segbar__cell">
        {pending ? (
          <span className="segbar__pending" aria-hidden="true" />
        ) : (
          <span className="segbar__fill" style={{ width: `${ratio * 100}%` }} />
        )}
      </span>
    </div>
  );
}
