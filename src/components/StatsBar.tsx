import { formatBytes, formatSpeed } from "../lib/format";
import { Sparkline } from "./Sparkline";

interface StatsBarProps {
  downSpeed: number;
  upSpeed: number;
  activeCount: number;
  queuedCount: number;
  completedCount: number;
  completedBytes: number;
  seedingCount: number;
  uploadLimit: number;
  history: number[];
  uploadHistory: number[];
  statusCounts: Record<string, number>;
}

function splitSpeed(value: number): { value: string; unit: string } {
  const text = formatSpeed(value);
  if (text === "—") return { value: "0", unit: "B/s" };
  const [amount, unit] = text.split(" ");
  return { value: amount ?? "0", unit: unit ?? "B/s" };
}

export function StatsBar({
  downSpeed,
  upSpeed,
  activeCount,
  queuedCount,
  completedCount,
  completedBytes,
  seedingCount,
  uploadLimit,
  history,
  uploadHistory,
  statusCounts,
}: StatsBarProps) {
  const down = splitSpeed(downSpeed);
  const up = splitSpeed(upSpeed);

  return (
    <section className="statsbar" aria-label="Resumen de actividad">
      <article className="kpi kpi--accent">
        <div className="kpi__head">
          <span className="kpi__label">Bajada</span>
          <span className="kpi__hint">{activeCount} activas</span>
        </div>
        <div className="kpi__value">
          {down.value}
          <span className="kpi__unit">{down.unit}</span>
        </div>
        <Sparkline
          values={history}
          height={30}
          className="kpi__chart"
          label="Velocidad de bajada reciente"
        />
      </article>

      <article className="kpi">
        <div className="kpi__head">
          <span className="kpi__label">Subida</span>
          <span className="kpi__hint">
            {seedingCount} sembrando
          </span>
        </div>
        <div className="kpi__value">
          {up.value}
          <span className="kpi__unit">{up.unit}</span>
        </div>
        <Sparkline
          values={uploadHistory}
          height={30}
          color="var(--cyan)"
          className="kpi__chart"
          label="Velocidad de subida reciente"
        />
        <div className="kpi__hint">
          {uploadLimit > 0 ? `Límite ${formatSpeed(uploadLimit)}` : "Sin límite de subida"}
        </div>
      </article>

      <article className="kpi">
        <div className="kpi__head">
          <span className="kpi__label">Activas</span>
          <span className="kpi__hint">{queuedCount} en cola</span>
        </div>
        <div className="kpi__value">{activeCount}</div>
        <div className="kpi__hint">Sin límite de simultáneas</div>
      </article>

      <article className="kpi">
        <div className="kpi__head">
          <span className="kpi__label">Completadas</span>
          <span className="kpi__hint">{formatBytes(completedBytes)}</span>
        </div>
        <div className="kpi__value">{completedCount}</div>
        <div className="kpi__stack" aria-hidden="true">
          {(["downloading", "seeding", "paused", "queued", "error", "completed"] as const).map(
            (status) => (
              <span
                key={status}
                className={`kpi__stack-part kpi__stack-part--${status}`}
                style={{ flexGrow: statusCounts[status] ?? 0 }}
              />
            ),
          )}
        </div>
        <div className="kpi__hint">
          {statusCounts.downloading ?? 0} activas · {statusCounts.paused ?? 0} en pausa
        </div>
      </article>
    </section>
  );
}
