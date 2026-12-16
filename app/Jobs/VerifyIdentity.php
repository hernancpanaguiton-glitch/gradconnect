<?php

namespace App\Jobs;

use App\Models\IdVerification;
use App\Services\IdVerificationService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/** Reads an applicant's photo and activates, refuses or queues the account. */
class VerifyIdentity implements ShouldQueue
{
    use Queueable;

    // A second run would spend another AI call; a failure goes to an admin.
    public int $tries = 1;

    // Must exceed AiChatClient's tries x both providers' time limits.
    public int $timeout = 240;

    public function __construct(public int $idVerificationId) {}

    public function handle(IdVerificationService $service): void
    {
        $claim = IdVerification::find($this->idVerificationId);

        if ($claim !== null) {
            $service->process($claim);
        }
    }

    /** Nobody should wait on a check that crashed. */
    public function failed(?\Throwable $e): void
    {
        $claim = IdVerification::find($this->idVerificationId);

        if ($claim?->status === IdVerification::CHECKING) {
            app(IdVerificationService::class)->sendToAdmin($claim, IdVerificationService::UNAVAILABLE);
        }
    }
}
