<?php

namespace App\Models;

use App\Jobs\ExtractCareerHistory;
use App\Jobs\GenerateResumeEmbedding;
use App\Jobs\ScoreJobMatchesForProfile;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Resume extends Model
{
    use HasFactory;

    protected $fillable = [
        'graduate_profile_id', 'original_filename', 'path', 'mime_type',
        'size_bytes', 'extracted_text', 'is_primary', 'source',
        'embedding_status', 'embedded_at', 'career_status', 'career_suggestions',
    ];

    /**
     * Never serialize the résumé's full text, its storage path, or the raw
     * pgvector column: this model is nested inside employer-facing payloads
     * (applicant lists, AI matches), and extracted_text is the whole résumé.
     *
     * @var array<int, string>
     */
    protected $hidden = ['embedding', 'extracted_text', 'path', 'career_suggestions'];

    protected function casts(): array
    {
        return [
            'is_primary' => 'boolean',
            'embedded_at' => 'datetime',
            'career_suggestions' => 'array',
        ];
    }

    public function graduateProfile(): BelongsTo
    {
        return $this->belongsTo(GraduateProfile::class);
    }

    /**
     * Embed this résumé, read the career history in it and, when it is the
     * one matching uses, find the graduate's jobs. Every page built on matches depends on this happening
     * by itself.
     */
    public function queueProcessing(): void
    {
        $next = [];

        // Once per upload: this also runs on every profile save, and must not
        // bring back suggestions the graduate already dealt with.
        if ($this->source === 'uploaded' && $this->career_status === null) {
            $this->update(['career_status' => 'reading']);
            $next[] = new ExtractCareerHistory($this->id);
        }

        if ($this->is_primary) {
            $next[] = new ScoreJobMatchesForProfile($this->graduate_profile_id);
        }

        GenerateResumeEmbedding::withChain($next)->dispatch($this->id);
    }

    public function markEmbedded(): void
    {
        $this->update(['embedding_status' => 'done', 'embedded_at' => now()]);
    }

    public function markFailed(): void
    {
        $this->update(['embedding_status' => 'failed']);
    }
}
