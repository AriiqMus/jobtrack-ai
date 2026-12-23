<?php

namespace App\Models;

use App\Enums\ApplicationSource;
use App\Enums\ApplicationStatus;
use Carbon\CarbonImmutable;
use Database\Factories\ApplicationFactory;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * A job application tracked by one user (spec §7.2, M2).
 *
 * @property string $id
 * @property string $user_id
 * @property string $company
 * @property string $job_title
 * @property string|null $location
 * @property string|null $job_url
 * @property ApplicationSource|null $source
 * @property int|null $salary_min
 * @property int|null $salary_max
 * @property ApplicationStatus $status
 * @property Carbon|null $date_applied
 * @property CarbonImmutable|null $interview_at
 * @property string|null $job_description
 * @property string|null $notes
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class Application extends Model
{
    /** @use HasFactory<ApplicationFactory> */
    use HasFactory, HasUuids;

    /**
     * Columns that create() and fill() may set. user_id is left out on purpose: the
     * owner always comes from the logged-in user, never from request input.
     *
     * @var list<string>
     */
    protected $fillable = [
        'company',
        'job_title',
        'location',
        'job_url',
        'source',
        'salary_min',
        'salary_max',
        'status',
        'date_applied',
        'interview_at',
        'job_description',
        'notes',
    ];

    /**
     * Columns the list loads: everything except the two long texts, which only the
     * detail view shows.
     *
     * @var list<string>
     */
    public const LIST_COLUMNS = [
        'id', 'user_id', 'company', 'job_title', 'location', 'job_url', 'source',
        'salary_min', 'salary_max', 'status', 'date_applied', 'interview_at',
        'created_at', 'updated_at',
    ];

    /**
     * Columns the list can be ordered by (?ordering=company, or -company for descending).
     *
     * @var list<string>
     */
    public const SORTABLE = ['created_at', 'updated_at', 'date_applied', 'company', 'job_title'];

    /**
     * Same default as the migration, so a model fresh from create() already has it.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'status' => 'Saved',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'status' => ApplicationStatus::class,
            'source' => ApplicationSource::class,
            'salary_min' => 'integer',
            'salary_max' => 'integer',
            'date_applied' => 'date',
            'interview_at' => 'immutable_datetime',
        ];
    }

    /**
     * Store interview_at as the same instant in UTC. Laravel's date cast on its own
     * formats the value without its offset, so "10:00+08:00" would be saved as
     * "10:00 UTC", eight hours late. This is the one place that converts it, for
     * create and edit alike.
     *
     * @return Attribute<CarbonImmutable|null, string|null>
     */
    protected function interviewAt(): Attribute
    {
        return Attribute::make(
            set: function (string|DateTimeInterface|null $value): ?string {
                if ($value === null) {
                    return null;
                }

                $instant = $value instanceof DateTimeInterface
                    ? CarbonImmutable::instance($value)
                    : CarbonImmutable::parse($value);

                return $this->fromDateTime($instant->utc());
            },
        );
    }

    /**
     * Create an application for $owner with its first history row (from null to the
     * starting status), in one transaction. A missing or null status means Saved.
     *
     * Week 8: schedule the follow-up reminder here when created as Applied.
     *
     * @param  array<string, mixed>  $attributes  validated fields; user_id is ignored
     */
    public static function createFor(User $owner, array $attributes): self
    {
        return DB::transaction(function () use ($owner, $attributes): self {
            $application = new self($attributes);
            $application->user_id = $owner->id; // not fillable, so set directly
            $application->status = $attributes['status'] ?? ApplicationStatus::Saved;
            $application->fillDateAppliedIfApplying();
            $application->save();

            $application->recordStatusChange(null, $application->status);

            // Reload, so columns the caller didn't send are present (as null) too.
            return $application->refresh();
        });
    }

    /**
     * Move to $to and write one history row, in one transaction. Returns false, and
     * writes nothing, when the application already has that status.
     *
     * The row is re-read with a lock (SELECT ... FOR UPDATE), so a second change to
     * the same application waits for this one, and "from" is always the status
     * actually stored, even if this model instance is out of date.
     *
     * Week 8: schedule the follow-up reminder here when moving to Applied.
     */
    public function changeStatus(ApplicationStatus $to): bool
    {
        return DB::transaction(function () use ($to): bool {
            $locked = self::query()->lockForUpdate()->findOrFail($this->id);
            $from = $locked->status;
            $changed = $from !== $to;

            if ($changed) {
                $locked->status = $to;
                $locked->fillDateAppliedIfApplying();
                $locked->save();
                $locked->recordStatusChange($from, $to);
            }

            // Bring this instance up to date with what is stored.
            $this->setRawAttributes($locked->getAttributes(), true);

            return $changed;
        });
    }

    /**
     * An application that becomes Applied without a date gets today's date in the
     * users' timezone. A date the user entered is never overwritten.
     */
    private function fillDateAppliedIfApplying(): void
    {
        if ($this->status === ApplicationStatus::Applied && $this->date_applied === null) {
            $this->date_applied = Carbon::parse(now(config('app.user_timezone'))->toDateString());
        }
    }

    private function recordStatusChange(?ApplicationStatus $from, ApplicationStatus $to): void
    {
        $this->statusHistory()->create([
            'from_status' => $from,
            'to_status' => $to,
            'changed_at' => now(),
        ]);
    }

    /**
     * Narrow a query by the list filters. Null values mean "not given" and are skipped.
     *
     * @param  Builder<Application>  $query
     * @param  array<string, mixed>  $filters  validated status, source, search, date_from, date_to
     */
    public function scopeFilter(Builder $query, array $filters): void
    {
        $query
            ->when($filters['status'] ?? null, fn (Builder $q, string $status) => $q->where('status', $status))
            ->when($filters['source'] ?? null, fn (Builder $q, string $source) => $q->where('source', $source))
            ->when($filters['date_from'] ?? null, fn (Builder $q, string $from) => $q->where('date_applied', '>=', $from))
            ->when($filters['date_to'] ?? null, fn (Builder $q, string $to) => $q->where('date_applied', '<=', $to))
            ->when($filters['search'] ?? null, fn (Builder $q, string $search) => $q->whereAny(
                ['company', 'job_title'],
                'ilike',
                '%'.self::escapeLike($search).'%',
            ));
    }

    /**
     * Order by a validated ?ordering value ("company", or "-company" for descending).
     * Null means newest update first. id always breaks ties, so pages never repeat or
     * skip rows when several share a value.
     *
     * @param  Builder<Application>  $query
     */
    public function scopeOrderByParam(Builder $query, ?string $ordering): void
    {
        $ordering ??= '-updated_at';
        $direction = str_starts_with($ordering, '-') ? 'desc' : 'asc';
        $column = ltrim($ordering, '-');

        if ($column === 'date_applied') {
            // Applications without a date go last either way. Safe to put in raw SQL:
            // the column name comes from the validated list, never from the client.
            $query->orderByRaw("date_applied {$direction} nulls last");
        } else {
            $query->orderBy($column, $direction);
        }

        $query->orderBy('id', $direction);
    }

    /**
     * Make % and _ (and the escape character \ itself) match literally in LIKE/ILIKE,
     * where they would otherwise mean "anything" and "any one character". Postgres
     * uses \ as the escape character, so it is escaped first.
     */
    private static function escapeLike(string $value): string
    {
        return str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $value);
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Newest first. id breaks ties, because rows written in the same second share a
     * changed_at.
     *
     * @return HasMany<StatusHistory, $this>
     */
    public function statusHistory(): HasMany
    {
        return $this->hasMany(StatusHistory::class)
            ->orderByDesc('changed_at')
            ->orderByDesc('id');
    }
}
