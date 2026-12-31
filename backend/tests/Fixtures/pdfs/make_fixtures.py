"""Generate the PDF fixtures used by the resume tests.

Usage: python make_fixtures.py <output-dir>

The person and employers are invented. Dates are fixed, so running this again
with the same library versions produces the same files, except locked.pdf: pypdf
gives it a new random id each time.
"""

import io
import os
import random
import sys
from datetime import datetime, timezone
from pathlib import Path

# fontTools stamps embedded fonts with the current time unless this is set.
os.environ["SOURCE_DATE_EPOCH"] = "1767225600"

from fpdf import FPDF
from PIL import Image, ImageChops, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter

FONTS = Path("C:/Windows/Fonts")
LATIN_FONT = FONTS / "arial.ttf"  # Arial: accented Latin
CHINESE_FONT = FONTS / "msyh.ttc"  # Microsoft YaHei: Chinese

CREATED = datetime(2026, 1, 1, tzinfo=timezone.utc)

LATIN_LINES = [
    "Nurul Aisyah Rahmán",
    "Backend Developer, Kuala Lumpur",
    "Experience",
    "Platypus Cloud Platform, Software Engineer, 2023 to 2025",
    "Built and maintained REST APIs in PHP and Laravel for 40 internal teams.",
    "Moved nightly reports to a queue, cutting the run from 3 hours to 20 minutes.",
    "Wrote feature tests with Pest and reviewed pull requests every day.",
    "Education",
    "Bachelor of Computer Science, 2019 to 2023",
    "Skills: PHP, Laravel, PostgreSQL, Redis, Docker, TypeScript, React",
]
CHINESE_LINE = "中文 简历"


def new_pdf() -> FPDF:
    pdf = FPDF(format="A4")
    pdf.set_creation_date(CREATED)
    pdf.add_page()
    return pdf


def add_resume_text(pdf: FPDF) -> None:
    pdf.add_font("latin", fname=LATIN_FONT)
    pdf.add_font("chinese", fname=CHINESE_FONT)
    pdf.set_font("latin", size=12)
    for line in LATIN_LINES:
        pdf.cell(0, 9, line, new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("chinese", size=12)
    pdf.cell(0, 9, CHINESE_LINE, new_x="LMARGIN", new_y="NEXT")


def make_normal(path: Path) -> None:
    pdf = new_pdf()
    add_resume_text(pdf)
    pdf.output(str(path))


def make_scanned(path: Path) -> None:
    """A page that looks like a resume but holds only a picture of one."""
    page = Image.new("L", (1240, 1754), 255)  # A4 at 150 dpi
    draw = ImageDraw.Draw(page)
    font = ImageFont.truetype(str(LATIN_FONT), 26)
    for number, line in enumerate(LATIN_LINES):
        draw.text((120, 120 + number * 60), line, font=font, fill=0)
    png = io.BytesIO()
    page.save(png, format="PNG", dpi=(150, 150))
    png.seek(0)

    pdf = new_pdf()
    pdf.image(png, x=0, y=0, w=210, h=297)
    pdf.output(str(path))


def make_locked(source: Path, path: Path) -> None:
    writer = PdfWriter(clone_from=PdfReader(source))
    # RC4 rather than AES: AES uses random bytes, so its output changes every run.
    writer.encrypt(user_password="secret", algorithm="RC4-128")
    writer.write(path)


def make_damaged(source: Path, path: Path) -> None:
    content = source.read_bytes()
    path.write_bytes(content[: len(content) * 60 // 100])


def light_noise(size: tuple[int, int], seed: int) -> Image.Image:
    """Each pixel is 0 or 1. Real photos and scans have noise, and it limits how well they compress."""
    pixels = random.Random(seed).randbytes(size[0] * size[1])
    return Image.frombytes("L", size, pixels.translate(bytes(b & 1 for b in range(256))))


def as_png(image: Image.Image) -> io.BytesIO:
    """PNG, because a PDF stores it Flate-compressed, which the parser has to expand. A JPEG it wouldn't."""
    png = io.BytesIO()
    image.save(png, format="PNG", compress_level=1)
    png.seek(0)
    return png


def make_photo_resume(path: Path) -> None:
    """A normal resume with a large colour photo: small as a file, about 21 MB once expanded."""
    size = (2400, 3000)
    noise = light_noise(size, seed=1)
    shade = Image.linear_gradient("L").resize(size)
    channels = [shade.point([v * scale // 255 for v in range(256)]) for scale in (220, 180, 150)]
    photo = Image.merge("RGB", [ImageChops.add(channel, noise) for channel in channels])

    pdf = new_pdf()
    add_resume_text(pdf)
    pdf.image(as_png(photo), x=150, y=120, w=40, h=50)
    pdf.output(str(path))


def make_scan_300dpi(path: Path) -> None:
    """A full-page greyscale scan at 300 dpi: about 8 MB once expanded, and no text."""
    size = (2480, 3508)  # A4 at 300 dpi
    page = Image.new("L", size, 250)
    draw = ImageDraw.Draw(page)
    font = ImageFont.truetype(str(LATIN_FONT), 52)
    for number, line in enumerate(LATIN_LINES):
        draw.text((240, 240 + number * 120), line, font=font, fill=20)

    pdf = new_pdf()
    pdf.image(as_png(ImageChops.add(page, light_noise(size, seed=2))), x=0, y=0, w=210, h=297)
    pdf.output(str(path))


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("Usage: python make_fixtures.py <output-dir>")
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)

    make_normal(out / "normal.pdf")
    make_scanned(out / "scanned.pdf")
    make_locked(out / "normal.pdf", out / "locked.pdf")
    make_damaged(out / "normal.pdf", out / "damaged.pdf")
    make_photo_resume(out / "photo-resume.pdf")
    make_scan_300dpi(out / "scan-300dpi.pdf")


if __name__ == "__main__":
    main()
