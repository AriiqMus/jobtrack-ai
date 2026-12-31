<?php

namespace App\Services\Resumes;

use Smalot\PdfParser\Config;
use Smalot\PdfParser\Parser;
use Throwable;

/**
 * Turns a resume PDF into clean text, or throws UnreadablePdf with the reason it can't.
 * Plain PHP with no framework code, so it can be tested without Laravel.
 */
final class PdfTextExtractor
{
    /** Fewer than this after cleaning means a scan or a nearly empty file. */
    public const MIN_LETTERS_AND_DIGITS = 200;

    /** The most bytes one compressed stream may expand to, so a crafted PDF can't use up PHP's memory. */
    public const DECODE_MEMORY_LIMIT = 16 * 1024 * 1024;

    /**
     * @throws UnreadablePdf
     */
    public function extract(string $path): string
    {
        $config = new Config;
        $config->setRetainImageContent(false);
        $config->setDecodeMemoryLimit(self::DECODE_MEMORY_LIMIT);

        try {
            $text = (new Parser([], $config))->parseFile($path)->getText();
        } catch (Throwable $e) {
            // smalot throws a plain Exception for every problem, so its message is the only clue.
            $reason = str_contains($e->getMessage(), 'Secured pdf')
                ? UnreadablePdfReason::Locked
                : UnreadablePdfReason::Damaged;

            throw UnreadablePdf::because($reason, $e);
        }

        return $this->checkEnoughText(self::clean($text));
    }

    /**
     * @throws UnreadablePdf
     */
    public function checkEnoughText(string $clean): string
    {
        if (self::countLettersAndDigits($clean) < self::MIN_LETTERS_AND_DIGITS) {
            throw UnreadablePdf::because(UnreadablePdfReason::TooLittleText);
        }

        return $clean;
    }

    /**
     * The order matters: valid UTF-8 first, because Postgres refuses anything else, and
     * carriage returns become newlines before the other control characters are removed,
     * or the words on either side of them would be joined.
     */
    public static function clean(string $text): string
    {
        $text = mb_scrub($text, 'UTF-8');
        $text = str_replace(["\r\n", "\r"], "\n", $text);
        $text = (string) preg_replace('/[\x00-\x08\x0B-\x1F\x7F]/', '', $text);
        $text = (string) preg_replace('/[ \t]+/', ' ', $text);
        $text = (string) preg_replace('/\n{3,}/', "\n\n", $text);

        return trim($text);
    }

    /** Letters and digits in any language, not just A to Z. */
    public static function countLettersAndDigits(string $text): int
    {
        return (int) preg_match_all('/[\p{L}\p{N}]/u', $text);
    }
}
