# Feature 7: Resume API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upload text-based PDF resumes (read during the request, refused with clear messages when unreadable), list them, see one with its extracted text, download the original, mark one active and delete them, as a token-authenticated JSON API under `/api/v1/resumes`.

**Architecture:** A `PdfTextExtractor` (pure PHP, wraps smalot/pdfparser) turns a PDF into clean text or throws `UnreadablePdf`. A `ResumeUploader` service runs the upload sequence (quick limit check → extract → store → short locked transaction → delete the file on any failure). Thin controllers, a Form Request, a `ResumePolicy` that denies as 404, and a `ResumeResource`. Files live on a disk named by config. Activation and uploads serialise per user by locking the user's row.

**Tech Stack:** PHP 8.3, Laravel 12, smalot/pdfparser, Pest 4, Postgres 16, FrankenPHP image, GitHub Actions. Fixture generation only (not a project dependency): Python 3 with fpdf2, Pillow and pypdf in a throwaway venv.

**Spec:** `docs/superpowers/specs/2026-12-24-resume-api-design.md` (calls 1–17 referenced below). One deliberate tightening: the extractor stays free of framework code, so the "Damaged" log line moves to `ResumeUploader` and records the exception class only, not its message. Project spec PDF: M3, FR-10–FR-12, NFR-08, §7.2 `resumes`, §8, §12.2.

## Global Constraints

- All work on branch `feature/resume-api` (already created; the design is its first commit). Conventional commit messages; each ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Commands run from `backend/` unless they say otherwise.
- Routes under `/api/v1`, inside the existing `auth:sanctum` group, no trailing slashes, `{resume}` constrained with `whereUuid`.
- `parse_status` values, exactly: `Pending`, `Processing`, `Done`, `Failed`. Every resume created by this feature is `Pending`, `parsed_data` null.
- Limits, exactly: file ≤ 2048 KB, PDF by content (`mimetypes:application/pdf`); `title` ≤ 100 characters; at least **200** letters and digits (`/[\p{L}\p{N}]/u`) after cleaning; at most **10** resumes per user; **20** uploads per hour per user; PHP `upload_max_filesize=8M`, `post_max_size=10M`.
- User-facing messages, exactly (all on the `file` field, 422 `validation_error`):
  - missing: `Choose a PDF to upload.`
  - not a PDF: `The resume must be a PDF file.`
  - too big (2–8 MB, PHP's size errors, over 10 MB): `The resume must be a PDF of at most 2 MB.`
  - other upload error: `The upload didn't complete. Please try again.`
  - locked: `This PDF is password-protected or locked. Export a new copy without protection and upload it again.`
  - damaged: `This file couldn't be read as a PDF. Try exporting it again.`
  - too little text: `We couldn't find enough text in this PDF. Scanned resumes aren't supported yet; export it from Word or Google Docs as a PDF instead.`
  - too much text (over 50,000 characters): `This PDF has too much text for a resume. Upload a shorter version.`
  - limit: `You can keep up to 10 resumes. Delete one to upload another.`
- All file access goes through `Resume::disk()` (= `Storage::disk(config('filesystems.resume_disk'))`). Never hard-code a disk name; never store or send a URL; never send `file_path`.
- **Resume text is never logged and never reaches an exception message that can be reported** (spec §9.4, design call 7).
- Another user's resume, an unknown UUID and a non-UUID id all return the same `404 {"error": {"code": "not_found", "message": "Not found."}}` (ADR 0009).
- Error shape is the existing one (`ApiExceptionRenderer`); controllers never build error JSON.
- Tests run against `jobtrack_test`. Tests that touch the database or the framework live under `tests/Feature/` (Pest binds `TestCase` only there) and use `RefreshDatabase`; resume feature tests call `Storage::fake(config('filesystems.resume_disk'))` in `beforeEach`. Pure-PHP tests (extractor, PHP limits guard) live under `tests/Unit/`.
- CI must stay green: `composer lint`, `composer analyse` (Larastan level 5), `composer test:coverage` (≥ 70%), `composer audit`, Docker image build.
- Out of scope: AI parsing, match analyses, the Resumes page, renaming, OCR, the S3 package (Week 9), account deletion, seeding resumes.
- Ask the user before: installing anything (the fixture venv included), pushing the branch, opening the PR, running `docker compose up --build`, and running `migrate:fresh` or `db:seed` on their dev database.
- **Execution (user requirement):** inline in the main session, no subagents. Stop after each task, explain it, and wait for the user's OK before starting the next. Task 2 has an extra stop in the middle: measurement results go to the user before the decode limit is fixed.
- **Mentor protocol (user requirement):** before each task, explain its objective, the problem it solves, files touched, approach, alternatives and risks; after each task, give a summary, files changed, how it works, how to test, likely errors and how to debug them, the concepts to understand, and 1–2 small exercises. Never assume the user understands generated code.

## Review Focus

1. **A title containing `/` or `\`** ("Backend/Frontend CV"): Symfony's `HeaderUtils::makeDisposition()` throws on these characters in a filename, which would turn the download into a 500. The download filename must replace them (with `-`); the stored title stays as typed. → Task 8 test `downloads a resume whose title contains slashes`.
2. **Client file names with an uppercase extension, accents or quotes** (`Résumé "final".PDF`): the default title must strip `.pdf` case-insensitively and keep the rest as typed; the download header must still be valid. → Task 5 test `defaults the title from an awkward file name`, Task 8 test `downloads a resume with a non-Latin title`.
3. **Docker's PHP `memory_limit` is 128M, not the 512M of your Laragon PHP**: the FrankenPHP image ships no `php.ini`. A PDF that parses fine locally could exhaust memory in Docker. → Task 2 measures peak memory under `-d memory_limit=128M`.
4. **Extra fields in the upload body** (`user_id`, `is_active`, `parse_status`, `file_path`): they must be ignored, never mass-assigned. → Task 6 test `ignores fields the client may not set`.
5. **A long file name used as the default title**: it must be cut to 100 characters without splitting a multibyte character (`mb_substr`), so Postgres never sees invalid UTF-8 and the user never gets a 500. → Task 5 test `cuts a long default title to 100 characters`.

---

### Task 1: Fixtures and `PdfTextExtractor`

**Files:**
- Create: `tests/Fixtures/pdfs/make_fixtures.py`, `tests/Fixtures/pdfs/README.md`, `tests/Fixtures/pdfs/{normal,scanned,locked,damaged}.pdf`
- Create: `app/Services/Resumes/PdfTextExtractor.php`, `app/Services/Resumes/UnreadablePdf.php`, `app/Services/Resumes/UnreadablePdfReason.php`
- Modify: `composer.json`, `composer.lock` (`smalot/pdfparser`)
- Test: `tests/Unit/Resumes/PdfTextExtractorTest.php`

**Interfaces:**
- Produces:
  - `enum App\Services\Resumes\UnreadablePdfReason` with cases `Locked`, `Damaged`, `TooLittleText` and `public function message(): string` returning the exact messages from Global Constraints.
  - `final class UnreadablePdf extends \RuntimeException` with `public readonly UnreadablePdfReason $reason` and `public static function because(UnreadablePdfReason $reason, ?\Throwable $cause = null): self`. Its own message is the reason's name, never PDF text.
  - `final class PdfTextExtractor` (no framework dependencies):
    - `public const MIN_LETTERS_AND_DIGITS = 200;`
    - `public const DECODE_MEMORY_LIMIT = 16 * 1024 * 1024;` (provisional, fixed in Task 2)
    - `public function extract(string $path): string` → clean text, or throws `UnreadablePdf`
    - `public static function clean(string $text): string`
    - `public static function countLettersAndDigits(string $text): int`

- [ ] **Step 1: Ask the user to approve a throwaway venv** outside the repo (in the session scratchpad) with `pip install fpdf2 Pillow pypdf`. These are only for producing fixtures and are never added to the project.

- [ ] **Step 2: Write `make_fixtures.py`** (run with `python make_fixtures.py <output-dir>`; deterministic, fixed seeds) producing:
  - `normal.pdf`: a one-page text resume in fpdf2 with an embedded TrueType font from `C:/Windows/Fonts` that covers accented Latin and Chinese (the script names the font files it uses). It contains the name `Nurul Aisyah Rahmán`, the line `中文 简历`, the unique employer marker `Platypus Cloud Platform`, and well over 200 letters and digits.
  - `scanned.pdf`: one A4 page that is only an image (Pillow renders resume-like text into a PNG at 150 dpi, embedded as the page's only content).
  - `locked.pdf`: `normal.pdf` encrypted by pypdf with user password `secret`.
  - `damaged.pdf`: the first 60% of `normal.pdf`'s bytes.

  `README.md` lists each file, what it tests, and the exact commands (venv, pip, script).

- [ ] **Step 3: Generate the fixtures** into `tests/Fixtures/pdfs/` and check each is under 100 KB.

- [ ] **Step 4: `composer require smalot/pdfparser`** and confirm `composer audit` is clean.

- [ ] **Step 5: Write the failing tests** in `tests/Unit/Resumes/PdfTextExtractorTest.php`:

```php
it('extracts the text of a normal resume', function () {
    $text = (new PdfTextExtractor)->extract(fixture('pdfs/normal.pdf'));
    expect($text)->toContain('Nurul Aisyah Rahmán')->toContain('中文')->toContain('Platypus Cloud Platform');
});
it('refuses a scanned resume as too little text')      // reason TooLittleText
it('refuses a locked resume')                           // reason Locked
it('refuses a damaged resume')                          // reason Damaged
it('turns carriage returns into newlines before removing control characters', function () {
    expect(PdfTextExtractor::clean("PHP\rLaravel"))->toBe("PHP\nLaravel")
        ->and(PdfTextExtractor::clean("a\r\nb"))->toBe("a\nb");
});
it('removes NUL and other control characters but keeps tabs and newlines')  // clean("A\0B\x07C\tD\nE") === "ABC D\nE" (the tab then collapses to a space)
it('drops invalid UTF-8')                                // clean("ok \xC3\x28 ok") is valid UTF-8 and contains "ok"
it('collapses spaces and blank lines and trims')         // clean("  a   b\n\n\n\nc  ") === "a b\n\nc"
it('counts letters and digits in any language')          // countLettersAndDigits("Rahmán 中文 42 !!") === 10
it('accepts exactly 200 letters and digits and refuses 199')
```

  `fixture()` is Pest's own helper: it returns the path of a file under `tests/Fixtures/`. For the boundary test, call a protected seam: `PdfTextExtractor` checks the count in `public function checkEnoughText(string $clean): string` (returns the text or throws `TooLittleText`), so the test can pass strings of 199 and 200 letters (mixing `é` and `中` in).

- [ ] **Step 6: Run them to see them fail.** Run: `php artisan test tests/Unit/Resumes` → FAIL, class `PdfTextExtractor` not found.

- [ ] **Step 7: Implement the three classes.**
  - `extract()`: build `new \Smalot\PdfParser\Config()`, `setRetainImageContent(false)`, `setDecodeMemoryLimit(self::DECODE_MEMORY_LIMIT)`, `new Parser([], $config)`, `parseFile($path)->getText()`. An exception whose message contains `Secured pdf` → `Locked`; any other `\Throwable` from parsing → `Damaged` (with the cause). Then `clean()`, then `checkEnoughText()`.
  - `clean()`: the six steps of design call 6, in that order (`mb_scrub`; `\r\n`/`\r` → `\n`; remove `[\x00-\x08\x0B-\x1F\x7F]`; `[ \t]+` → one space; `\n{3,}` → `\n\n`; `trim`).

- [ ] **Step 8: Run the tests to see them pass.** Run: `php artisan test tests/Unit/Resumes` → all PASS. Then `composer lint` and `composer analyse` → clean.

- [ ] **Step 9: Commit.**

```bash
git add composer.json composer.lock app/Services/Resumes tests/Unit/Resumes tests/Fixtures/pdfs
git commit -m "feat(api): read text from resume PDFs"
```

---

### Task 2: Measure and fix the decode memory limit

**Files:**
- Modify: `tests/Fixtures/pdfs/make_fixtures.py`, `tests/Fixtures/pdfs/README.md`
- Create: `tests/Fixtures/pdfs/photo-resume.pdf`, `tests/Fixtures/pdfs/scan-300dpi.pdf`
- Modify: `app/Services/Resumes/PdfTextExtractor.php` (the constant, and the fallback only if needed)
- Test: `tests/Unit/Resumes/PdfTextExtractorTest.php`

**Interfaces:**
- Consumes: `PdfTextExtractor` from Task 1.
- Produces: the final `PdfTextExtractor::DECODE_MEMORY_LIMIT`.

- [ ] **Step 1: Add the two PDFs to the script**, both under 2 MB and both embedding their image as PNG (Flate-compressed, the case smalot must decompress; a JPEG would not stress the limit):
  - `photo-resume.pdf`: the `normal.pdf` content plus a large photo-like image (a smooth gradient with light noise, as large as fits under 2 MB, at least 1200 × 1500 RGB).
  - `scan-300dpi.pdf`: one full A4 page at 300 dpi (2480 × 3508), greyscale, resume-like text drawn as pixels with light scanner noise, as the only page content.

  Generate both and record their sizes.

- [ ] **Step 2: Measure.** A throwaway script in the session scratchpad (not committed) runs, for each PDF and for limits 16 MB, 32 MB, 64 MB and 0 (smalot's "no limit"), in a **separate PHP process each time** with `-d memory_limit=128M`: the outcome (text length, or the `UnreadablePdf` reason and the underlying exception message), and `memory_get_peak_usage(true)`. The limit is passed in via an environment variable read only by the script; for this to work, make `extract()` take an optional `?int $decodeMemoryLimit = null` parameter that defaults to the constant (keep it; tests use it).

- [ ] **Step 3: STOP and show the user the results table** (PDF × limit → outcome, peak memory) with a recommendation:
  - the smallest limit where `photo-resume.pdf` is accepted and `scan-300dpi.pdf` gets `TooLittleText`, with peak memory comfortably under 128M; or
  - if no limit gives both, the fallback from design call 6: recognise smalot's decode-limit failure (by its exception message, as measured) and report it as `TooLittleText`.

  Wait for the user's choice.

- [ ] **Step 4: Write the failing tests** (they fail if the provisional value or the missing fallback is wrong; if they already pass at the chosen value, note that and go on):

```php
it('accepts a resume with a large photo', fn () =>
    expect((new PdfTextExtractor)->extract(fixture('pdfs/photo-resume.pdf')))->toContain('Platypus Cloud Platform'));
it('refuses a full-page 300 dpi scan as too little text, not damaged')   // reason TooLittleText
```

- [ ] **Step 5: Set the constant** (and add the fallback if chosen), then run `php artisan test tests/Unit/Resumes` → all PASS.

- [ ] **Step 6: Record the measurement** (table and chosen value) in `tests/Fixtures/pdfs/README.md`, so the value can be re-checked later.

- [ ] **Step 7: Commit.**

```bash
git add app/Services/Resumes tests/Unit/Resumes tests/Fixtures/pdfs
git commit -m "feat(api): set the PDF decode limit from measured resumes"
```

---

### Task 3: PHP upload limits everywhere

**Files:**
- Create: `docker/php/uploads.ini` (inside `backend/`)
- Modify: `Dockerfile`, `../.github/workflows/ci.yml`, `../README.md` (Prerequisites)
- Test: `tests/Unit/PhpUploadLimitsTest.php`

**Interfaces:** none consumed or produced.

- [ ] **Step 1: Write the failing guard** in `tests/Unit/PhpUploadLimitsTest.php`:

```php
it('allows uploads above our 2 MB limit, so users get our message', function () {
    $hint = 'Set upload_max_filesize=8M and post_max_size=10M in '.(php_ini_loaded_file() ?: 'your php.ini');
    expect(ini_parse_quantity(ini_get('upload_max_filesize')))->toBeGreaterThanOrEqual(8 * 1024 * 1024, $hint)
        ->and(ini_parse_quantity(ini_get('post_max_size')))->toBeGreaterThanOrEqual(10 * 1024 * 1024, $hint);
});
```

- [ ] **Step 2: Show it fail, then pass.** Your Laragon PHP is set to 2G, so it passes there. Show the failure with `php -d upload_max_filesize=2M vendor/bin/pest tests/Unit/PhpUploadLimitsTest.php` → FAIL with the hint, and without `-d` → PASS.

- [ ] **Step 3: Docker.** `docker/php/uploads.ini` holds `upload_max_filesize = 8M` and `post_max_size = 10M`. In the `Dockerfile`, after the extensions, add `COPY docker/php/uploads.ini $PHP_INI_DIR/conf.d/zz-uploads.ini` with a comment saying why (users must get our 2 MB message, not PHP's).

- [ ] **Step 4: CI.**
  - In the `setup-php` step, add `ini-values: upload_max_filesize=8M, post_max_size=10M`.
  - In the `docker` job, build with `-t jobtrack-api` and add a step that runs inside the image:

```bash
docker run --rm jobtrack-api php -r '
  $u = ini_parse_quantity(ini_get("upload_max_filesize")); $p = ini_parse_quantity(ini_get("post_max_size"));
  echo "upload_max_filesize=$u post_max_size=$p\n";
  exit($u >= 8*1024*1024 && $p >= 10*1024*1024 ? 0 : 1);'
```

- [ ] **Step 5: Verify locally.** Run: `docker build -t jobtrack-api .` then the same `docker run` → prints `upload_max_filesize=8388608 post_max_size=10485760`, exit 0.

- [ ] **Step 6: README.** Under Prerequisites, add: PHP's `upload_max_filesize` at least `8M` and `post_max_size` at least `10M` (the Pest guard checks this).

- [ ] **Step 7: Commit.**

```bash
git add docker/php/uploads.ini Dockerfile tests/Unit/PhpUploadLimitsTest.php ../.github/workflows/ci.yml ../README.md
git commit -m "build: raise PHP upload limits above the 2 MB resume limit"
```

---

### Task 4: Resumes table, model, factory and policy

**Files:**
- Create: `database/migrations/2026_12_24_000001_create_resumes_table.php`
- Create: `app/Enums/ResumeParseStatus.php`, `app/Models/Resume.php`, `database/factories/ResumeFactory.php`, `app/Policies/ResumePolicy.php`
- Modify: `app/Models/User.php` (`resumes()`), `config/filesystems.php` (`resume_disk`), `.env.example` (`RESUME_DISK=local`)
- Test: `tests/Feature/Resumes/ResumeModelTest.php`, `tests/Feature/Resumes/ResumePolicyTest.php`, `tests/Unit/EnumsTest.php`

**Interfaces:**
- Produces:
  - `enum App\Enums\ResumeParseStatus: string` — `Pending`, `Processing`, `Done`, `Failed` (values equal names).
  - Table `resumes` exactly as design call 1, plus index `(user_id, created_at)` and `CREATE UNIQUE INDEX resumes_one_active_per_user ON resumes (user_id) WHERE is_active` (via `DB::statement`; `down()` drops the table).
  - `App\Models\Resume` (`HasFactory`, `HasUuids`): `$fillable = ['title', 'file_path', 'raw_text']`; casts `parse_status` → enum, `parsed_data` → `array`, `is_active` → `boolean`; `$attributes` defaults `parse_status = 'Pending'`, `is_active = false`; `user(): BelongsTo`; `public static function disk(): \Illuminate\Filesystem\FilesystemAdapter` (the adapter, not the contract, because Task 8 needs its `response()` method); `public function activate(): self` (design call 8: lock the user, re-read this resume with `findOrFail` (missing → `ModelNotFoundException`), deactivate the other active one, activate, return the re-read model).
  - `User::resumes(): HasMany`.
  - `config('filesystems.resume_disk')`, from env `RESUME_DISK`, default `local`.
  - `ResumeFactory`: `title`, `file_path = "resumes/{user_id}/{uuid}.pdf"`, `raw_text` of at least 200 letters, `afterCreating` writes `%PDF-1.4 factory` to `Resume::disk()` at `file_path`; state `active()`.
  - `App\Policies\ResumePolicy`: `view`, `download`, `activate`, `delete`, each owner-only, `Response::denyAsNotFound()` otherwise.

- [ ] **Step 1: Write the failing tests.**
  - `EnumsTest`: `ResumeParseStatus` values are exactly `['Pending', 'Processing', 'Done', 'Failed']`.
  - `ResumeModelTest`:
    - `it('starts as pending, inactive and unparsed')`
    - `it('refuses a second active resume for the same user')`: inserting a second `is_active = true` row for the same user throws `UniqueConstraintViolationException`; for a different user it doesn't.
    - `it('activates a resume and deactivates the previous one')`: afterwards exactly one active, the new one.
    - `it('activating the active resume changes nothing')`
    - `it('activates using the stored row, not a stale copy')`: load the resume twice, delete it through one copy, `activate()` on the other throws `ModelNotFoundException`.
    - `it('reads and writes files on the configured disk')`: with `config(['filesystems.resume_disk' => 'resumes-test'])` and `Storage::fake('resumes-test')`, `Resume::disk()->put('x', 'y')` lands on `resumes-test`.
  - `ResumePolicyTest`: the owner is allowed all four abilities; another user is denied with status 404 on all four.

- [ ] **Step 2: Run them to see them fail.** Run: `php artisan test tests/Feature/Resumes tests/Unit/EnumsTest.php` → FAIL.

- [ ] **Step 3: Implement** the migration, enum, model, `User::resumes()`, config, factory and policy as in the Interfaces block. Then `php artisan migrate` on the dev database (adding a table, no data loss) and on `jobtrack_test` (the test suite does this through `RefreshDatabase`).

- [ ] **Step 4: Run the tests to see them pass**, then `composer lint` and `composer analyse`.

- [ ] **Step 5: Commit.**

```bash
git add database app/Enums app/Models app/Policies config/filesystems.php .env.example tests
git commit -m "feat(api): add the resumes table, model and policy"
```

---

### Task 5: `ResumeUploader`

**Files:**
- Create: `app/Services/Resumes/ResumeUploader.php`, `app/Services/Resumes/ResumeNotSaved.php`
- Test: `tests/Feature/Resumes/ResumeUploaderTest.php`

**Interfaces:**
- Consumes: `PdfTextExtractor::extract()`, `UnreadablePdf` (Tasks 1–2); `Resume`, `Resume::disk()`, `User::resumes()` (Task 4).
- Produces:
  - `final class ResumeNotSaved extends \RuntimeException`, message always `The resume could not be saved.`, never with a previous exception.
  - `final class ResumeUploader`: constructor `(PdfTextExtractor $extractor)`; `public const MAX_RESUMES_PER_USER = 10;`; `public function upload(User $user, UploadedFile $file, ?string $title): Resume`. Throws `ValidationException` (key `file`) for the limit and every `UnreadablePdf` reason, with the exact messages; `ResumeNotSaved` for any other failure after storing.

- [ ] **Step 1: Write the failing tests** (`uses(RefreshDatabase::class)`, `Storage::fake` in `beforeEach`; uploads built with `new UploadedFile(fixture('pdfs/normal.pdf'), 'cv.pdf', 'application/pdf', null, true)`):
  - `it('stores the file and saves a pending resume')`: the file exists on the disk at `$resume->file_path`, which matches `resumes/{user_id}/{uuid}.pdf`; `raw_text` contains `Platypus Cloud Platform`.
  - `it('makes the first resume active and later ones not')`
  - `it('makes the next upload active after the active one is deleted')`
  - `it('defaults the title from the file name')`: `cv.pdf` → `cv`; null and `''` titles both default.
  - `it('defaults the title from an awkward file name')`: `Résumé "final".PDF` → `Résumé "final"`; `.pdf` → `Resume`.
  - `it('cuts a long default title to 100 characters')`: a 150-character name made of `é` → title is 100 `é`, valid UTF-8.
  - `it('refuses each unreadable PDF with its message and stores nothing')`: dataset of `scanned`, `locked`, `damaged` → `ValidationException` with the exact message on `file`; disk empty; `Resume::count() === 0`.
  - `it('refuses an eleventh resume before reading it')`: with 10 existing, throws the limit message; upload a damaged PDF and expect the limit message, which shows the file was never read (`PdfTextExtractor` is final, so it can't be mocked); disk unchanged.
  - `it('refuses at the re-check inside the lock and removes the file')`: with 9 existing, simulate a race by creating the user's tenth resume in a `DB::listen` hook right after the first count; expect the limit message, the new file gone, still 10 resumes.
  - `it('removes the file and leaks no resume text when the save fails')`:
    - Make the insert fail for real: `Resume::creating(fn (Resume $r) => $r->title = str_repeat('x', 101))`, so Postgres raises a `QueryException` whose bindings include the resume text.
    - Collect every log entry: `Event::listen(MessageLogged::class, fn ($e) => $logged[] = $e->message.' '.json_encode($e->context).' '.(($e->context['exception'] ?? null)?->__toString() ?? ''))`.
    - Expect `ResumeNotSaved` with `getPrevious() === null`; then call `report($caught)`.
    - Assert: the disk is empty; `Resume::count() === 0`; no collected entry contains `Platypus Cloud Platform`.

- [ ] **Step 2: Run them to see them fail.** Run: `php artisan test tests/Feature/Resumes/ResumeUploaderTest.php` → FAIL.

- [ ] **Step 3: Implement `upload()`** following design call 7, steps 1–5:
  - Store with `Resume::disk()->putFileAs("resumes/{$user->id}", $file, Str::uuid().'.pdf')`; `false` → throw `ResumeNotSaved` (nothing to clean up).
  - Transaction: `User::query()->lockForUpdate()->findOrFail($user->id)`, recount, set `is_active` if the user has no active resume, `user_id` set directly (not fillable), save.
  - Catch: delete the file (log a warning with path and user id if that fails or returns false); re-throw `ValidationException` as it is; for anything else, `Log::error('Resume save failed', ['user_id' => …, 'path' => …, 'exception' => $e::class, 'sqlstate' => $e instanceof QueryException ? $e->getCode() : null])` and throw `new ResumeNotSaved`.
  - `UnreadablePdf` → `ValidationException::withMessages(['file' => $e->reason->message()])`; for `Damaged`, first `Log::info('Unreadable PDF', ['user_id' => …, 'exception' => $e->getPrevious()::class])` (the class only, no message).
  - Title: trim; blank → client name with a trailing `.pdf` removed case-insensitively, trimmed; `mb_substr(…, 0, 100)`; blank again → `Resume`.

- [ ] **Step 4: Run the tests to see them pass**, then `composer lint` and `composer analyse`.

- [ ] **Step 5: Commit.**

```bash
git add app/Services/Resumes tests/Feature/Resumes/ResumeUploaderTest.php
git commit -m "feat(api): upload resumes without leaving files or text behind"
```

---

### Task 6: Upload endpoint

**Files:**
- Create: `app/Http/Requests/Resumes/StoreResumeRequest.php`, `app/Http/Resources/ResumeResource.php`, `app/Http/Controllers/Api/V1/ResumeController.php`
- Modify: `routes/api.php`, `app/Providers/AppServiceProvider.php` (limiter), `app/Exceptions/ApiExceptionRenderer.php`
- Test: `tests/Feature/Resumes/UploadResumeTest.php`, `tests/Feature/ErrorFormatTest.php`

**Interfaces:**
- Consumes: `ResumeUploader::upload()` (Task 5), `Resume` (Task 4).
- Produces:
  - `StoreResumeRequest`: rules `file` → `required`, `file`, `mimetypes:application/pdf`, `max:2048`; `title` → `nullable`, `string`, `max:100`. `public const TOO_LARGE = 'The resume must be a PDF of at most 2 MB.';`. Messages per Global Constraints; for `file.uploaded`, the message depends on `$this->file('file')?->getError()`: `UPLOAD_ERR_INI_SIZE` or `UPLOAD_ERR_FORM_SIZE` → `TOO_LARGE`, anything else → the "didn't complete" message.
  - `ResumeResource`: `id, title, is_active, parse_status, parsed_data, created_at, updated_at`, plus `raw_text` unless the resource is in a collection (use `$this->when(! $this->isCollection, …)` via a constructor flag or a separate `ResumeListResource`; builder's choice, but the list must not contain `raw_text`).
  - `ResumeController::store(StoreResumeRequest $request, ResumeUploader $uploader): JsonResponse` → 201.
  - Route `POST /resumes` named `resumes.store`, middleware `throttle:resume-uploads`; limiter `Limit::perHour(20)->by($request->user()->id)`.

- [ ] **Step 1: Write the failing tests** in `UploadResumeTest.php`:
  - `it('uploads a resume')`: 201; JSON has `title`, `is_active: true`, `parse_status: "Pending"`, `parsed_data: null`, `raw_text` containing `Platypus Cloud Platform`; no `file_path` key.
  - `it('ignores fields the client may not set')`: posting `user_id` (another user), `is_active: false`, `parse_status: "Done"`, `file_path: "x"` alongside the file → the resume belongs to the caller, is active, `Pending`, path under `resumes/{caller_id}/`.
  - `it('refuses each bad upload with its message and stores nothing')`: dataset → exact message on `fields.file`:
    - no file → missing message;
    - `UploadedFile::fake()->create('cv.pdf', 10, 'text/plain')` with text content → not-a-PDF message;
    - `UploadedFile::fake()->create('big.pdf', 2049, 'application/pdf')` → `TOO_LARGE`;
    - `new UploadedFile(fixture('pdfs/normal.pdf'), 'cv.pdf', 'application/pdf', UPLOAD_ERR_INI_SIZE, true)` → `TOO_LARGE`; same with `UPLOAD_ERR_FORM_SIZE` → `TOO_LARGE`; with `UPLOAD_ERR_PARTIAL` → "didn't complete";
    - `scanned`, `locked`, `damaged` fixtures → their messages.

    Each case also asserts the disk is empty and `Resume::count() === 0`.
  - `it('refuses a title over 100 characters')`: 101 characters → 422 on `fields.title`; 100 → 201.
  - `it('limits uploads to 20 an hour per user')`: 20 uploads succeed or are refused for other reasons, the 21st → 429 `too_many_requests` with `Retry-After`; another user can still upload.
  - `it('needs a token')`: 401.

  In `ErrorFormatTest.php`:
  - `it('answers an over-size upload body with the 2 MB message')`: `$this->call('POST', '/api/v1/resumes', server: ['CONTENT_LENGTH' => 11 * 1024 * 1024, 'HTTP_ACCEPT' => 'application/json'])` → 422, `error.code = validation_error`, `error.fields.file = [TOO_LARGE]`.
  - `it('keeps 413 for an over-size body on other routes')`: same call to `/api/v1/applications` → 413 `http_error`.

- [ ] **Step 2: Run them to see them fail.** Run: `php artisan test tests/Feature/Resumes/UploadResumeTest.php tests/Feature/ErrorFormatTest.php` → FAIL.

- [ ] **Step 3: Implement** the request, resource, `store()`, route, limiter, and in `ApiExceptionRenderer` one case before the `HttpExceptionInterface` branch: `PostTooLargeException` and `$request->isMethod('POST') && $request->is('api/v1/resumes')` → `$this->error(422, 'validation_error', 'The given data was invalid.', ['file' => [StoreResumeRequest::TOO_LARGE]])`.

- [ ] **Step 4: Run the tests to see them pass**, then the full suite `php artisan test`, `composer lint`, `composer analyse`.

- [ ] **Step 5: Commit.**

```bash
git add app/Http app/Providers/AppServiceProvider.php app/Exceptions/ApiExceptionRenderer.php routes/api.php tests/Feature
git commit -m "feat(api): add the resume upload endpoint"
```

---

### Task 7: List, show, activate and delete

**Files:**
- Modify: `app/Http/Controllers/Api/V1/ResumeController.php`, `app/Models/Resume.php` (`deleteWithFile()`), `routes/api.php`
- Test: `tests/Feature/Resumes/ListResumesTest.php`, `ShowResumeTest.php`, `ActivateResumeTest.php`, `DeleteResumeTest.php`

**Interfaces:**
- Consumes: `Resume::activate()`, `ResumePolicy`, `ResumeResource` (Tasks 4, 6).
- Produces:
  - `ResumeController::index(Request): AnonymousResourceCollection` (the user's resumes, `created_at` desc then `id` desc, no `raw_text`), `show(Resume): ResumeResource`, `activate(Resume): ResumeResource`, `destroy(Resume): Response` (204).
  - `Resume::deleteWithFile(): void`: delete the row, then the file; if the file delete returns false or throws, `Log::warning('Resume file not deleted', ['resume_id' => …, 'path' => …])` and return normally.
  - Routes: `Route::apiResource('resumes', ResumeController::class)->only(['index', 'show', 'destroy'])->whereUuid('resume')` (keep `store` from Task 6 with its throttle); `POST /resumes/{resume}/activate` named `resumes.activate`.

- [ ] **Step 1: Write the failing tests.**
  - List: `it('lists only the caller\'s resumes, newest first, without their text')`; `it('returns an empty list when there are none')`.
  - Show: `it('shows a resume with its text')`; `it('returns 404 for another user\'s resume, an unknown id and a non-UUID id')` (identical bodies).
  - Activate: `it('activates a resume and deactivates the previous one')` (response `is_active: true`; database has exactly one active); `it('activating the active resume returns it unchanged')`; `it('returns 404 for another user\'s resume and leaves theirs untouched')`.
  - Delete:
    - `it('deletes the resume and its file')` → 204, row and file gone.
    - `it('leaves no resume active after deleting the active one')`.
    - `it('still returns 204 when the file cannot be deleted')`: replace the disk with a mock whose `delete` throws (`Storage::set(config('filesystems.resume_disk'), $mock)`), use `Log::spy()`, expect 204, row gone, `Log::shouldHaveReceived('warning')` once.
    - `it('does not delete another user\'s resume')` → 404, row and file still there.
  - `it('needs a token on every resume endpoint')`: dataset of the five routes → 401.

- [ ] **Step 2: Run them to see them fail.** → FAIL (routes missing).

- [ ] **Step 3: Implement** the four actions (`Gate::authorize` with the matching ability first; `activate()` builds its response from the returned model; a `ModelNotFoundException` from it becomes the usual 404), `deleteWithFile()`, and the routes.

- [ ] **Step 4: Run the tests to see them pass**, then the full suite, `composer lint`, `composer analyse`.

- [ ] **Step 5: Commit.**

```bash
git add app routes tests/Feature/Resumes
git commit -m "feat(api): list, show, activate and delete resumes"
```

---

### Task 8: Download endpoint

**Files:**
- Create: `app/Http/Controllers/Api/V1/ResumeFileController.php`
- Modify: `routes/api.php`
- Test: `tests/Feature/Resumes/DownloadResumeTest.php`

**Interfaces:**
- Consumes: `Resume::disk()`, `ResumePolicy::download` (Task 4).
- Produces: invokable `ResumeFileController(Resume $resume): StreamedResponse`; route `GET /resumes/{resume}/file` named `resumes.file`, `whereUuid`.

- [ ] **Step 1: Write the failing tests.**
  - `it('streams the PDF to its owner with safe headers')`: 200; `streamedContent()` equals the stored bytes; `Content-Type` is `application/pdf`; `Content-Disposition` starts with `inline;` and contains `filename=`; `X-Content-Type-Options` is `nosniff`; `Cache-Control` contains `private` and `no-store`.
  - `it('downloads a resume with a non-Latin title')`: title `Résumé 中文 "v2"` → 200; header has an ASCII `filename="…"` and a `filename*=utf-8''…` part.
  - `it('downloads a resume whose title contains slashes')`: title `Backend/Frontend\CV` → 200; the filename contains `Backend-Frontend-CV.pdf`.
  - `it('returns 404 when the file is missing from the disk')`: delete the file behind the row's back → 404 `not_found`, and a warning is logged.
  - `it('returns 404 for another user\'s resume')`.

- [ ] **Step 2: Run them to see them fail.** → FAIL (route missing).

- [ ] **Step 3: Implement.** Authorize `download`. If `! Resume::disk()->exists($path)`, log a warning (resume id, path) and `abort(404)`. Filename: the title with `/` and `\` replaced by `-`, plus `.pdf`. Return `Resume::disk()->response($path, $filename, ['Content-Type' => 'application/pdf', 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store'], 'inline')`. Laravel builds the ASCII fallback and `filename*` itself (`HeaderUtils::makeDisposition`). If the test shows a `%` or non-ASCII character still reaching the fallback, sanitise it to ASCII yourself.

- [ ] **Step 4: Run the tests to see them pass**, then the full suite, `composer lint`, `composer analyse`.

- [ ] **Step 5: Commit.**

```bash
git add app/Http/Controllers/Api/V1/ResumeFileController.php routes/api.php tests/Feature/Resumes/DownloadResumeTest.php
git commit -m "feat(api): download the original resume PDF"
```

---

### Task 9: Docker volume, ADR, README and full check

**Files:**
- Modify: `../docker-compose.yml`, `../README.md`
- Create: `../docs/decisions/0010-resume-file-download.md`

**Interfaces:** none.

- [ ] **Step 1: Compose.** Add `volumes: - resume-files:/app/storage/app/private` to the `api` service only, and `resume-files:` under the top-level `volumes`, with a comment: keeps uploaded resumes across `docker compose up --build`; a named volume, not a bind mount (ADR 0002); the queue worker doesn't need it (§9.4, the AI gets text only).

- [ ] **Step 2: ADR 0010**, in the style of ADR 0007: Context (spec §8 has no download endpoint; the spec's `file_url` column); Decision (`GET /resumes/{id}/file`, headers, blob fetch in the frontend, `file_path` name, user-row lock for uploads and activation, 422 for over-10 MB bodies on the upload route, decode limit of 2 MB as measured in Task 2, with its known limitation: it is per stream, so a crafted PDF with hundreds of large pages can still run out of memory); Alternatives (public or signed URLs; no download at all; a `file_url` column with a URL); Consequences (spec §8 gains one row, to be added to the PDF by you; account deletion must also delete files; Week 9 adds `league/flysystem-aws-s3-v3`).

- [ ] **Step 3: README.** A `## Resumes` section after Applications, in the same style:
  - the endpoint table (six rows);
  - limits and the refusal messages;
  - `RESUME_DISK`;
  - a curl example (Git Bash) that uploads `backend/tests/Fixtures/pdfs/normal.pdf` with `-F "file=@…"`, lists, activates and downloads with `-o resume.pdf`.

- [ ] **Step 4: Full local check.** Run: `composer lint`, `composer analyse`, `composer test:coverage` → all green, coverage ≥ 70%. Then run the README's curl example against `php artisan serve` → each step answers as documented.

- [ ] **Step 5: Docker check (ask the user first).**
  1. `docker compose up --build -d`.
  2. Run the curl upload against `localhost:8000` and keep the id.
  3. `docker compose up --build -d` again (the `api` container is recreated).
  4. Download by the same id → 200, and the bytes match the fixture (`cmp`).
  5. Also check that an upload of a 3 MB file gets the JSON 2 MB message.
  6. `docker compose down` (no `-v`).

- [ ] **Step 6: Commit.**

```bash
git add ../docker-compose.yml ../README.md ../docs/decisions/0010-resume-file-download.md
git commit -m "docs: document the resume API and keep uploads in a Docker volume"
```

- [ ] **Step 7: Ask the user** whether to push `feature/resume-api` and open the PR.
