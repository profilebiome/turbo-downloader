"""Genera la página pública para GitHub Pages (docs/) con enlaces al release."""

import hashlib
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
DOCS = ROOT / "docs"
FILES = ROOT / "artifacts"
RELEASE = "https://github.com/profilebiome/turbo-downloader/releases/latest/download"


def info(name: str) -> tuple[str, str]:
    path = FILES / name
    if not path.exists():
        return "—", "—"
    data = path.read_bytes()
    size = (
        f"{len(data) / (1024 * 1024):.1f} MB"
        if len(data) > 1024 * 1024
        else f"{len(data) // 1024} kB"
    )
    digest = hashlib.sha256(data).hexdigest()
    return size, f"{digest[:16]}…{digest[-8:]}"


def main() -> None:
    DOCS.mkdir(exist_ok=True)
    template = (SITE / "template.html").read_text(encoding="utf-8")
    exe_size, exe_sha = info("TurboDownloader-Setup.exe")
    lin_size, lin_sha = info("turbo-downloader-linux.tar.gz")
    apk_size, apk_sha = info("TurboDownloader.apk")
    version = json.loads((ROOT / "version.json").read_text(encoding="utf-8"))["version"]

    html = (
        template.replace("{{EXE_SIZE}}", exe_size)
        .replace("{{EXE_SHA}}", exe_sha)
        .replace("{{LINUX_SIZE}}", lin_size)
        .replace("{{LINUX_SHA}}", lin_sha)
        .replace("{{APK_SIZE}}", apk_size)
        .replace("{{APK_SHA}}", apk_sha)
        .replace("{{VERSION}}", version)
        .replace("{{DATE}}", "2026")
    )
    # Enlaces absolutos al release; la app no puede abrirse desde Pages (necesita el motor local).
    html = html.replace('href="/files/', f'href="{RELEASE}/')
    html = html.replace('href="/app/"', 'href="#requisitos"')
    html = html.replace('src="/icon-192.png"', 'src="icon-192.png"')
    html = html.replace('href="/icon-192.png"', 'href="icon-192.png"')
    html = html.replace('href="/favicon.ico"', 'href="favicon.ico"')
    html = html.replace('href="/apple-touch-icon.png"', 'href="apple-touch-icon.png"')
    html = html.replace('src="/app-shot.png"', 'src="app-shot.png"')
    html = html.replace(
        "El túnel solo expone la página y los archivos, nunca la API del motor.",
        "Página estática servida por GitHub Pages.",
    )
    (DOCS / "index.html").write_text(html, encoding="utf-8")

    for name in ("icon-192.png", "favicon.ico", "apple-touch-icon.png"):
        src = SITE / name
        if src.exists():
            shutil.copy2(src, DOCS / name)
    shot = SITE / "app-shot.png"
    if shot.exists():
        shutil.copy2(shot, DOCS / "app-shot.png")
    shutil.copy2(ROOT / "version.json", DOCS / "version.json")
    (DOCS / ".nojekyll").write_text("", encoding="utf-8")

    print("docs/index.html generado")


if __name__ == "__main__":
    main()
