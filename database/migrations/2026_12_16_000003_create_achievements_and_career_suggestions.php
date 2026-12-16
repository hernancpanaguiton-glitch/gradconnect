<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('achievements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('graduate_profile_id')->constrained()->cascadeOnDelete();
            $table->string('title');
            $table->string('issuer')->nullable();
            $table->date('date_awarded')->nullable();
            $table->timestamps();
        });

        Schema::table('resumes', function (Blueprint $table) {
            // null = not read yet, then reading|ready|none|failed|done
            $table->string('career_status')->nullable();
            // Jobs and achievements found, waiting for the graduate's review.
            $table->json('career_suggestions')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('achievements');
        Schema::table('resumes', fn (Blueprint $table) => $table->dropColumn(['career_status', 'career_suggestions']));
    }
};
