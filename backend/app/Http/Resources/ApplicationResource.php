<?php

namespace App\Http\Resources;

use App\Models\Application;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * The JSON form of an application (spec decision 11). Listing fields here, instead of
 * returning the model, means a new column never reaches API clients by accident.
 * user_id is left out: the caller is always the owner.
 *
 * @mixin Application
 */
class ApplicationResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'company' => $this->company,
            'job_title' => $this->job_title,
            'location' => $this->location,
            'job_url' => $this->job_url,
            'source' => $this->source?->value,
            'salary_min' => $this->salary_min,
            'salary_max' => $this->salary_max,
            'status' => $this->status->value,
            'date_applied' => $this->date_applied?->toDateString(),
            'interview_at' => $this->interview_at?->toIso8601String(),
            // Left out when the query didn't select them: the list skips these long texts.
            'job_description' => $this->whenHas('job_description'),
            'notes' => $this->whenHas('notes'),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
            // Only when loaded, so the list never runs one history query per row.
            'status_history' => StatusHistoryResource::collection($this->whenLoaded('statusHistory')),
        ];
    }
}
