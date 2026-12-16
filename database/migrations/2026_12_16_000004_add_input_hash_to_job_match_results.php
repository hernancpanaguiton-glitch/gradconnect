<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('job_match_results', function (Blueprint $table) {
            // Fingerprint of the text that was scored; unchanged text is not scored again.
            $table->string('input_hash', 64)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('job_match_results', function (Blueprint $table) {
            $table->dropColumn('input_hash');
        });
    }
};
