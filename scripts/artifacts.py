"""Empaqueta la app + el motor de descargas real para Windows y Linux."""

import os
import shutil
import tarfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
SERVER = ROOT / "server"
HTML = DIST / "TurboDownloader.html"
OUT = ROOT / "public" / "downloads"
OUT.mkdir(parents=True, exist_ok=True)

if not HTML.exists() or not (DIST / "index.html").exists():
    raise SystemExit("Falta el build: npm run build && node scripts/package.mjs")

LEEME_WIN = """Turbo Downloader - Windows
==========================
Incluye la interfaz y el motor de descargas real (Node.js).

Requisitos: Node.js 20 o superior (https://nodejs.org).

1. Descomprime la carpeta completa.
2. Doble clic en "Iniciar Turbo Downloader.bat".
3. Se abre en el navegador en http://127.0.0.1:5180/

Las descargas se guardan en la carpeta "downloads" del paquete. La ventana de
consola que queda abierta ES el motor: si la cierras, se detienen las descargas.

Torrents: no incluidos en esta version (hace falta libtorrent).
"""

LEEME_LINUX = """Turbo Downloader - Linux
========================
Incluye la interfaz y el motor de descargas real (Node.js).

Requisitos: Node.js 20 o superior y un navegador.

Instalacion:
  tar xzf turbo-downloader-linux.tar.gz
  cd turbo-downloader-linux
  ./install.sh

Uso:
  turbo-downloader

Si el servidor no esta en marcha, el lanzador lo arranca y abre el navegador.
Las descargas se guardan en la carpeta "downloads" de la instalacion
(~/.local/share/turbo-downloader/downloads).

Torrents: no incluidos en esta version (hace falta libtorrent).
"""

LAUNCHER_SH = """#!/usr/bin/env sh
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT="${TURBO_PORT:-5180}"

if ! command -v node >/dev/null 2>&1; then
  echo "Turbo Downloader necesita Node.js 20 o superior (https://nodejs.org)." >&2
  exit 1
fi

if ! curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  ( cd "$DIR" && PORT="$PORT" node server/index.mjs >/dev/null 2>&1 & )
  i=0
  while [ $i -lt 30 ]; do
    if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then break; fi
    i=$((i + 1)); sleep 0.2
  done
fi

if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "http://127.0.0.1:$PORT/"
elif command -v sensible-browser >/dev/null 2>&1; then
  sensible-browser "http://127.0.0.1:$PORT/"
else
  printf 'Abre http://127.0.0.1:%s/ en tu navegador\\n' "$PORT"
fi
"""

INSTALL_SH = """#!/usr/bin/env sh
set -eu
HERE="$(cd "$(dirname "$0")" && pwd)"
APP_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/turbo-downloader"
BIN_DIR="$HOME/.local/bin"
APPS_DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"

mkdir -p "$BIN_DIR" "$APPS_DIR"
rm -rf "$APP_DIR"
mkdir -p "$APP_DIR"
cp -R "$HERE/dist" "$APP_DIR/"
cp -R "$HERE/server" "$APP_DIR/"
cp "$HERE/turbo-downloader" "$APP_DIR/"
chmod +x "$APP_DIR/turbo-downloader"
ln -sf "$APP_DIR/turbo-downloader" "$BIN_DIR/turbo-downloader"

cat > "$APPS_DIR/turbo-downloader.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Turbo Downloader
Comment=Gestor de descargas con motor real
Exec=$APP_DIR/turbo-downloader
Icon=$APP_DIR/dist/icon.svg
Terminal=false
Categories=Network;FileTransfer;
DESKTOP

printf 'Instalado en %s\\nEjecuta: turbo-downloader\\n' "$APP_DIR"
"""

START_BAT = """@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Turbo Downloader necesita Node.js 20 o superior: https://nodejs.org
  pause
  exit /b 1
)
start "Turbo Downloader - motor" cmd /c "node server\\index.mjs"
timeout /t 2 >nul
start "" http://127.0.0.1:5180/
endlocal
"""


def copy_app(target: Path) -> None:
    target.mkdir(parents=True, exist_ok=True)
    shutil.copytree(
        DIST,
        target / "dist",
        dirs_exist_ok=True,
        ignore=shutil.ignore_patterns("downloads"),
    )
    shutil.copytree(SERVER, target / "server", dirs_exist_ok=True)


def build_windows() -> Path:
    staging = ROOT / "build" / "win" / "Turbo Downloader"
    if staging.exists():
        shutil.rmtree(staging)
    copy_app(staging)
    (staging / "Iniciar Turbo Downloader.bat").write_text(START_BAT, encoding="utf-8", newline="\r\n")
    (staging / "LEEME.txt").write_text(LEEME_WIN, encoding="utf-8")

    target = OUT / "TurboDownloader-Windows.zip"
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as zf:
        for file in staging.rglob("*"):
            if file.is_file():
                zf.write(file, file.relative_to(staging.parent))
    return target


def build_linux() -> Path:
    staging = ROOT / "build" / "linux" / "turbo-downloader-linux"
    if staging.exists():
        shutil.rmtree(staging)
    copy_app(staging)
    (staging / "turbo-downloader").write_text(LAUNCHER_SH, encoding="utf-8")
    (staging / "install.sh").write_text(INSTALL_SH, encoding="utf-8")
    (staging / "LEEME.txt").write_text(LEEME_LINUX, encoding="utf-8")
    os.chmod(staging / "turbo-downloader", 0o755)
    os.chmod(staging / "install.sh", 0o755)

    target = OUT / "turbo-downloader-linux.tar.gz"
    with tarfile.open(target, "w:gz") as tf:
        tf.add(staging, arcname="turbo-downloader-linux")
    return target


if __name__ == "__main__":
    shutil.copy2(HTML, OUT / "TurboDownloader.html")
    for path in (build_windows(), build_linux()):
        print(f"{path.name}: {path.stat().st_size // 1024} kB")
