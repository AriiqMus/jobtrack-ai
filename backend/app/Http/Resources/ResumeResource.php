<?php

namespace App\Http\Resources;

use App\Models\Resume;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * The JSON form of a resume. file_path is left out: it says where we keep the file, which
 * is no business of the client. user_id is too: the caller is always the owner.
 *
 * @mixin Resume
 */
class ResumeResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'title' => $this->title,
            'is_active' => $this->is_active,
            'parse_status' => $this->parse_status->value,
            'parsed_data' => $this->parsed_data,
            // Left out when the query didn't select it: the list skips this long text.
            'raw_text' => $this->whenHas('raw_text'),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
