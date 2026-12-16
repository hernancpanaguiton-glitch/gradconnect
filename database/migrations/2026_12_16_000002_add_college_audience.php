<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = ['announcements', 'events', 'surveys'];

    public function up(): void
    {
        foreach (self::TABLES as $name) {
            // Null means every college, which is what existing rows were for.
            // Restricted: nulling it out would open a college's items to all.
            Schema::table($name, function (Blueprint $table) {
                $table->foreignId('department_id')->nullable()->constrained()->restrictOnDelete();
            });
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->dropConstrainedForeignId('department_id');
            });
        }
    }
};
