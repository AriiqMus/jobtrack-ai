# Resume PDF fixtures

Real PDF files for the resume tests. The person and employers in them are invented.

| File | What it is | What it tests |
|---|---|---|
| `normal.pdf` | One page of text, with accented Latin and Chinese | The text is extracted |
| `scanned.pdf` | One page that is only a picture of a resume | Refused as `TooLittleText` |
| `locked.pdf` | `normal.pdf` with the password `secret` | Refused as `Locked` |
| `damaged.pdf` | The first 60% of `normal.pdf` | Refused as `Damaged` |

The files are committed, so you only need this to change them. `make_fixtures.py` uses Arial and
Microsoft YaHei from `C:/Windows/Fonts`, so run it on Windows. From `backend/`, in Git Bash, with a
virtual environment outside the repository:

```bash
python -m venv ~/pdf-fixtures-venv
~/pdf-fixtures-venv/Scripts/python -m pip install fpdf2 Pillow pypdf
~/pdf-fixtures-venv/Scripts/python tests/Fixtures/pdfs/make_fixtures.py tests/Fixtures/pdfs
```

These Python packages only make the fixtures. The project itself doesn't use them.
