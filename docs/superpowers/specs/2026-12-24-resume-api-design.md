# Feature 7: Resume API — design

Date: 2026-12-24 · Status: Approved, with review changes · Spec reference: *JobTrack AI — Project Documentation*, M3, FR-10, FR-11 (text only), FR-12, NFR-02, NFR-07, NFR-08, §7.2 `resumes`, §8, §8.2, §12.2 (malicious file upload), Week 5 (part A). The Resumes page is a separate spec (part B).

## Objective and the problem it solves

Problem 3 in the spec is "one generic resume for every job": comparing a resume against each job description by hand is slow, so nobody does it. The AI matcher fixes that. Before it can, the app needs the user's resume as text. This feature is the JSON API that gets it there. A logged-in person uploads a text-based PDF of up to 2 MB. The server reads its text during the request, refuses PDFs it can't read, and stores the file privately. The person can then list their resumes, see one with its extracted text, download the original, mark one as active and delete any of them.

"Upload once" has to hold from now on. The AI reads resumes in Week 6, filling in `parsed_data`, and matching against the active resume arrives in Week 7. Neither should need to change how resumes are stored.

**Done means:**
- Every endpoint below works against Postgres, natively and in Docker. In Docker, uploaded files survive `docker compose up --build`.
- Nobody can read, download, change or detect another person's resume.
- Each user has at most one active resume, and the database guarantees it.
- A refused upload leaves no file and no row behind, and so does a failed save.
- The upload limits in PHP are above 2 MB on every machine that serves the API, and CI checks this.
- Pest covers success, refusal, ownership and cleanup for each endpoint, using real PDF fixtures. Coverage stays at or above 70%, and CI (Pint, Larastan level 5, Pest, `composer audit`, Docker build) stays green.

## Goals

- A `resumes` table based on spec §7.2, with one partial unique index.
- Endpoints under `/api/v1`, all behind `auth:sanctum`:

| Method | Path | Result |
|---|---|---|
| GET | `/resumes` | 200, all the user's resumes (at most 10), newest first, without their text |
| POST | `/resumes` | 201, the new resume (multipart: `file`, optional `title`) |
| GET | `/resumes/{id}` | 200, one resume with its extracted text |
| GET | `/resumes/{id}/file` | 200, the original PDF, streamed to its owner |
| POST | `/resumes/{id}/activate` | 200, the resume, now active |
| DELETE | `/resumes/{id}` | 204, row and file gone |

- `GET /resumes/{id}/file` is new: spec §8 has no way to get the original back. **ADR 0010** records it, and the README's endpoint tables gain a Resumes section. You will update the PDF yourself later.
- PHP's upload limits are raised everywhere the API runs, and checked in two places.

## Non-goals (later features)

- **AI parsing.** Week 6 adds the `ParseResume` job, the LLM call and a command that parses resumes uploaded before then. This feature creates `parsed_data` (always null for now) and `parse_status` (always `Pending` for now), so Week 6 needs no schema change.
- **Match analyses.** The `match_analyses` table arrives in Week 7. Its `resume_id` foreign key will cascade on delete, which covers "delete a resume together with all related analyses" (NFR-08). Nothing to do now.
- **The Resumes page.** Part B, its own spec.
- **Renaming a resume, replacing its file, OCR for scanned PDFs, file types other than PDF.** Not in the spec. OCR is listed there as a future enhancement.
- **The S3 driver.** Production storage needs `league/flysystem-aws-s3-v3`, which Week 9 adds along with the bucket settings.
- **Cleaning up files when a user account is deleted.** There is no account deletion endpoint yet. Whichever feature adds one must delete the user's resume files too (noted under Risks).
- **Seeding demo resumes.** The seeder stays as it is. The Resumes page spec can decide whether the demo user needs one.

## Anti-goals

- **A resume file anyone can fetch by URL.** Files live on a private disk. Only the owner, with a valid token, gets the bytes.
- **Stored files with no row (orphans), or rows with no file**, from refused uploads, failed saves or races.
- **Two active resumes for one user**, ever, even with two requests at the same moment.
- **PHP's generic "upload failed" message** for a file that is merely too big. Users always see our 2 MB message.
- **A request that can take the API down**, for example a crafted PDF that decompresses into gigabytes.
- **Resume text in logs** (spec §9.4: "never log full resume text").

## Approaches considered

Two parts are the same in every option: a `PdfTextExtractor` class that turns a PDF into clean text or throws a specific error, and a short database transaction that locks the user's row.

| Option | Trade-off | Chosen? |
|---|---|---|
| A. The controller runs the upload: extract, store, save, clean up on failure, calling a `Resume::createFor()` model method like `Application::createFor()` | Fewer files. But the file cleanup lives in the controller and can only be tested through HTTP by forcing the database to fail | No |
| **B. A `ResumeUploader` service runs the upload; the controller validates and calls `$uploader->upload($user, $file, $title)`** | One more class. The hardest part, cleanup after a failed save, is tested directly, and the controller stays as thin as the tracker's | **Yes (your pick)** |
| C. Store the file first, extract text afterwards (or on the queue) | Refused PDFs would be stored before being refused. Rules this out: "a bad PDF is refused and nothing is stored" | No |

## Decisions

From you:

- Approach B. Download endpoint plus a "View" link on the page (the page is part B).
- **Download:** streamed to the owner only, 404 for anyone else, with `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`. The frontend fetches it with the token and opens it as a blob.
- **Storage:** the disk comes from config, never hard-coded. The row stores the file's path, not a URL. Production will use S3-compatible storage.
- **Text is extracted during the upload request.** Password-protected, damaged and nearly empty PDFs are refused with clear 422 messages, and nothing is stored.
- **Nearly empty** means fewer than **200 letters and digits** after cleaning, counted in any language (`\p{L}`, `\p{N}`).
- **Clean the text** before saving (NUL bytes, invalid UTF-8).
- **`parsed_data` and `parse_status` exist now**, with `parse_status = Pending`.
- **One active resume per user**, enforced by a partial unique index. The first upload becomes active. Deleting the active one leaves none active.
- **At most 10 resumes per user.**
- **PHP limits: `upload_max_filesize=8M`, `post_max_size=10M`**, natively and in Docker. Over 8 MB and over 10 MB both get our error format with the 2 MB message. CI checks the limits inside the built Docker image, as well as through the Pest guard.
- **Upload order:** quick limit check → extract text → store the file → short transaction (lock the user, re-check the limit, set active, save). If anything fails after the file is stored, delete the file.
- **Activate** takes the same user lock and deactivates the old resume before activating the new one.
- **Delete** removes the row first, then the file. If removing the file fails, log it, and still return 204.
- **Parser safety:** set smalot's decode memory limit and don't keep image content. Rate-limit uploads per user.
- **Tests** use small real PDF fixtures (normal, scanned, locked, damaged), and check that a failed save leaves no file behind.
- **The locked-PDF message** is: "This PDF is password-protected or locked. Export a new copy without protection and upload it again."
- ADR 0010 and the README document the new endpoint.
- **Docker:** uploaded files live in a named volume, and surviving `docker compose up --build` is checked (call 17).
- **Review changes (after the first draft):**
  - Newlines are normalised before control characters are removed, so `"PHP\rLaravel"` stays two words.
  - A failed save never logs resume text (call 7, step 5).
  - The decode memory limit is fixed only after measuring two realistic PDFs (call 6).
  - Production S3 also needs `league/flysystem-aws-s3-v3` (Week 9).
  - Activate re-reads the resume after taking the lock.
  - The `ResumeUploader` tests use the database, so they live in `tests/Feature`.

My calls, which you can correct, are numbered below.

1. **`resumes` table** (one new migration):

| Column | Type | Rules |
|---|---|---|
| `id` | uuid, primary key | `HasUuids`, like `applications` |
| `user_id` | uuid, FK → `users`, cascade delete | set from the logged-in user, never from input |
| `title` | varchar(100) | see call 3 |
| `file_path` | varchar(500) | path on the resume disk, e.g. `resumes/{user_id}/{uuid}.pdf` |
| `raw_text` | text | the cleaned text, never empty (at least 200 letters and digits) |
| `parsed_data` | jsonb, nullable | null until Week 6 |
| `parse_status` | varchar(20), default `Pending` | one of the `ResumeParseStatus` enum values: `Pending`, `Processing`, `Done`, `Failed` (all four now, so Week 6 only adds behaviour) |
| `is_active` | boolean, default false | |
| `created_at`, `updated_at` | timestamptz | |

   - **`file_path`, not the spec's `file_url`.** The column holds a path on a disk, not a URL. The spec's own note says "location in file storage". The name says what it holds, and ADR 0010 mentions the rename.
   - **Indexes:** `(user_id, created_at)` for the list, and the partial unique index `UNIQUE (user_id) WHERE is_active`. Laravel's schema builder can't express a partial index, so the migration creates it with one `DB::statement`.
   - The allowed `parse_status` values are enforced in PHP (an enum cast), not by Postgres, the same as `applications.status`.

2. **The resume disk comes from `config('filesystems.resume_disk')`**, set by `RESUME_DISK` (default `local`, which already points at the private folder `storage/app/private`). Every read, write and delete goes through `Storage::disk(config('filesystems.resume_disk'))`. In production, `RESUME_DISK=s3` with the S3-compatible settings. Week 9 also adds the `league/flysystem-aws-s3-v3` package, which Laravel's `s3` driver needs. No application code changes. File names are random UUIDs (spec §12.2), and the user's id appears only as the folder name.

3. **`title` is optional**, up to 100 characters after trimming. If it's missing or blank, it defaults to the uploaded file's name without `.pdf`, trimmed to 100 characters, and then to `Resume` if that is empty too. The client-supplied file name is used only as display text, never in the storage path.

4. **Validation** (a `StoreResumeRequest`, rules in this order):
   - `file`: required, an uploaded file that uploaded successfully, a PDF by its content (`mimetypes:application/pdf`, which sniffs the bytes, not just the extension), at most 2048 KB.
   - `title`: optional, string, at most 100 characters.
   - Messages: missing → "Choose a PDF to upload."; not a PDF → "The resume must be a PDF file."; too big, **including PHP's own over-8 MB upload error** → "The resume must be a PDF of at most 2 MB."
   - **How the over-8 MB case gets our message:** when PHP refuses an upload for size, Laravel sees a file whose upload "failed" (`UPLOAD_ERR_INI_SIZE` or `UPLOAD_ERR_FORM_SIZE`). The request checks the upload's error code and gives the 2 MB message for those two codes. Any other upload error gives "The upload didn't complete. Please try again."

5. **Over 10 MB (`PostTooLargeException`).** PHP drops the whole request body, and Laravel's `ValidatePostSize` middleware throws before any route runs. `ApiExceptionRenderer` gains one case. A `PostTooLargeException` on `POST api/v1/resumes` becomes **422 `validation_error` with `fields.file` set to the 2 MB message**, exactly what the over-8 MB and 2–8 MB cases return, so the frontend handles all three the same way. On any other route it stays what it is today (413 `http_error`), because no other endpoint takes files. `ErrorFormatTest` covers both.

6. **`PdfTextExtractor`** (`app/Services/Resumes/PdfTextExtractor.php`). It takes a file path and returns the clean text, or throws `UnreadablePdf` with one of four reasons. `ResumeUploader` turns that into a `ValidationException` on `file`:

| Reason | When | Message |
|---|---|---|
| `Locked` | smalot reports an encrypted file (it refuses every PDF with an `/Encrypt` entry, which also covers "owner password" PDFs that only restrict printing or copying) | "This PDF is password-protected or locked. Export a new copy without protection and upload it again." |
| `Damaged` | smalot throws anything else while parsing | "This file couldn't be read as a PDF. Try exporting it again." |
| `TooLittleText` | fewer than 200 letters and digits after cleaning | "We couldn't find enough text in this PDF. Scanned resumes aren't supported yet; export it from Word or Google Docs as a PDF instead." |
| `TooMuchText` | more than 50,000 characters after cleaning (added in Task 5: a crafted PDF can produce over a million, which would go to the database and the AI) | "This PDF has too much text for a resume. Upload a shorter version." |

   - **Parser settings:** `Config::setRetainImageContent(false)`, so image bytes are dropped as they're read, and `Config::setDecodeMemoryLimit(...)`, so no single compressed stream may expand beyond a fixed size. A crafted "zip bomb" PDF then hits the cap instead of PHP's memory limit. Both are constants on the class.
   - **The decode limit is set by measurement, not guessed.** 16 MB is the starting point. The risk is a real resume getting the "damaged" message: a full-page 300 dpi scan stored with Flate compression expands to about 8 MB in greyscale and 25 MB in colour, which is over 16 MB. Before the value is fixed, two realistic PDFs under 2 MB are run through the extractor, recording the outcome and peak memory (`memory_get_peak_usage(true)`) at 16 MB and at least one other limit:
     - `photo-resume.pdf`: a text resume with a large photo. **Must be accepted.**
     - `scan-300dpi.pdf`: a full-page 300 dpi scan. **Must get the "scanned" (`TooLittleText`) message, not "damaged".**

     The results go to you before the constant is fixed. If no limit gives both the right outcomes and a safe peak, the fallback is to treat a decode-limit failure as `TooLittleText` when the parser hit the cap. The two PDFs become permanent fixtures and tests.
   - **Cleaning, in order:**
     1. Make the text valid UTF-8 by dropping invalid byte sequences (`mb_scrub`).
     2. Turn `\r\n` and `\r` into `\n`. This has to come before step 3, because `\r` is itself a control character: removing it first would turn `"PHP\rLaravel"` into `"PHPLaravel"`.
     3. Remove NUL bytes and other control characters, except tab and newline.
     4. Collapse runs of spaces and tabs into one space.
     5. Collapse three or more newlines into two.
     6. Trim.
   - **The count:** `preg_match_all('/[\p{L}\p{N}]/u', $text)`, counted after cleaning. The threshold is a class constant, `MIN_LETTERS_AND_DIGITS = 200`.
   - The extractor logs nothing from the text itself. A `Damaged` refusal logs the exception class and message at `info`, with the user id but not the file name, to help with "my PDF won't upload" reports.

7. **`ResumeUploader::upload(User $user, UploadedFile $file, ?string $title): Resume`** (`app/Services/Resumes/ResumeUploader.php`):
   1. **Quick limit check:** if the user already has 10 resumes, refuse right away, before spending time on parsing. The 422 message on `file` is "You can keep up to 10 resumes. Delete one to upload another."
   2. **Extract** the text from the upload's temporary file (call 6). A refusal here stores nothing.
   3. **Store** the file on the resume disk as `resumes/{user_id}/{uuid}.pdf`. If storing fails (`put` returns false, or throws), there's nothing to clean up, and the error becomes a 500.
   4. **Short transaction:** lock the user's row (`SELECT ... FOR UPDATE`), count the resumes again, and refuse with the same message if there are now 10. Set `is_active = true` if the user has no active resume, then save.
   5. **Any exception after step 3** (the re-check refusal, a database error, anything else): delete the stored file. If deleting fails too, log it (path and user id).
      - The re-check refusal (a `ValidationException`) is re-thrown as it is.
      - **Any other exception is never re-thrown or logged as it is.** A `QueryException`'s message contains the SQL with its bindings, which means the whole resume text. Laravel would write it to the log when reporting the 500, and show it in the response when `APP_DEBUG` is on. The uploader logs only safe details instead (exception class, SQLSTATE code if there is one, user id, stored path), then throws a new `ResumeNotSaved` exception with a fixed message ("The resume could not be saved.") and **no `previous`**, because Laravel's log includes the chained exception too. The response is the usual 500 `server_error`.
   - **"First upload becomes active" is read as "becomes active if none is active".** After the user deletes their only active resume, the next upload becomes active, so nobody ends up with resumes but no active one just from deleting and re-uploading. Uploading while another resume is active never takes the badge away from it.
   - **Why lock the user's row and not count with a lock:** Postgres can't lock rows that don't exist yet, so two parallel uploads could both count 9, or both see "no active resume". Locking the one `users` row makes every upload and activation for that user wait in line, and only for the few milliseconds of the transaction, never during parsing or storage.

8. **Activate** (`POST /resumes/{id}/activate`, in the controller or as a `Resume::activate()` model method, whichever the builder finds cleaner): authorize (404 if not the owner), then in one transaction:
   1. Lock the user's row.
   2. **Re-read this resume from the database.** The copy that route binding loaded may be out of date: another request may have activated or deleted it while this one waited for the lock. If it's gone, the response is 404.
   3. Set `is_active = false` on the user's currently active resume, if it's a different one.
   4. Set `is_active = true` on this one.

   Activating the resume that is already active changes nothing and returns 200. The response is built from the re-read resume.

9. **Delete** (`DELETE /resumes/{id}`): authorize, delete the row, then delete the file. If deleting the file fails or throws, log a warning with the path and resume id, and return 204 anyway. The user's data is gone from the app, and a leftover file is an ops problem, not theirs. Deleting the active resume leaves the user with none active, as you decided.

10. **Download** (`GET /resumes/{id}/file`): authorize, then stream the file from the resume disk (`Storage::disk(...)->response()` streams rather than reading the file into memory, and works the same on S3). Headers:
    - `Content-Type: application/pdf`
    - `Content-Disposition: inline; filename="<title>.pdf"`, with the title reduced to safe ASCII for `filename` and the full title in `filename*` (RFC 6266), so a title with quotes or non-Latin letters can't break the header
    - `X-Content-Type-Options: nosniff`
    - `Cache-Control: private, no-store`

    If the row exists but the file is missing from the disk, return 404 `not_found` and log a warning.

11. **API Resource** (`ResumeResource`): `id`, `title`, `is_active`, `parse_status`, `parsed_data`, `created_at`, `updated_at`, and `raw_text` on every endpoint that returns a single resume (upload, detail and activate). This matches the application endpoints, and lets the Resumes page show the extracted text right after an upload. `file_path` is never sent: the client downloads through `/file`. The list leaves out `raw_text`, the same way the application list leaves out its long texts, and isn't paginated because there are at most 10.

12. **Ownership:** a `ResumePolicy` with `view`, `download`, `activate` and `delete`, each owner-only and denying as 404 (ADR 0009), like `ApplicationPolicy`. The list is built from `$user->resumes()`. Routes use `whereUuid('resume')`.

13. **Rate limit:** a new `resume-uploads` limiter of **20 uploads per hour per user**, keyed by user id, on `POST /resumes` only. A person trying a few exports of their resume never notices it. A script hitting the parser every few seconds does. Over the limit, the response is the usual 429 `too_many_requests` with `Retry-After`.

14. **PHP upload limits:**
    - **Docker:** a new `backend/docker/php/uploads.ini` (`upload_max_filesize = 8M`, `post_max_size = 10M`), copied by the Dockerfile into `$PHP_INI_DIR/conf.d/`. It has to sit under `backend/` because the image is built with `./backend` as its build context. The root `docker/` folder is outside it.
    - **CI tests:** `setup-php` gets `ini-values: upload_max_filesize=8M, post_max_size=10M`.
    - **CI image check:** the `docker` job tags the backend image it builds and runs `php -r` inside it, failing the job unless `upload_max_filesize` is at least 8M and `post_max_size` at least 10M.
    - **Pest guard:** `tests/Unit/PhpUploadLimitsTest.php` fails if the PHP running the tests has lower limits, with a message naming the `php.ini` to edit (`php_ini_loaded_file()`). `php artisan serve` uses the same `php.ini` as the test run, so this catches a misconfigured machine.
    - **README:** a line under Prerequisites with the two settings for native PHP.

15. **Dependencies:** `smalot/pdfparser` (MIT, pure PHP, named in the spec). No other new packages.

16. **Docs:** ADR 0010 covers the download endpoint, the `file_path` name, the user-row lock and the 422 for over-10 MB bodies on the upload route. The README gets a Resumes section in the same style as Applications, with endpoints, limits and refusal messages, plus a curl example that uploads a PDF with `-F`.

17. **Docker Compose volume:** a named volume `resume-files`, mounted at `/app/storage/app/private` on the `api` service. A named volume lives inside Docker's own storage, not on the Windows drive, so ADR 0002's slowness with bind mounts doesn't apply. The queue worker doesn't need it: the spec sends the AI only the resume text (§9.4), so the Week 6 job reads `raw_text`, not the file. **Check before merging:** upload a PDF in the full Docker stack, run `docker compose up --build`, and download the same PDF successfully.

## What gets built

| Area | Files |
|---|---|
| Migration | `create_resumes_table` (table, index, partial unique index) |
| Model and enum | `app/Models/Resume.php` (casts: `parse_status` enum, `parsed_data` array, `is_active` bool), `app/Enums/ResumeParseStatus.php`, `User::resumes()` |
| Services | `app/Services/Resumes/PdfTextExtractor.php`, `UnreadablePdf.php` (exception + reason enum), `ResumeNotSaved.php`, `ResumeUploader.php` |
| HTTP | `ResumeController` (index, store, show, destroy), `ResumeFileController` (download), activate as a controller action or invokable, `StoreResumeRequest`, `ResumeResource`, `ResumePolicy`, routes |
| Errors | `ApiExceptionRenderer`: `PostTooLargeException` on the upload route |
| Config | `config/filesystems.php` (`resume_disk`), `.env.example` (`RESUME_DISK=local`), `AppServiceProvider` (`resume-uploads` limiter) |
| PHP limits | `backend/docker/php/uploads.ini`, `backend/Dockerfile`, `.github/workflows/ci.yml` (ini-values, image check) |
| Compose | `docker-compose.yml` (`resume-files` volume on `api`) |
| Factory | `ResumeFactory` (writes a small fake file to the faked disk so download and delete have something to act on) |
| Tests | see below, plus `tests/Fixtures/pdfs/` |
| Docs | `docs/decisions/0010-resume-file-download.md`, `README.md` |

## Tests (Pest, against `jobtrack_test`)

All HTTP tests use `Storage::fake()` on the resume disk.

- **Fixtures** (`tests/Fixtures/pdfs/`, each a few KB, committed with a short `README.md` saying how each was made):
  - `normal.pdf`: a one-page text resume with well over 200 letters and digits, including some non-Latin text (e.g. a Malay name with an accent, a few Chinese characters), so the `\p{L}` count and UTF-8 handling are tested for real.
  - `scanned.pdf`: a page that is only an image.
  - `locked.pdf`: the normal one, encrypted with a user password.
  - `damaged.pdf`: the normal one, truncated partway through.
  - `photo-resume.pdf` and `scan-300dpi.pdf`: the two decode-limit PDFs from call 6, each under 2 MB.
  - Over-size cases use `UploadedFile::fake()->create('big.pdf', 2049, 'application/pdf')`, not committed files.
- **PdfTextExtractor (unit):** normal → text; scanned → `TooLittleText`; locked → `Locked`; damaged → `Damaged`; `photo-resume.pdf` → text; `scan-300dpi.pdf` → `TooLittleText`, not `Damaged`. Cleaning removes NUL and control bytes, fixes invalid UTF-8, and normalises newlines and spaces. `"PHP\rLaravel"` comes out as two words. The count is exactly at the 199/200 boundary, with non-Latin letters counted.
- **Upload (feature):**
  - 201 with the resource; the file exists on the faked disk at the stored path; `parse_status` is `Pending`.
  - The first upload is active, the second isn't; after the active one is deleted, the next upload is active.
  - Title defaults from the file name, and a blank title does too.
  - Each refusal (missing file, not a PDF, a `.pdf` that is really text, over 2 MB, PHP's size error codes, locked, damaged, scanned) gives 422 with the right message, **and leaves no file and no row**.
  - The 11th upload is refused, with no file stored.
  - The 21st upload in an hour gets 429.
- **Cleanup (`tests/Feature/Resumes/`, on `ResumeUploader`, because it uses the database):** make the save fail after the file is stored with a real `QueryException` (for example a model event that runs a bad query, whichever is simplest). Then assert:
  - the file is gone;
  - a `ResumeNotSaved` exception came through, with no previous exception;
  - **the resume text appears nowhere in the log**, checked by capturing every log entry, including the one from reporting the exception.

  Also check the case where the re-check inside the lock refuses.
- **Activate:** switches the active resume; activating the active one is a no-op; there's never more than one active (assert the count). A direct insert of a second active row fails, which proves the index exists. A resume deleted after route binding but before the lock gives 404, which shows the re-read works.
- **Delete:** the row and file are gone, and the response is 204; a file-delete failure still gives 204 and logs a warning (use a disk mock that throws).
- **Download:** the owner gets the bytes with all four headers; a missing file gives 404.
- **Ownership:** another user gets 404 on show, download, activate and delete, and their resumes never appear in the list. No token gives 401 on every endpoint.
- **Error format:** a `PostTooLargeException` on `POST /api/v1/resumes` gives 422 with `fields.file`; on another route it gives 413 `http_error`.
- **PHP limits:** the Pest guard (call 14).

## Risks and how they're handled

| Risk | Handling |
|---|---|
| A crafted PDF exhausts memory or CPU | Decode memory limit (set by measurement, call 6), no image content kept, the 2 MB file cap and 20 uploads an hour per user. A fatal memory error can't be caught, but the caps make it unlikely; the request dies alone, and nothing was stored |
| smalot reads some valid PDFs poorly (unusual fonts give empty or garbled text) | Garbled text that still has 200 letters is accepted and shown in the detail view, so the user can see what was read. Empty text is refused with the "export from Word or Google Docs" advice |
| An orphaned file after a failed delete or a failed cleanup | Logged with the path, for removal by hand. Rare, and invisible to the user |
| Account deletion later leaves files behind (the database cascade deletes rows, not files) | Noted here and in ADR 0010 for whichever feature adds account deletion |
| A developer's native PHP still has a 2M limit | The Pest guard fails with the `php.ini` path to edit |
| S3 behaves differently from the local disk in production | All access goes through the `Storage` facade with the configured disk. Week 9 adds `league/flysystem-aws-s3-v3`, and its smoke test uploads and downloads one PDF |
| A real resume with a large image or a Flate-compressed scan hits the decode limit and gets "damaged" | Measured on two realistic PDFs before the limit is fixed (call 6); both stay as fixtures |
| Resume text leaks into logs or a debug response through a database error | `ResumeNotSaved` replaces the original exception; a test captures the log (call 7) |

## Left to the builder

- Exact class layout within the table above: whether activate lives on the model or the controller, and how `UnreadablePdf` carries its reason.
- How the fixtures are produced (any free tool, e.g. LibreOffice for the PDF and `qpdf` for encryption), as long as the fixtures README records it.
- The wording of log messages.
- How the CI image check is scripted, as long as it fails the job when either limit is too low.
