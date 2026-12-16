<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The school's official list of ID numbers. Registration is verified
        // against it, so each row also says which role its holder may claim:
        // the printed ID only shows a category such as "College Faculty".
        Schema::create('school_id_records', function (Blueprint $table) {
            $table->id();
            $table->string('id_number')->unique();
            $table->string('last_name');
            $table->string('first_name');
            $table->string('role');
            $table->foreignId('department_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('school_id_records');
    }
};
