<?php

namespace App\Http\Resources;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * The JSON form of a user. Listing fields here, instead of returning the model, means a new
 * column never reaches API clients by accident.
 *
 * @mixin User
 */
class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'full_name' => $this->full_name,
            'email' => $this->email,
            'follow_up_days' => $this->follow_up_days,
            'email_reminders' => $this->email_reminders,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
