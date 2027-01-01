<?php

use App\Services\Resumes\PdfTextExtractor;
use App\Services\Resumes\UnreadablePdf;
use App\Services\Resumes\UnreadablePdfReason;

/*
 * Pure PHP: these tests need neither Laravel nor the database. The PDFs are real files;
 * tests/Fixtures/pdfs/README.md says what each one is for.
 */

/** Run the callback and return the UnreadablePdf it throws. */
function unreadablePdfFrom(callable $callback): UnreadablePdf
{
    try {
        $callback();
    } catch (UnreadablePdf $e) {
        return $e;
    }

    throw new RuntimeException('Expected UnreadablePdf, but nothing was thrown.');
}

/** One line of PDF page content that shows $text. */
function pdfLine(string $text): string
{
    return "BT /F1 12 Tf 50 700 Td ({$text}) Tj ET\n";
}

/** A one-page PDF with the given page content, compressed. */
function pdfWithContent(string $content): string
{
    $stream = (string) gzcompress($content, 9);

    $objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
        '<< /Filter /FlateDecode /Length '.strlen($stream)." >>\nstream\n".$stream."\nendstream",
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];

    $pdf = "%PDF-1.4\n";
    $table = "0000000000 65535 f \n";
    foreach ($objects as $index => $object) {
        $table .= sprintf("%010d 00000 n \n", strlen($pdf));
        $pdf .= ($index + 1)." 0 obj\n".$object."\nendobj\n";
    }

    return $pdf."xref\n0 6\n".$table."trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n".strlen($pdf)."\n%%EOF\n";
}

it('extracts the text of a normal resume', function () {
    $text = (new PdfTextExtractor)->extract(fixture('pdfs/normal.pdf'));

    expect($text)
        ->toContain('Nurul Aisyah Rahmán')
        ->toContain('中文')
        ->toContain('Platypus Cloud Platform');
});

it('refuses a PDF it cannot use, with the reason', function (string $file, UnreadablePdfReason $reason) {
    $e = unreadablePdfFrom(fn () => (new PdfTextExtractor)->extract(fixture('pdfs/'.$file)));

    // The exception may be reported, so its own message is only ever the reason's name.
    expect($e->reason)->toBe($reason)
        ->and($e->getMessage())->toBe($reason->name);
})->with([
    'scanned' => ['scanned.pdf', UnreadablePdfReason::TooLittleText],
    'locked' => ['locked.pdf', UnreadablePdfReason::Locked],
    'damaged' => ['damaged.pdf', UnreadablePdfReason::Damaged],
]);

it('accepts a resume with a large photo', function () {
    expect((new PdfTextExtractor)->extract(fixture('pdfs/photo-resume.pdf')))->toContain('Platypus Cloud Platform');
});

it('refuses a full-page 300 dpi scan as too little text, not damaged', function () {
    $e = unreadablePdfFrom(fn () => (new PdfTextExtractor)->extract(fixture('pdfs/scan-300dpi.pdf')));

    expect($e->reason)->toBe(UnreadablePdfReason::TooLittleText);
});

it('stops expanding a small PDF that holds a huge amount of data', function () {
    $path = (string) tempnam(sys_get_temp_dir(), 'pdf');
    // The parser silences PHP's "insufficient memory" warning at the limit, but Pest would still show it.
    set_error_handler(fn () => true, E_WARNING);

    try {
        // Real text, 3 MB of drawing that shows nothing, then a marker past the 2 MB limit.
        file_put_contents($path, pdfWithContent(
            str_repeat(pdfLine('Platypus Cloud Platform engineer'), 10)
            .str_repeat("0 0 m\n", intdiv(3 * 1024 * 1024, 6))
            .pdfLine('PastTheLimit')
        ));

        expect(filesize($path))->toBeLessThan(100 * 1024);

        $text = (new PdfTextExtractor)->extract($path);

        expect($text)->toContain('Platypus Cloud Platform')
            ->and($text)->not->toContain('PastTheLimit');
    } finally {
        restore_error_handler();
        unlink($path);
    }
});

it('refuses a PDF with far more text than a resume', function () {
    $path = (string) tempnam(sys_get_temp_dir(), 'pdf');

    try {
        file_put_contents($path, pdfWithContent(str_repeat(pdfLine('Platypus Cloud Platform engineer'), 2000)));

        $e = unreadablePdfFrom(fn () => (new PdfTextExtractor)->extract($path));

        expect($e->reason)->toBe(UnreadablePdfReason::TooMuchText);
    } finally {
        unlink($path);
    }
});

it('tells the user what to do about each reason', function () {
    expect(UnreadablePdfReason::Locked->message())
        ->toBe('This PDF is password-protected or locked. Export a new copy without protection and upload it again.')
        ->and(UnreadablePdfReason::Damaged->message())
        ->toBe("This file couldn't be read as a PDF. Try exporting it again.")
        ->and(UnreadablePdfReason::TooLittleText->message())
        ->toBe("We couldn't find enough text in this PDF. Scanned resumes aren't supported yet; export it from Word or Google Docs as a PDF instead.")
        ->and(UnreadablePdfReason::TooMuchText->message())
        ->toBe('This PDF has too much text for a resume. Upload a shorter version.');
});

it('turns carriage returns into newlines before removing control characters', function () {
    expect(PdfTextExtractor::clean("PHP\rLaravel"))->toBe("PHP\nLaravel")
        ->and(PdfTextExtractor::clean("a\r\nb"))->toBe("a\nb");
});

it('removes NUL and other control characters but keeps tabs and newlines', function () {
    // The tab survives as whitespace, then collapses to a space.
    expect(PdfTextExtractor::clean("A\0B\x07C\tD\nE"))->toBe("ABC D\nE");
});

it('drops invalid UTF-8', function () {
    $clean = PdfTextExtractor::clean("ok \xC3\x28 ok");

    expect(mb_check_encoding($clean, 'UTF-8'))->toBeTrue()
        ->and($clean)->toStartWith('ok ')->toEndWith(' ok');
});

it('collapses spaces and blank lines and trims', function () {
    expect(PdfTextExtractor::clean("  a   b\n\n\n\nc  "))->toBe("a b\n\nc");
});

it('counts letters and digits in any language', function () {
    expect(PdfTextExtractor::countLettersAndDigits('Rahmán 中文 42 !!'))->toBe(10);
});

it('accepts exactly 200 letters and digits', function () {
    $text = str_repeat('aé中7 ', 50);

    expect((new PdfTextExtractor)->checkEnoughText($text))->toBe($text);
});

it('refuses 199 letters and digits', function () {
    $text = str_repeat('aé中7 ', 49).'aé中 !!';

    $e = unreadablePdfFrom(fn () => (new PdfTextExtractor)->checkEnoughText($text));

    expect($e->reason)->toBe(UnreadablePdfReason::TooLittleText);
});

it('accepts exactly 50,000 characters, counting characters and not bytes', function () {
    $text = str_repeat('é', 50_000);

    expect((new PdfTextExtractor)->checkNotTooMuchText($text))->toBe($text);
});

it('refuses 50,001 characters', function () {
    $e = unreadablePdfFrom(fn () => (new PdfTextExtractor)->checkNotTooMuchText(str_repeat('a', 50_001)));

    expect($e->reason)->toBe(UnreadablePdfReason::TooMuchText);
});
