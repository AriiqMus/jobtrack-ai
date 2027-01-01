<?php

namespace App\Models;

use App\Enums\ResumeParseStatus;
use Database\Factories\ResumeFactory;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * A resume PDF uploaded by one user, with the text read from it (spec §7.2, M3).
 *
 * @property string $id
 * @property string $user_id
 * @property string $title
 * @property string $file_path
 * @property string $raw_text
 * @property array<string, mixed>|null $parsed_data
 * @property ResumeParseStatus $parse_status
 * @property bool $is_active
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class Resume extends Model
{
    /** @use HasFactory<ResumeFactory> */
    use HasFactory, HasUuids;

    /**
     * Columns that create() and fill() may set. The owner, the active flag and the parse
     * results are left out on purpose: they never come from request input.
     *
     * @var list<string>
     */
    protected $fillable = [
        'title',
        'file_path',
        'raw_text',
    ];

    /**
     * Columns the list loads: everything except the text, which only the detail view
     * shows, and file_path, which is never sent.
     *
     * @var list<string>
     */
    public const LIST_COLUMNS = [
        'id', 'user_id', 'title', 'parsed_data', 'parse_status', 'is_active', 'created_at', 'updated_at',
    ];

    /**
     * Same defaults as the migration, so a model fresh from create() already has them.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'parse_status' => 'Pending',
        'is_active' => false,
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'parsed_data' => 'array',
            'parse_status' => ResumeParseStatus::class,
            'is_active' => 'boolean',
        ];
    }

    /**
     * Where resume files are kept: the private local folder, or S3-compatible storage in
     * production. All access to the files goes through here.
     */
    public static function disk(): FilesystemAdapter
    {
        /** @var FilesystemAdapter $disk */
        $disk = Storage::disk(config('filesystems.resume_disk'));

        return $disk;
    }

    /**
     * Make this the user's active resume in place of the current one, and return it as
     * stored.
     *
     * The user's row is locked first (SELECT ... FOR UPDATE), so this user's uploads and
     * activations happen one at a time. This resume is then re-read, because another
     * request may have changed or deleted it in the meantime.
     *
     * @throws ModelNotFoundException when it has been deleted
     */
    public function activate(): self
    {
        return DB::transaction(function (): self {
            User::query()->lockForUpdate()->findOrFail($this->user_id);
            $resume = self::query()->findOrFail($this->id);

            if (! $resume->is_active) {
                // The old one first: the database allows only one active at any moment.
                self::query()
                    ->where('user_id', $resume->user_id)
                    ->where('is_active', true)
                    ->update(['is_active' => false]);

                $resume->is_active = true;
                $resume->save();
            }

            return $resume;
        });
    }

    /**
     * Delete the resume, then its file. In this order, a failure can only leave a file
     * without a row, which the user never sees, and not a resume whose file is missing. A
     * leftover file is logged, so it can be removed by hand.
     */
    public function deleteWithFile(): void
    {
        $this->delete();

        try {
            $deleted = self::disk()->delete($this->file_path);
        } catch (Throwable) {
            $deleted = false;
        }

        if (! $deleted) {
            Log::warning('Resume file not deleted', ['resume_id' => $this->id, 'path' => $this->file_path]);
        }
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
