"""Compila el instalador .exe de Windows (interfaz + motor + Node) sin depender de MSBuild."""

import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
SERVER = ROOT / "server"
INSTALLER = ROOT / "installer"
ASSETS = ROOT / "assets"
BUILD = ROOT / "build" / "installer"
OUT = ROOT / "public" / "downloads"

CSC = Path(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe")
ICON = ASSETS / "installer.ico"
NODE = shutil.which("node")

VERSION = "1.1.0"


def fail(message: str) -> None:
    print(f"ERROR: {message}")
    sys.exit(1)


def compile_cs(output: Path, sources: list[Path], extra: list[str]) -> None:
    command = [str(CSC), "-nologo", "-target:winexe", f"-out:{output}"]
    if ICON.exists():
        command.append(f"-win32icon:{ICON}")
    command.extend(extra)
    command.extend(str(source) for source in sources)
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        print(result.stdout)
        print(result.stderr)
        fail("csc falló")
    print(f"{output.name}: {output.stat().st_size // 1024} kB")


def build_payload(launcher: Path) -> Path:
    payload = BUILD / "app.zip"
    if not DIST.exists():
        fail("falta dist/: ejecuta npm run build")
    if not NODE:
        fail("Node.js no está en el PATH")
    files = [
        (f, f.relative_to(ROOT))
        for f in DIST.rglob("*")
        if f.is_file() and "downloads" not in f.parts
    ]
    files += [(f, f.relative_to(ROOT)) for f in SERVER.rglob("*") if f.is_file()]
    with zipfile.ZipFile(payload, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for src, arc in files:
            zf.write(src, arc)
        zf.write(launcher, "Turbo Downloader.exe")
        zf.write(Path(NODE), Path("node") / "node.exe")
    print(f"app.zip: {payload.stat().st_size / 1024 / 1024:.1f} MB")
    return payload


def main() -> None:
    if not CSC.exists():
        fail("no se encontró csc.exe (compilador de C# de .NET Framework)")
    BUILD.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    launcher = BUILD / "Turbo Downloader.exe"
    compile_cs(launcher, [INSTALLER / "Launcher.cs"], [])

    payload = build_payload(launcher)

    setup = OUT / "TurboDownloader-Setup.exe"
    compile_cs(
        setup,
        [INSTALLER / "Installer.cs"],
        [
            f"-resource:{payload},app.zip",
            "-reference:System.IO.Compression.FileSystem.dll",
        ],
    )
    print(f"Instalador listo: {setup} (v{VERSION})")


if __name__ == "__main__":
    main()
