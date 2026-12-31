"""Generate the PDF fixtures used by the resume tests.

Usage: python make_fixtures.py <output-dir>

The person and employers are invented. Dates are fixed, so running this again
with the same library versions produces the same files.
"""

import io
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

# fontTools stamps embedded fonts with the current time unless this is set.
os.environ["SOURCE_DATE_EPOCH"] = "1767225600"

from fpdf import FPDF
from PIL import Image, ImageDraw, ImageFont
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


def make_normal(path: Path) -> None:
    pdf = new_pdf()
    pdf.add_font("latin", fname=LATIN_FONT)
    pdf.add_font("chinese", fname=CHINESE_FONT)
    pdf.set_font("latin", size=12)
    for line in LATIN_LINES:
        pdf.cell(0, 9, line, new_x="LMARGIN", new_y="NEXT")
    pdf.set_font("chinese", size=12)
    pdf.cell(0, 9, CHINESE_LINE, new_x="LMARGIN", new_y="NEXT")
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


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit("Usage: python make_fixtures.py <output-dir>")
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)

    make_normal(out / "normal.pdf")
    make_scanned(out / "scanned.pdf")
    make_locked(out / "normal.pdf", out / "locked.pdf")
    make_damaged(out / "normal.pdf", out / "damaged.pdf")


if __name__ == "__main__":
    main()
