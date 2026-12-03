import { useEffect, useId, useRef, useState } from "react";
import { DEFAULT_DESTINATION } from "../lib/seed";
import type { NewDownloadInput } from "../lib/engine";
import { CATEGORIES, type CategoryId, type Priority } from "../lib/types";
import { GlobeIcon, LinkIcon, MagnetIcon, PlusIcon, XIcon } from "./Icons";
import { useFocusTrap } from "../lib/useFocusTrap";

interface AddDialogProps {
  open: boolean;
  turbo: boolean;
  realBackend?: boolean;
  onClose: () => void;
  onAdd: (input: NewDownloadInput) => void;
}

type Tab = "link" | "torrent";

export function AddDialog({ open, turbo, realBackend = false, onClose, onAdd }: AddDialogProps) {
  const [tab, setTab] = useState<Tab>("link");
  const [url, setUrl] = useState("");
  const [magnet, setMagnet] = useState("");
  const [torrentName, setTorrentName] = useState("");
  const [destination, setDestination] = useState(DEFAULT_DESTINATION);
  const [category, setCategory] = useState<CategoryId>("other");
  const [priority, setPriority] = useState<Priority>("normal");
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(timer);
  }, [open, tab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const reset = () => {
    setUrl("");
    setMagnet("");
    setTorrentName("");
    setError(null);
    setPriority("normal");
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (tab === "link") {
      const value = url.trim();
      if (!value) {
        setError("Introduce una URL.");
        return;
      }
      try {
        const parsed = new URL(value);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error("protocolo");
        }
      } catch {
        setError("URL no válida: debe empezar por http:// o https://.");
        return;
      }
      onAdd({ url: value, kind: "http", destination, category, priority });
    } else {
      const value = magnet.trim();
      if (!value && !torrentName) {
        setError("Introduce un magnet o selecciona un .torrent.");
        return;
      }
      if (value && !value.startsWith("magnet:?")) {
        setError("El enlace debe empezar por magnet:?.");
        return;
      }
      onAdd({
        url: value || `file:///${torrentName}`,
        kind: "torrent",
        name: torrentName || undefined,
        destination,
        category,
        priority,
      });
    }
    reset();
    onClose();
  };

  const acceptFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".torrent")) {
      setError("Formato no admitido: solo .torrent.");
      return;
    }
    setTorrentName(file.name);
    setMagnet("");
    setError(null);
  };

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (tab === "link") setUrl(text);
      else setMagnet(text);
      setError(null);
    } catch {
      setError("Sin permiso de portapapeles. Usa Ctrl+V.");
    }
  };

  return (
    <div className="overlay" onMouseDown={onClose}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="dialog__head">
          <div>
            <h2 id={titleId} className="dialog__title">
              Nueva descarga
            </h2>
            <p className="dialog__subtitle">
              {realBackend
                ? `${turbo ? 8 : 4} conexiones reales por archivo · escritura en disco`
                : `${turbo ? 32 : 16} conexiones por archivo · reanudación automática`}
            </p>
          </div>
          <button type="button" className="icon-btn icon-btn--sm" onClick={onClose} aria-label="Cerrar">
            <XIcon size={17} />
          </button>
        </div>

        <div className="tabs" role="tablist" aria-label="Tipo de descarga">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "link"}
            className={`tab${tab === "link" ? " is-active" : ""}`}
            onClick={() => {
              setTab("link");
              setError(null);
            }}
          >
            <GlobeIcon size={16} />
            Enlace directo
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "torrent"}
            className={`tab${tab === "torrent" ? " is-active" : ""}`}
            onClick={() => {
              if (realBackend) {
                setError("Los torrents necesitan el motor BitTorrent, aún no integrado.");
                return;
              }
              setTab("torrent");
              setError(null);
            }}
            aria-disabled={realBackend}
          >
            <MagnetIcon size={16} />
            Torrent o magnet
            {realBackend && <span className="tab__badge">No disponible</span>}
          </button>
        </div>

        <form className="dialog__form" onSubmit={handleSubmit}>
          {tab === "link" ? (
            <div className="field">
              <label className="field__label" htmlFor="dl-url">
                URL
              </label>
              <div className="field__row">
                <span className="field__icon" aria-hidden="true">
                  <LinkIcon size={16} />
                </span>
                <input
                  id="dl-url"
                  ref={inputRef}
                  type="url"
                  inputMode="url"
                  className="input"
                  placeholder="https://…/archivo.zip"
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    setError(null);
                  }}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "dl-error" : undefined}
                />
                <button type="button" className="btn btn--ghost btn--sm" onClick={paste}>
                  Pegar
                </button>
              </div>
              {error && (
                <p className="field__error" id="dl-error" role="alert">
                  {error}
                </p>
              )}
            </div>
          ) : (
            <>
              <div className="field">
                <label className="field__label" htmlFor="dl-magnet">
                  Enlace magnet
                </label>
                <div className="field__row">
                  <span className="field__icon" aria-hidden="true">
                    <MagnetIcon size={16} />
                  </span>
                  <input
                    id="dl-magnet"
                    ref={inputRef}
                    type="text"
                    className="input"
                    placeholder="magnet:?xt=urn:btih:…"
                    value={magnet}
                    onChange={(event) => {
                      setMagnet(event.target.value);
                      setTorrentName("");
                      setError(null);
                    }}
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? "dl-error" : undefined}
                  />
                  <button type="button" className="btn btn--ghost btn--sm" onClick={paste}>
                    Pegar
                  </button>
                </div>
                {error && (
                  <p className="field__error" id="dl-error" role="alert">
                    {error}
                  </p>
                )}
              </div>

              <label
                className={`dropzone${dragging ? " is-dragging" : ""}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(event) => {
                  event.preventDefault();
                  setDragging(false);
                  acceptFile(event.dataTransfer.files?.[0]);
                }}
              >
                <input
                  type="file"
                  accept=".torrent"
                  className="sr-only"
                  onChange={(event) => acceptFile(event.target.files?.[0])}
                />
                <span className="dropzone__title">
                  {torrentName || "Arrastra un .torrent o haz clic"}
                </span>
                <span className="dropzone__hint">
                  {torrentName ? "Archivo seleccionado" : "Solo archivos .torrent"}
                </span>
              </label>
            </>
          )}

          <div className="field-grid">
            <div className="field">
              <label className="field__label" htmlFor="dl-dest">
                Destino
              </label>
              <input
                id="dl-dest"
                className="input"
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
                spellCheck={false}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor="dl-cat">
                Categoría
              </label>
              <select
                id="dl-cat"
                className="input input--select"
                value={category}
                onChange={(event) => setCategory(event.target.value as CategoryId)}
              >
                {CATEGORIES.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field">
            <span className="field__label" id="dl-priority-label">
              Prioridad
            </span>
            <div className="segmented" role="group" aria-labelledby="dl-priority-label">
              {(["alta", "normal", "baja"] as Priority[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`segmented__item${priority === value ? " is-active" : ""}`}
                  aria-pressed={priority === value}
                  onClick={() => setPriority(value)}
                >
                  {value === "alta" ? "Alta" : value === "normal" ? "Normal" : "Baja"}
                </button>
              ))}
            </div>
          </div>

          <div className="dialog__foot">
            <span className="dialog__hint">Ctrl+V pegar · Esc cerrar</span>
            <div className="dialog__foot-actions">
              <button type="button" className="btn btn--ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn btn--primary">
                <PlusIcon size={16} />
                Añadir
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
