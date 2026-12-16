<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Storage;

/** One applicant's ID (or an employer's business permit) and how its check went. */
class IdVerification extends Model
{
    /** The AI is reading the photo. */
    public const CHECKING = 'checking';

    /** Did not pass; the applicant may try again. */
    public const FAILED = 'failed';

    /** Waiting for an administrator. */
    public const REVIEW = 'review';

    public const VERIFIED = 'verified';

    public const REJECTED = 'rejected';

    protected $fillable = [
        'user_id', 'status', 'reason', 'claimed_number', 'company_name', 'photo_path', 'attempts',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** The photo is personal data: gone as soon as it has served its purpose. */
    public function deletePhoto(): void
    {
        if ($this->photo_path !== null) {
            Storage::disk('local')->delete($this->photo_path);
            $this->update(['photo_path' => null]);
        }
    }
}
