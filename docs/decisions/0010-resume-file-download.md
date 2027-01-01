# 0010. Resume files are private, and downloaded through the API

Date: 2027-01-01
Status: Accepted

## Context

Users upload their resume as a PDF (spec M3). Spec §8 has endpoints to upload, list, activate and delete resumes, but none to get the original file back. The spec's `resumes` table has a `file_url` column, which suggests a link to the file.

A resume holds a name, a phone number, an address and a work history. Anyone who gets hold of a link to it can read all of that.

## Decision

**Add `GET /api/v1/resumes/{id}/file`**, which streams the PDF to its owner. It needs the owner's token, and anyone else gets a 404 ([ADR 0009](0009-other-users-records-are-404.md)).

- The headers are `Content-Type: application/pdf`, `Content-Disposition: inline` with the title as the file name, `X-Content-Type-Options: nosniff` and `Cache-Control: private, no-store`.
- A browser can't send the token from a plain link, so the frontend fetches the file and opens it as a blob.

**The column is `file_path`, not `file_url`.** It holds a path on the disk named by `RESUME_DISK`, and is never sent to the client. The disk must be private.

Uploading raised four more questions, decided here too:

- **The user's row is locked while a resume is saved or activated.** Otherwise two requests at once could both count 9 resumes, or both find no active one. A partial unique index also allows only one active resume per user.
- **Every resume over 2 MB gets the same answer:** a 422 on `file` with our 2 MB message. PHP drops a request over 10 MB before any route runs, which is normally a 413. On this route it becomes the same 422. Other routes keep the 413.
- **Each compressed part of a PDF may expand to 2 MB at most,** and the text may be 50,000 characters at most. A 214 KB PDF that expands to 60 MB of text ran out of memory at 16 MB. The [measurements](../../backend/tests/Fixtures/pdfs/README.md#why-the-decode-limit-is-2-mb) explain the value.
- **A failed save never logs the database error,** because its message contains the whole resume text. A generic error replaces it.

## Alternatives considered

- **A public URL with a random name.** The simplest for the frontend, but the link works for anyone, for as long as the file exists. It stays in browser history, and it can be forwarded.
- **A signed URL that expires.** Safer, and a plain link would work. But until it expires it still works for anyone who has it, and the local and S3 disks would each need their own setup. Files of 2 MB at most are cheap to send through the API.
- **No download.** It matches spec §8, but users couldn't check which version of their resume they uploaded.

## Consequences

- The spec's §8 table gains one row, and its `file_url` column becomes `file_path`. The PDF still has to be updated.
- Every download goes through PHP. That's fine at this size, but would need another look for much bigger files.
- **Known limitation:** the 2 MB limit is per compressed part, not per file. A crafted PDF with hundreds of large pages can still use up the memory of the request that reads it. Uploading needs an account and is limited to 20 an hour.
- Deleting a user deletes their `resumes` rows but not their files. Whichever feature adds account deletion must delete the files too.
- Week 9 adds `league/flysystem-aws-s3-v3` and sets `RESUME_DISK=s3`. No other code changes.
