<?php

namespace App\Policies;

use App\Models\Resume;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Only the owner may see or change a resume. Anyone else gets a 404, exactly as if the
 * id didn't exist, so ids can't be probed (ADR 0009).
 *
 * Laravel finds this class by name (Resume -> ResumePolicy).
 */
class ResumePolicy
{
    public function view(User $user, Resume $resume): Response
    {
        return $this->ownerOnly($user, $resume);
    }

    public function download(User $user, Resume $resume): Response
    {
        return $this->ownerOnly($user, $resume);
    }

    public function activate(User $user, Resume $resume): Response
    {
        return $this->ownerOnly($user, $resume);
    }

    public function delete(User $user, Resume $resume): Response
    {
        return $this->ownerOnly($user, $resume);
    }

    private function ownerOnly(User $user, Resume $resume): Response
    {
        return $resume->user_id === $user->id
            ? Response::allow()
            : Response::denyAsNotFound();
    }
}
