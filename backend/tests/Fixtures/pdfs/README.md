# Resume PDF fixtures

Real PDF files for the resume tests. The person and employers in them are invented.

| File | What it is | What it tests |
|---|---|---|
| `normal.pdf` | One page of text, with accented Latin and Chinese | The text is extracted |
| `scanned.pdf` | One page that is only a picture of a resume | Refused as `TooLittleText` |
| `locked.pdf` | `normal.pdf` with the password `secret` | Refused as `Locked` |
| `damaged.pdf` | The first 60% of `normal.pdf` | Refused as `Damaged` |
| `photo-resume.pdf` | The text of `normal.pdf` plus a 2400 × 3000 colour photo | Accepted: a big photo is no reason to refuse a resume |
| `scan-300dpi.pdf` | A full A4 page scanned at 300 dpi, greyscale | Refused as `TooLittleText`, not `Damaged` |

The files are committed, so you only need this to change them. `make_fixtures.py` uses Arial and
Microsoft YaHei from `C:/Windows/Fonts`, so run it on Windows. From `backend/`, in Git Bash, with a
virtual environment outside the repository:

```bash
python -m venv ~/pdf-fixtures-venv
~/pdf-fixtures-venv/Scripts/python -m pip install fpdf2 Pillow pypdf
~/pdf-fixtures-venv/Scripts/python tests/Fixtures/pdfs/make_fixtures.py tests/Fixtures/pdfs
```

These Python packages only make the fixtures. The project itself doesn't use them.

`locked.pdf` changes a little on every run, so don't commit it unless you meant to change it.

## Why the decode limit is 2 MB

`PdfTextExtractor::DECODE_MEMORY_LIMIT` caps how far each compressed part of a PDF may expand.
Measured on 2026-12-31 with smalot/pdfparser 2.15 and PHP 8.3, each run in its own process with
`memory_limit=128M` (what Docker's PHP has). The sizes are peak memory:

| PDF | 2 MB | 4 MB | 8 MB | 16 MB | No limit |
|---|---|---|---|---|---|
| `photo-resume.pdf` | accepted, 10 MB | accepted, 10 MB | accepted, 10 MB | accepted, 10 MB | accepted, 10 MB |
| `scan-300dpi.pdf` | `TooLittleText`, 10 MB | same | same | same | same |
| `photo-resume.pdf`, image without `/Type /XObject` | accepted, 20 MB | accepted, 28 MB | accepted, 32 MB | accepted, 48 MB | accepted, 58 MB |
| Crafted: 214 KB that expands to 60 MB of text | survives, 34 MB | survives, 54 MB | survives, 88 MB | out of memory | out of memory |

- Images don't need a high limit. The parser skips them when they're labelled as images, and otherwise
  cuts them off at the limit without failing.
- Text is what uses memory. The page text of `normal.pdf` expands to about 1 KB, so 2 MB is plenty.
- "Survives" means PHP didn't run out of memory. Since then `MAX_CHARACTERS` (50,000) also refuses such
  a file, as `TooMuchText`.
- **Known limitation:** the limit is per part, not per file. A crafted 746 KB PDF with 200 pages of
  about 1 MB each still ran out of memory at every limit from 1 to 8 MB.

Measure again after a major update of smalot/pdfparser: call `extract($path, $limit)` in a separate
process per run and print `memory_get_peak_usage(true)`.
