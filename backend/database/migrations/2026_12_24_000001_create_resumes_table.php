<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Uploaded resumes (spec §7.2). Each belongs to one user and is deleted with them; the PDF
 * itself is on the resume disk, at file_path. parse_status holds the string values of the
 * ResumeParseStatus enum; the allowed values are enforced in PHP, not by Postgres.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('resumes', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('title', 100);
            $table->string('file_path', 500); // a path on the resume disk, not a URL
            $table->text('raw_text');
            $table->jsonb('parsed_data')->nullable(); // filled by the AI from Week 6
            $table->string('parse_status', 20)->default('Pending');
            $table->boolean('is_active')->default(false);
            $table->timestampsTz();

            $table->index(['user_id', 'created_at']); // the list
        });

        // At most one active resume per user, even if two requests arrive at once. The
        // schema builder has no partial indexes (an index with a WHERE), hence the SQL.
        DB::statement('CREATE UNIQUE INDEX resumes_one_active_per_user ON resumes (user_id) WHERE is_active');
    }

    public function down(): void
    {
        Schema::dropIfExists('resumes');
    }
};
