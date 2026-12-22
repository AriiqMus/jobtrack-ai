<?php

namespace App\Policies;

use App\Models\Application;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Only the owner may see or change an application. Anyone else gets a 404, exactly
 * as if the id didn't exist, so ids can't be probed (ADR 0009).
 *
 * Laravel finds this class by name (Application -> ApplicationPolicy).
 */
class ApplicationPolicy
{
    public function view(User $user, Application $application): Response
    {
        return $this->ownerOnly($user, $application);
    }

    public function update(User $user, Application $application): Response
    {
        return $this->ownerOnly($user, $application);
    }

    public function delete(User $user, Application $application): Response
    {
        return $this->ownerOnly($user, $application);
    }

    private function ownerOnly(User $user, Application $application): Response
    {
        return $application->user_id === $user->id
            ? Response::allow()
            : Response::denyAsNotFound();
    }
}
