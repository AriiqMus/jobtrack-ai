<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Job applications (spec §7.2). Each belongs to one user and is deleted with them.
 * status and source hold the string values of the ApplicationStatus and
 * ApplicationSource enums; the allowed values are enforced in PHP, not by Postgres.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('applications', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();
            $table->string('company', 150);
            $table->string('job_title', 150);
            $table->string('location', 150)->nullable();
            $table->string('job_url', 500)->nullable();
            $table->string('source', 30)->nullable();
            $table->integer('salary_min')->nullable(); // RM per month
            $table->integer('salary_max')->nullable();
            $table->string('status', 20)->default('Saved');
            $table->date('date_applied')->nullable();
            $table->timestampTz('interview_at')->nullable();
            $table->text('job_description')->nullable();
            $table->text('notes')->nullable();
            $table->timestampsTz();

            // Both lead with user_id, so they also serve "all of this user's applications".
            $table->index(['user_id', 'status']);     // Kanban columns, status filter
            $table->index(['user_id', 'updated_at']); // default list order
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('applications');
    }
};
