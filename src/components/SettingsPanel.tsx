import { useEffect, useRef } from "react";
import type { EngineSettings } from "../lib/types";
import { formatSpeed } from "../lib/format";
import { HardDriveIcon, MoonIcon, RotateIcon, SunIcon, XIcon } from "./Icons";
import { useFocusTrap } from "../lib/useFocusTrap";
import { apiBase, setApiBase } from "../lib/api";

interface SettingsPanelProps {
  open: boolean;
  settings: EngineSettings;
  onChange: (patch: Partial<EngineSettings>) => void;
  onClose: () => void;
  onReset: () => void;
}

const LIMIT_PRESETS = [0, 10, 25, 50];

export function SettingsPanel({ open, settings, onChange, onClose, onReset }: SettingsPanelProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  useFocusTrap(sheetRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const limitMb = settings.speedLimit / (1024 * 1024);
  const uploadMb = settings.uploadLimit / (1024 * 1024);

  return (
    <div className="overlay overlay--right" onMouseDown={onClose}>
      <div
        ref={sheetRef}
        tabIndex={-1}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="sheet__head">
          <div>
            <h2 id="settings-title" className="dialog__title">
              Ajustes
            </h2>
            <p className="dialog__subtitle">Ancho de banda y cola</p>
          </div>
          <button type="button" className="icon-btn icon-btn--sm" onClick={onClose} aria-label="Cerrar ajustes">
            <XIcon size={17} />
          </button>
        </div>

        <div className="sheet__body">
          <section className="setting">
            <div className="setting__head">
              <div>
                <h3 className="setting__title">Límite de bajada</h3>
                <p className="setting__desc">
                  Velocidad máxima de descarga.
                </p>
              </div>
              <span className="setting__value">
                {settings.turbo
                  ? "Turbo"
                  : settings.speedLimit > 0
                    ? formatSpeed(settings.speedLimit)
                    : "Sin límite"}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(limitMb)}
              onChange={(event) =>
                onChange({ speedLimit: Number(event.target.value) * 1024 * 1024 })
              }
              aria-label="Límite de velocidad de bajada en megabytes por segundo"
              className="range"
              style={{ ["--fill" as string]: `${Math.round(limitMb)}%` }}
            />
            <div className="chips">
              {LIMIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`chip chip--toggle${
                    Math.round(limitMb) === preset ? " is-active" : ""
                  }`}
                  onClick={() => onChange({ speedLimit: preset * 1024 * 1024 })}
                >
                  {preset === 0 ? "Ilimitado" : `${preset} MB/s`}
                </button>
              ))}
            </div>
          </section>

          <section className="setting">
            <div className="setting__head">
              <div>
                <h3 className="setting__title">Límite de subida</h3>
                <p className="setting__desc">
                  Velocidad máxima de subida.
                </p>
              </div>
              <span className="setting__value">
                {settings.turbo
                  ? "Turbo"
                  : settings.uploadLimit > 0
                    ? formatSpeed(settings.uploadLimit)
                    : "Sin límite"}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={50}
              step={1}
              value={Math.round(uploadMb)}
              onChange={(event) =>
                onChange({ uploadLimit: Number(event.target.value) * 1024 * 1024 })
              }
              aria-label="Límite de velocidad de subida en megabytes por segundo"
              className="range"
              style={{ ["--fill" as string]: `${(Math.round(uploadMb) / 50) * 100}%` }}
            />
            <div className="chips">
              {[0, 2, 5, 10].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`chip chip--toggle${
                    Math.round(uploadMb) === preset ? " is-active" : ""
                  }`}
                  onClick={() => onChange({ uploadLimit: preset * 1024 * 1024 })}
                >
                  {preset === 0 ? "Ilimitado" : `${preset} MB/s`}
                </button>
              ))}
            </div>
          </section>

          <section className="setting setting--row">
            <div>
              <h3 className="setting__title">Modo turbo</h3>
              <p className="setting__desc">
                Sin límite de velocidad ni de descargas simultáneas, y 32 conexiones por archivo.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.turbo}
              aria-label="Modo turbo"
              className={`switch${settings.turbo ? " is-on" : ""}`}
              onClick={() => onChange({ turbo: !settings.turbo })}
            >
              <span className="switch__knob" />
            </button>
          </section>

          <section className="setting">
            <div className="setting__head">
              <div>
                <h3 className="setting__title">Sembrar hasta ratio</h3>
                <p className="setting__desc">
                  Subida máxima tras completar un torrent.
                </p>
              </div>
              <span className="setting__value">{settings.seedRatio.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={3}
              step={0.1}
              value={settings.seedRatio}
              onChange={(event) => onChange({ seedRatio: Number(event.target.value) })}
              aria-label="Ratio de siembra objetivo"
              className="range"
              style={{ ["--fill" as string]: `${(settings.seedRatio / 3) * 100}%` }}
            />
          </section>

          <section className="setting setting--row">
            <div>
              <h3 className="setting__title">Notificaciones</h3>
              <p className="setting__desc">Aviso al completar una descarga.</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.notifications}
              aria-label="Notificaciones de descargas completadas"
              className={`switch${settings.notifications ? " is-on" : ""}`}
              onClick={() => onChange({ notifications: !settings.notifications })}
            >
              <span className="switch__knob" />
            </button>
          </section>

          <section className="setting setting--row">
            <div>
              <h3 className="setting__title">Tema</h3>
              <p className="setting__desc">Oscuro o claro.</p>
            </div>
            <div className="segmented segmented--compact" role="group" aria-label="Tema de la interfaz">
              <button
                type="button"
                className={`segmented__item${settings.theme === "dark" ? " is-active" : ""}`}
                aria-pressed={settings.theme === "dark"}
                onClick={() => onChange({ theme: "dark" })}
              >
                <MoonIcon size={15} />
                Oscuro
              </button>
              <button
                type="button"
                className={`segmented__item${settings.theme === "light" ? " is-active" : ""}`}
                aria-pressed={settings.theme === "light"}
                onClick={() => onChange({ theme: "light" })}
              >
                <SunIcon size={15} />
                Claro
              </button>
            </div>
          </section>

          <section className="setting">
            <div className="setting__head">
              <div>
                <h3 className="setting__title">Servidor del motor</h3>
                <p className="setting__desc">
                  En la app Android, apunta al PC donde corre TURBO DOWNLOADER (por ejemplo
                  http://192.168.1.47:5180). En escritorio se deja vacío.
                </p>
              </div>
            </div>
            <div className="field__row" style={{ marginTop: 10 }}>
              <input
                className="input"
                defaultValue={apiBase()}
                placeholder="http://IP-DEL-PC:5180"
                aria-label="Dirección del servidor del motor"
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    setApiBase((event.target as HTMLInputElement).value);
                    window.location.reload();
                  }
                }}
                onChange={(event) => setApiBase(event.target.value)}
              />
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => window.location.reload()}
              >
                Conectar
              </button>
            </div>
          </section>

          <section className="setting">
            <div className="setting__head">
              <div>
                <h3 className="setting__title">Datos de demostración</h3>
                <p className="setting__desc">Restaura la lista de ejemplo.</p>
              </div>
              <button type="button" className="btn btn--ghost btn--sm" onClick={onReset}>
                <RotateIcon size={15} />
                Restablecer
              </button>
            </div>
          </section>

          <p className="sheet__foot">
            <HardDriveIcon size={15} />
            Datos locales. Sin telemetría.
          </p>
        </div>
      </div>
    </div>
  );
}
