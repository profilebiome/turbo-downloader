"""Genera los iconos de Turbo Downloader (rojo/blanco) sin dependencias externas."""

from PIL import Image, ImageDraw
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
BUILD = ROOT / "build" / "icons"
PUBLIC.mkdir(parents=True, exist_ok=True)
BUILD.mkdir(parents=True, exist_ok=True)

RED = (225, 29, 46, 255)
RED_DARK = (183, 18, 33, 255)
WHITE = (255, 255, 255, 255)
BG = (10, 10, 12, 255)


def draw(size: int, with_background: bool = False) -> Image.Image:
    scale = 4
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    radius = int(s * 0.22)
    if with_background:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=int(s * 0.22), fill=BG)
        inset = int(s * 0.18)
        d.rounded_rectangle(
            [inset, inset, s - 1 - inset, s - 1 - inset],
            radius=int(radius * 0.7),
            fill=RED,
        )
    else:
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=radius, fill=RED)

    # Rayo blanco (polígono normalizado sobre el cuadrado).
    bolt = [
        (0.575, 0.145),
        (0.315, 0.545),
        (0.470, 0.545),
        (0.425, 0.855),
        (0.700, 0.455),
        (0.530, 0.455),
        (0.615, 0.145),
    ]
    points = [(x * s, y * s) for x, y in bolt]
    d.polygon(points, fill=WHITE)

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    for size in (192, 512):
        draw(size).save(PUBLIC / f"icon-{size}.png")

    draw(512, with_background=True).save(PUBLIC / "icon-maskable-512.png")
    draw(180).save(PUBLIC / "apple-touch-icon.png")
    draw(32).save(PUBLIC / "favicon.png")

    draw(256).save(
        PUBLIC / "favicon.ico",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    draw(256).save(
        BUILD / "installer.ico",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    draw(1024).save(BUILD / "icon-1024.png")
    print("Iconos generados")


if __name__ == "__main__":
    main()
