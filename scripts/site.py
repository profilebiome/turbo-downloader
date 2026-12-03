"""Genera la página de descarga (roja y blanca) con tamaños y SHA-256 reales."""

import hashlib
import shutil
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
FILES = ROOT / "artifacts"
SHOTS = ROOT / ".thinkrail" / "shots"


def info(name: str) -> tuple[str, str]:
    path = FILES / name
    if not path.exists():
        return "—", "—"
    data = path.read_bytes()
    size = f"{len(data) / (1024 * 1024):.1f} MB" if len(data) > 1024 * 1024 else f"{len(data) // 1024} kB"
    digest = hashlib.sha256(data).hexdigest()
    return size, f"{digest[:16]}…{digest[-8:]}"


def main() -> None:
    template = (SITE / "template.html").read_text(encoding="utf-8")
    exe_size, exe_sha = info("TurboDownloader-Setup.exe")
    lin_size, lin_sha = info("turbo-downloader-linux.tar.gz")
    apk_size, apk_sha = info("TurboDownloader.apk")

    html = (
        template.replace("{{EXE_SIZE}}", exe_size)
        .replace("{{EXE_SHA}}", exe_sha)
        .replace("{{LINUX_SIZE}}", lin_size)
        .replace("{{LINUX_SHA}}", lin_sha)
        .replace("{{APK_SIZE}}", apk_size)
        .replace("{{APK_SHA}}", apk_sha)
        .replace("{{DATE}}", date.today().isoformat())
    )
    (SITE / "index.html").write_text(html, encoding="utf-8")

    for icon in ("icon-192.png", "favicon.ico", "apple-touch-icon.png"):
        src = ROOT / "public" / icon
        if src.exists():
            shutil.copy2(src, SITE / icon)

    version = ROOT / "version.json"
    if version.exists():
        shutil.copy2(version, SITE / "version.json")

    shot = SHOTS / "01-inicio.png"
    if shot.exists():
        shutil.copy2(shot, SITE / "app-shot.png")

    print("site/index.html generado")


if __name__ == "__main__":
    main()
