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

it('tells the user what to do about each reason', function () {
    expect(UnreadablePdfReason::Locked->message())
        ->toBe('This PDF is password-protected or locked. Export a new copy without protection and upload it again.')
        ->and(UnreadablePdfReason::Damaged->message())
        ->toBe("This file couldn't be read as a PDF. Try exporting it again.")
        ->and(UnreadablePdfReason::TooLittleText->message())
        ->toBe("We couldn't find enough text in this PDF. Scanned resumes aren't supported yet; export it from Word or Google Docs as a PDF instead.");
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
