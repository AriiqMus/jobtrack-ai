<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

/**
 * A job seeker's account (spec §7.2).
 *
 * @property string $id
 * @property string $full_name
 * @property string $email
 * @property string $password
 * @property int $follow_up_days
 * @property bool $email_reminders
 */
class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasUuids, Notifiable;

    /**
     * Columns that create() and fill() may set. Anything else (such as id) is ignored.
     *
     * @var list<string>
     */
    protected $fillable = [
        'full_name',
        'email',
        'password',
        'follow_up_days',
        'email_reminders',
    ];

    /**
     * Same defaults as the migration. Without these, a model fresh from create() has null
     * here until it is reloaded, because the database fills its defaults in on its own side.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'follow_up_days' => 7,
        'email_reminders' => true,
    ];

    /**
     * Never included when the model is turned into an array or JSON.
     *
     * @var list<string>
     */
    protected $hidden = [
        'password',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'password' => 'hashed', // bcrypt on assignment, never stored in plain text
            'follow_up_days' => 'integer',
            'email_reminders' => 'boolean',
        ];
    }

    /**
     * @return HasMany<Application, $this>
     */
    public function applications(): HasMany
    {
        return $this->hasMany(Application::class);
    }

    /**
     * @return HasMany<Resume, $this>
     */
    public function resumes(): HasMany
    {
        return $this->hasMany(Resume::class);
    }

    /**
     * Store email trimmed and lower-cased, so "Ann@X.com " and "ann@x.com" are one account.
     *
     * @return Attribute<string, string>
     */
    protected function email(): Attribute
    {
        return Attribute::make(
            set: fn (string $value) => strtolower(trim($value)),
        );
    }
}
