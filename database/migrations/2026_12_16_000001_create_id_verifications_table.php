<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('id_verifications', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('status')->default('checking'); // checking|failed|review|verified|rejected
            $table->string('reason')->nullable();
            // What the applicant typed. It moves to users.id_number only once
            // verified, so typing someone else's number cannot reserve it.
            $table->string('claimed_number');
            $table->string('company_name')->nullable();
            $table->string('photo_path')->nullable();
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('id_verifications');
    }
};
