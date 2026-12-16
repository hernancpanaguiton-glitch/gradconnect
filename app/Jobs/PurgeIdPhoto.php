<?php

namespace App\Jobs;

use App\Models\IdVerification;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Storage;

/**
 * Deletes an ID photo nobody acted on. Queued with a 30-day delay when the
 * photo is uploaded, because the servers run a queue worker but no scheduler.
 */
class PurgeIdPhoto implements ShouldQueue
{
    use Queueable;

    public const DAYS = 30;

    public function __construct(public string $path) {}

    public function handle(): void
    {
        $disk = Storage::disk('local');

        // The sync queue ignores delays, so check the age as well.
        if (! $disk->exists($this->path) || $disk->lastModified($this->path) > now()->subDays(self::DAYS)->timestamp) {
            return;
        }

        $disk->delete($this->path);
        IdVerification::where('photo_path', $this->path)->update(['photo_path' => null]);
    }
}
