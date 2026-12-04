import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDownloadEngine } from "./lib/engine";
import { CATEGORY_LABEL, type CategoryId, type Download, type DownloadStatus, type Filter } from "./lib/types";
import { Header } from "./components/Header";
import { Sidebar } from "./components/Sidebar";
import { DownloadList, type SortKey } from "./components/DownloadList";
import { DetailPanel } from "./components/DetailPanel";
import { AddDialog } from "./components/AddDialog";
import { SettingsPanel } from "./components/SettingsPanel";
import { Toasts, type ToastItem } from "./components/Toasts";
import { StatsBar } from "./components/StatsBar";
import { checkForUpdate, installUpdate, type AvailableUpdate } from "./lib/update";

const FILTER_LABEL: Record<Exclude<Filter, `category:${string}`>, string> = {
  all: "Descargas",
  downloading: "Descargando",
  queued: "En cola",
  paused: "En pausa",
  seeding: "Sembrando",
  completed: "Completadas",
  error: "Con error",
};

function labelFor(filter: Filter): string {
  if (filter.startsWith("category:")) {
    const id = filter.slice("category:".length) as CategoryId;
    return CATEGORY_LABEL[id];
  }
  return FILTER_LABEL[filter as keyof typeof FILTER_LABEL];
}

export default function App() {
  const engine = useDownloadEngine();
  const {
    downloads,
    settings,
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
  } = engine;

  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [update, setUpdate] = useState<AvailableUpdate | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const toastId = useRef(1);
  const timers = useRef<Set<number>>(new Set());
  const previousStatus = useRef<Map<string, DownloadStatus>>(new Map());
  const didAutoSelect = useRef(false);

  const modalOpen = addOpen || settingsOpen;

  useEffect(() => {
    void checkForUpdate().then(setUpdate);
  }, []);

  const pushToast = useCallback((toast: Omit<ToastItem, "id">) => {
    const id = toastId.current++;
    setToasts((current) => [...current.slice(-3), { ...toast, id }]);
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id));
      timers.current.delete(timer);
    }, 4800);
    timers.current.add(timer);
  }, []);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  // Selección inicial: el torrent activo, para que el panel muestre información real.
  useEffect(() => {
    if (didAutoSelect.current) return;
    didAutoSelect.current = true;
    const preferred =
      downloads.find((d) => d.kind === "torrent" && d.status === "downloading") ??
      downloads.find((d) => d.status === "downloading") ??
      downloads[0];
    if (preferred) setSelectedId(preferred.id);
  }, [downloads]);

  // Aviso cuando una descarga termina.
  useEffect(() => {
    const map = previousStatus.current;
    for (const download of downloads) {
      const before = map.get(download.id);
      if (before && before !== "completed" && download.status === "completed") {
        if (settings.notifications) {
          pushToast({ tone: "success", title: "Descarga completada", text: download.name });
        }
      }
      map.set(download.id, download.status);
    }
    for (const id of [...map.keys()]) {
      if (!downloads.some((download) => download.id === id)) map.delete(id);
    }
  }, [downloads, settings.notifications, pushToast]);

  const selected = useMemo(
    () => downloads.find((download) => download.id === selectedId) ?? null,
    [downloads, selectedId],
  );

  const downSpeed = downloads.reduce(
    (total, download) => total + (download.status === "downloading" ? download.speed : 0),
    0,
  );
  const upSpeed = downloads.reduce((total, download) => total + download.uploadSpeed, 0);
  const activeCount = downloads.filter((download) => download.status === "downloading").length;
  const queuedCount = downloads.filter((download) => download.status === "queued").length;
  const hasCompleted = downloads.some((download) => download.status === "completed");
  const completedDownloads = downloads.filter((download) => download.status === "completed");
  const seedingCount = downloads.filter((download) => download.status === "seeding").length;
  const completedBytes = completedDownloads.reduce((total, download) => total + download.size, 0);

  const aggregateHistory = useMemo(() => {
    const length = 48;
    const totals = new Array<number>(length).fill(0);
    for (const download of downloads) {
      if (download.status !== "downloading") continue;
      const slice = download.history.slice(-length);
      const offset = length - slice.length;
      slice.forEach((value, index) => {
        totals[offset + index] = (totals[offset + index] ?? 0) + value;
      });
    }
    return totals;
  }, [downloads]);

  const aggregateUploadHistory = useMemo(() => {
    const length = 48;
    const totals = new Array<number>(length).fill(0);
    for (const download of downloads) {
      if (download.status !== "seeding") continue;
      const slice = download.history.slice(-length);
      const offset = length - slice.length;
      slice.forEach((value, index) => {
        totals[offset + index] = (totals[offset + index] ?? 0) + value;
      });
    }
    return totals;
  }, [downloads]);

  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = {
      downloading: 0,
      queued: 0,
      paused: 0,
      seeding: 0,
      completed: 0,
      error: 0,
    };
    for (const download of downloads) {
      counts[download.status] = (counts[download.status] ?? 0) + 1;
    }
    return counts;
  }, [downloads]);

  const visible = useMemo(() => {
    let list: Download[] = downloads;
    if (filter !== "all") {
      if (filter.startsWith("category:")) {
        const category = filter.slice("category:".length);
        list = list.filter((download) => download.category === category);
      } else {
        list = list.filter((download) => download.status === filter);
      }
    }
    const term = query.trim().toLowerCase();
    if (term) {
      list = list.filter((download) =>
        `${download.name} ${download.url} ${download.destination}`.toLowerCase().includes(term),
      );
    }
    const sorted = [...list];
    switch (sort) {
      case "name":
        sorted.sort((a, b) => a.name.localeCompare(b.name, "es"));
        break;
      case "size":
        sorted.sort((a, b) => b.size - a.size);
        break;
      case "progress":
        sorted.sort((a, b) => b.received / b.size - a.received / a.size);
        break;
      case "speed":
        sorted.sort((a, b) => b.speed - a.speed);
        break;
      default:
        sorted.sort((a, b) => b.addedAt - a.addedAt);
    }
    return sorted;
  }, [downloads, filter, query, sort]);

  const handleAdd = useCallback(
    async (input: Parameters<typeof add>[0]) => {
      try {
        const created = await add(input);
        pushToast({ tone: "info", title: "Añadida a la cola", text: created.name });
      } catch (error) {
        pushToast({
          tone: "error",
          title: "No se pudo añadir",
          text: error instanceof Error ? error.message : "Error desconocido",
        });
      }
    },
    [add, pushToast],
  );

  const handleRemove = useCallback(
    (download: Download) => {
      remove(download.id);
      setSelectedId((current) => (current === download.id ? null : current));
      pushToast({
        tone: "info",
        title: "Descarga eliminada",
        text: `${download.name} · el archivo no se borra`,
      });
    },
    [remove, pushToast],
  );

  const handleOpenFolder = useCallback(
    (download: Download) => {
      pushToast({ tone: "info", title: "Carpeta de destino", text: download.destination });
    },
    [pushToast],
  );

  const handleCopyLink = useCallback(
    async (download: Download) => {
      try {
        await navigator.clipboard.writeText(download.url);
        pushToast({ tone: "success", title: "Enlace copiado", text: download.name });
      } catch {
        pushToast({
          tone: "error",
          title: "No se pudo copiar",
          text: "Selecciona el enlace en el panel y cópialo con Ctrl+C.",
        });
      }
    },
    [pushToast],
  );

  const handleFilter = useCallback((next: Filter) => {
    setFilter(next);
    setSelectedId(null);
  }, []);

  const handleSelect = useCallback((id: string) => setSelectedId(id), []);
  const handlePauseAll = useCallback(() => {
    pauseAll();
    pushToast({ tone: "info", title: "Cola en pausa" });
  }, [pauseAll, pushToast]);
  const handleResumeAll = useCallback(() => {
    resumeAll();
    pushToast({ tone: "info", title: "Cola reanudada" });
  }, [resumeAll, pushToast]);
  const handleClearCompleted = useCallback(() => {
    clearCompleted();
    pushToast({ tone: "info", title: "Completadas eliminadas" });
  }, [clearCompleted, pushToast]);
  const handleReset = useCallback(() => {
    resetDemo();
    setSelectedId(null);
    pushToast({ tone: "info", title: "Datos restablecidos" });
  }, [resetDemo, pushToast]);

  const toggleSelected = useCallback(() => {
    if (!selected) return;
    if (selected.status === "downloading" || selected.status === "seeding" || selected.status === "queued") {
      pause(selected.id);
    } else if (selected.status === "paused" || selected.status === "error") {
      resume(selected.id);
    }
  }, [selected, pause, resume]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;

      if (event.key === "Escape") {
        setSidebarOpen(false);
        setSearchOpen(false);
        return;
      }
      // Con un diálogo abierto, el fondo no responde a atajos.
      if (modalOpen) return;

      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        searchRef.current?.focus();
        return;
      }
      if (mod && event.key.toLowerCase() === "n") {
        event.preventDefault();
        setAddOpen(true);
        return;
      }

      const typing =
        !!target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);
      // Espacio y Supr solo actúan sobre la selección, nunca secuestran un control enfocado.
      const interactive = !!target?.closest(
        'button, a, [role="button"], [role="tab"], [role="switch"], input, select, textarea, [contenteditable="true"]',
      );
      if (typing || interactive) return;

      if (event.key === " " && selected) {
        event.preventDefault();
        toggleSelected();
      }
      if (event.key === "Delete" && selected) {
        event.preventDefault();
        handleRemove(selected);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen, selected, toggleSelected, handleRemove]);

  return (
    <div className={`app${selected ? " has-detail" : ""}${sidebarOpen ? " sidebar-open" : ""}`}>
      {update && (
        <div className="update-bar" role="status">
          <span>
            Nueva versión v{update.version} disponible · descargas más rápidas y correcciones
          </span>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => {
              void installUpdate(update.url)
                .then(() => pushToast({ tone: "info", title: "Descargando actualización" }))
                .catch(() =>
                  pushToast({
                    tone: "error",
                    title: "No se pudo actualizar",
                    text: "Comprueba la conexión e inténtalo de nuevo.",
                  }),
                );
            }}
          >
            Actualizar
          </button>
        </div>
      )}
      <div className="app__chrome" inert={modalOpen || undefined}>
        <Header
          limit={settings.speedLimit}
          turbo={settings.turbo}
          onToggleTurbo={() => updateSettings({ turbo: !settings.turbo })}
          theme={settings.theme}
          query={query}
          searchRef={searchRef}
          searchOpen={searchOpen}
          onToggleSearch={() => {
            setSearchOpen((open) => !open);
            window.setTimeout(() => searchRef.current?.focus(), 30);
          }}
          onQuery={setQuery}
          onAdd={() => setAddOpen(true)}
          onSettings={() => setSettingsOpen(true)}
          onToggleTheme={() =>
            updateSettings({ theme: settings.theme === "dark" ? "light" : "dark" })
          }
          onToggleSidebar={() => setSidebarOpen((open) => !open)}
        />

        <div className="workspace">
          <Sidebar
            mode={engine.mode}
            downloads={downloads}
            filter={filter}
            open={sidebarOpen}
            onFilter={handleFilter}
            onClose={() => setSidebarOpen(false)}
          />
          <button
            type="button"
            className="scrim scrim--sidebar"
            aria-label="Cerrar el panel lateral"
            onClick={() => setSidebarOpen(false)}
          />

          <DownloadList
            stats={
              <StatsBar
                downSpeed={downSpeed}
                upSpeed={upSpeed}
                activeCount={activeCount}
                queuedCount={queuedCount}
                completedCount={completedDownloads.length}
                completedBytes={completedBytes}
                seedingCount={seedingCount}
                uploadLimit={settings.uploadLimit}
                history={aggregateHistory}
                uploadHistory={aggregateUploadHistory}
                statusCounts={statusCounts}
              />
            }
            downloads={visible}
            selectedId={selectedId}
            filterLabel={labelFor(filter)}
            query={query}
            sort={sort}
            hasCompleted={hasCompleted}
            onSort={setSort}
            onSelect={handleSelect}
            onPause={pause}
            onResume={resume}
            onRetry={retry}
            onRemove={handleRemove}
            onOpenFolder={handleOpenFolder}
            onPauseAll={handlePauseAll}
            onResumeAll={handleResumeAll}
            onClearCompleted={handleClearCompleted}
            onAdd={() => setAddOpen(true)}
            onClearSearch={() => setQuery("")}
          />

          {selected && (
            <button
              type="button"
              className="scrim scrim--detail"
              aria-label="Cerrar el detalle"
              onClick={() => setSelectedId(null)}
            />
          )}
          <DetailPanel
            download={selected}
            seedRatio={settings.seedRatio}
            onClose={() => setSelectedId(null)}
            onPause={pause}
            onResume={resume}
            onRetry={retry}
            onRemove={handleRemove}
            onOpenFolder={handleOpenFolder}
            onCopyLink={handleCopyLink}
          />
        </div>
      </div>

      <AddDialog
        open={addOpen}
        turbo={settings.turbo}
        realBackend={engine.mode === "real" || engine.mode === "native"}
        onClose={() => setAddOpen(false)}
        onAdd={handleAdd}
      />
      <SettingsPanel
        open={settingsOpen}
        settings={settings}
        onChange={updateSettings}
        onClose={() => setSettingsOpen(false)}
        onReset={handleReset}
      />
      <Toasts
        items={toasts}
        onDismiss={(id) => setToasts((current) => current.filter((item) => item.id !== id))}
      />
    </div>
  );
}
