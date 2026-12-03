import type { RefObject } from "react";
import { formatSpeed } from "../lib/format";
import {
  BoltIcon,
  MenuIcon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  SlidersIcon,
  SunIcon,
} from "./Icons";

interface HeaderProps {
  limit: number;
  turbo: boolean;
  onToggleTurbo: () => void;
  theme: "dark" | "light";
  query: string;
  searchOpen: boolean;
  searchRef: RefObject<HTMLInputElement | null>;
  onToggleSearch: () => void;
  onQuery: (value: string) => void;
  onAdd: () => void;
  onSettings: () => void;
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
}

export function Header({
  limit,
  turbo,
  onToggleTurbo,
  theme,
  query,
  searchOpen,
  searchRef,
  onToggleSearch,
  onQuery,
  onAdd,
  onSettings,
  onToggleTheme,
  onToggleSidebar,
}: HeaderProps) {
  return (
    <header className="topbar">
      <button
        type="button"
        className="icon-btn topbar__menu"
        onClick={onToggleSidebar}
        aria-label="Mostrar u ocultar panel lateral"
      >
        <MenuIcon />
      </button>

      <div className="brand">
        <span className="brand__mark" aria-hidden="true">
          <BoltIcon size={17} />
        </span>
        <span className="brand__text">
          TURBO<span className="brand__dim">DOWNLOADER</span>
        </span>
      </div>

      <div className={`topbar__search${searchOpen ? " is-open" : ""}`}>
        <SearchIcon size={16} />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Buscar…"
          aria-label="Buscar descargas"
        />
        <kbd aria-hidden="true">Ctrl K</kbd>
      </div>

      <div className="topbar__actions">
        <button
          type="button"
          className="icon-btn topbar__search-toggle"
          onClick={onToggleSearch}
          aria-label="Buscar descargas"
          aria-expanded={searchOpen}
          title="Buscar"
        >
          <SearchIcon />
        </button>
        <button
          type="button"
          className={`chip chip--turbo${turbo ? " is-active" : ""}`}
          onClick={onToggleTurbo}
          aria-pressed={turbo}
          title="Modo turbo: sin límites y 32 conexiones por descarga"
        >
          <BoltIcon size={14} />
          Turbo
        </button>
        <button
          type="button"
          className="chip chip--limit"
          onClick={onSettings}
          title="Límite de velocidad"
        >
          <SlidersIcon size={14} />
          {turbo || limit === 0 ? "Sin límite" : `Límite ${formatSpeed(limit)}`}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
          title={theme === "dark" ? "Tema claro" : "Tema oscuro"}
        >
          {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onSettings}
          aria-label="Abrir ajustes"
          title="Ajustes"
        >
          <SettingsIcon />
        </button>
        <button
          type="button"
          className="btn btn--primary"
          onClick={onAdd}
          aria-label="Nueva descarga"
        >
          <PlusIcon size={17} />
          <span className="btn__label">Nueva descarga</span>
        </button>
      </div>
    </header>
  );
}
