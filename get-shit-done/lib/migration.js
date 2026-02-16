/**
 * Legacy Migration Module for GSD Agent Handoff System
 *
 * Migrates legacy agent-history.json files to the database format.
 * Supports multiple legacy file locations and provides validation,
 * estimation, and batching for safe migration.
 *
 * Legacy file patterns:
 * - '.planning/debug/agent-history.json' (gtd-debugger pattern)
 * - '.planning/agent-history.json' (root pattern)
 * - '~/.claude/get-shit-done/agent-history.json' (global pattern)
 *
 * Key features:
 * - validateLegacyFile(): Check legacy file structure and validity
 * - estimateMigrationTokens(): Calculate token cost of migration
 * - migrateFromLegacy(): Convert JSON to database with batching
 * - findLegacyFiles(): Discover all legacy agent-history.json files
 * - autoMigrate(): Orchestrate full migration workflow
 *
 * @module get-shit-done/lib/migration
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { randomUUID } = require('crypto');
const { initDatabase } = require('./database');
const { writeCheckpoint } = require('./checkpoint-writer');
const { validateCheckpointV3 } = require('./validation');
const tokenCounter = require('./token-counter');

/**
 * Legacy file locations to check
 */
const LEGACY_FILE_PATTERNS = [
  '.planning/debug/agent-history.json',
  '.planning/agent-history.json',
  path.join(os.homedir(), '.claude/get-shit-done/agent-history.json')
];

/**
 * Default batch size for migration processing
 */
const DEFAULT_BATCH_SIZE = 10;

/**
 * Validates a legacy agent-history.json file.
 *
 * Checks file existence, readability, and JSON structure.
 * Validates that file contains an array of checkpoint-like objects.
 *
 * @param {string} cwd - Current working directory
 * @param {string} filepath - Absolute path to legacy file
 * @returns {{valid: boolean, entry_count: number, errors: Array<string>, warnings: Array<string>}}
 *
 * @example
 * const result = validateLegacyFile(process.cwd(), '/path/to/agent-history.json');
 * if (result.valid) {
 *   console.log(`Valid file with ${result.entry_count} entries`);
 * } else {
 *   console.error('Errors:', result.errors);
 * }
 */
function validateLegacyFile(cwd, filepath) {
  const errors = [];
  const warnings = [];

  // Check file exists
  if (!fs.existsSync(filepath)) {
    return {
      valid: false,
      entry_count: 0,
      errors: [`File not found: ${filepath}`],
      warnings
    };
  }

  // Check file is readable
  try {
    fs.accessSync(filepath, fs.constants.R_OK);
  } catch (err) {
    return {
      valid: false,
      entry_count: 0,
      errors: [`File not readable: ${filepath}`],
      warnings
    };
  }

  // Try to parse JSON
  let data;
  try {
    const content = fs.readFileSync(filepath, 'utf8');
    data = JSON.parse(content);
  } catch (err) {
    return {
      valid: false,
      entry_count: 0,
      errors: [`Invalid JSON: ${err.message}`],
      warnings
    };
  }

  // Validate structure - must be array
  if (!Array.isArray(data)) {
    return {
      valid: false,
      entry_count: 0,
      errors: ['Invalid structure: expected array of checkpoint objects'],
      warnings
    };
  }

  const entryCount = data.length;

  // Validate array has content
  if (entryCount === 0) {
    warnings.push('File is empty (no entries to migrate)');
  }

  // Sample validation of first entry structure
  if (entryCount > 0) {
    const firstEntry = data[0];

    // Check for expected legacy fields
    const expectedFields = ['timestamp', 'agent_type', 'work_summary'];
    for (const field of expectedFields) {
      if (!(field in firstEntry)) {
        warnings.push(`Missing expected field: ${field}`);
      }
    }

    // Check for context object
    if (!firstEntry.context && !firstEntry.context_for_resume) {
      warnings.push('Missing context/context_for_resume field');
    }
  }

  return {
    valid: errors.length === 0,
    entry_count: entryCount,
    errors,
    warnings
  };
}

/**
 * Estimates token cost of migrating a legacy file.
 *
 * Loads and parses the legacy file, stringifies content,
 * and estimates tokens using the token counter module.
 *
 * @param {string} cwd - Current working directory
 * @param {string} filepath - Absolute path to legacy file
 * @returns {{estimated_tokens: number, entries: number, recommended_batch_size: number}}
 * @throws {Error} If file cannot be read or parsed
 *
 * @example
 * const estimate = estimateMigrationTokens(process.cwd(), '/path/to/agent-history.json');
 * console.log(`Estimated tokens: ${estimate.estimated_tokens}`);
 * console.log(`Entries: ${estimate.entries}`);
 * console.log(`Recommended batch size: ${estimate.recommended_batch_size}`);
 */
function estimateMigrationTokens(cwd, filepath) {
  // Load and parse legacy file
  const content = fs.readFileSync(filepath, 'utf8');
  const data = JSON.parse(content);

  if (!Array.isArray(data)) {
    throw new Error('Invalid legacy file: expected array');
  }

  const entryCount = data.length;

  // Stringify content for token estimation
  const contentString = JSON.stringify(data);

  // Estimate tokens
  let estimatedTokens;
  try {
    // Try SDK-based counting first
    const countResult = tokenCounter.countTokens(contentString);
    // countTokens returns a Promise, but we're in sync context
    // Use estimateTokens as fallback
    estimatedTokens = tokenCounter.estimateTokens(contentString);
  } catch (err) {
    // Fallback to estimation
    estimatedTokens = tokenCounter.estimateTokens(contentString);
  }

  // Recommend batch size based on entry count
  // Target: process in batches of ~10 unless very small
  let recommendedBatchSize = DEFAULT_BATCH_SIZE;
  if (entryCount < 5) {
    recommendedBatchSize = entryCount;
  } else if (entryCount > 100) {
    recommendedBatchSize = 20;
  }

  return {
    estimated_tokens: estimatedTokens,
    entries: entryCount,
    recommended_batch_size: recommendedBatchSize
  };
}

/**
 * Migrates a legacy agent-history.json file to the database.
 *
 * Validates the file, loads entries, maps legacy fields to checkpoint
 * schema, and writes checkpoints to the database. Supports batching
 * for large files and dry-run mode for preview.
 *
 * Legacy format mapping:
 * - timestamp -> checkpointed_at (if not set by writeCheckpoint)
 * - agent_type -> agent_type
 * - work_summary -> work_summary
 * - context -> context_for_resume
 * - files -> files_modified
 * - decisions -> decisions_made
 *
 * @param {string} cwd - Current working directory
 * @param {string} filepath - Absolute path to legacy file
 * @param {Object} options - Migration options
 * @param {boolean} [options.dryRun=false] - Preview mode, don't write to database
 * @param {number} [options.batchSize=DEFAULT_BATCH_SIZE] - Number of entries per batch
 * @param {string} [options.threadId] - Thread UUID (creates new if not provided)
 * @returns {{migrated_count: number, failed_count: number, thread_id: string|null, first_checkpoint_id: string|null, last_checkpoint_id: string|null, warnings: Array<string>}}
 * @throws {Error} If validation fails or database write fails
 *
 * @example
 * const result = await migrateFromLegacy(process.cwd(), '/path/to/agent-history.json', {
 *   dryRun: true
 * });
 * console.log(`Would migrate ${result.migrated_count} entries`);
 *
 * @example
 * const result = await migrateFromLegacy(process.cwd(), '/path/to/agent-history.json', {
 *   threadId: 'my-thread-123'
 * });
 * console.log(`Migrated ${result.migrated_count} entries to thread ${result.thread_id}`);
 */
async function migrateFromLegacy(cwd, filepath, options = {}) {
  const {
    dryRun = false,
    batchSize = DEFAULT_BATCH_SIZE,
    threadId = null
  } = options;

  // Validate file
  const validation = validateLegacyFile(cwd, filepath);

  if (!validation.valid) {
    throw new Error(`Legacy file validation failed:\n${validation.errors.join('\n')}`);
  }

  // Load and parse legacy file
  const content = fs.readFileSync(filepath, 'utf8');
  const entries = JSON.parse(content);

  if (entries.length === 0) {
    return {
      migrated_count: 0,
      failed_count: 0,
      thread_id: threadId,
      first_checkpoint_id: null,
      last_checkpoint_id: null,
      warnings: validation.warnings
    };
  }

  // Create thread if not provided
  let targetThreadId = threadId;
  if (!targetThreadId) {
    const { createThread } = require('./thread-manager');
    const phaseNumber = '00'; // Legacy migration phase
    const phaseName = 'legacy-migration';
    targetThreadId = createThread(cwd, phaseNumber, phaseName);
  }

  // Migration tracking
  let processed = 0;
  let succeeded = 0;
  let failed = 0;
  let skipped = 0;
  const warnings = [...validation.warnings];
  let firstCheckpointId = null;
  let lastCheckpointId = null;
  let parentCheckpointId = null;

  // Process entries in batches
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    processed++;

    // Map legacy fields to v3 checkpoint schema
    const checkpointData = {
      checkpoint_id: randomUUID(),
      agent_id: entry.agent_id || randomUUID(),
      agent_type: entry.agent_type || 'gsd-executor',
      phase: entry.phase || null,
      plan: entry.plan || null,
      work_summary: entry.work_summary || entry.summary || 'Legacy migration entry',
      pending_tasks: entry.pending_tasks || entry.next_steps || [],
      context_for_resume: entry.context_for_resume || entry.context || {},
      decisions_made: entry.decisions || entry.decisions_made || null,
      files_modified: entry.files || entry.files_modified || null,
      thread_id: targetThreadId,
      parent_checkpoint_id: parentCheckpointId
    };

    // Skip if dry run
    if (dryRun) {
      skipped++;
      if (i === 0) firstCheckpointId = checkpointData.checkpoint_id;
      lastCheckpointId = checkpointData.checkpoint_id;
      parentCheckpointId = checkpointData.checkpoint_id;
      continue;
    }

    // Write checkpoint
    try {
      // Validate against v3 schema
      validateCheckpointV3(checkpointData);

      // Write to database
      const result = await writeCheckpoint(cwd, checkpointData);

      succeeded++;

      // Track checkpoint IDs
      if (succeeded === 1) {
        firstCheckpointId = result.checkpoint_id;
      }
      lastCheckpointId = result.checkpoint_id;
      parentCheckpointId = result.checkpoint_id;

      // Log progress
      if (succeeded % batchSize === 0) {
        console.error(`[migration] Migrated ${succeeded}/${entries.length} entries`);
      }
    } catch (err) {
      failed++;
      warnings.push(`Entry ${i}: ${err.message}`);
      console.error(`[migration] Failed to migrate entry ${i}: ${err.message}`);
    }
  }

  console.error(`[migration] Complete: ${succeeded} succeeded, ${failed} failed, ${skipped} skipped`);

  return {
    migrated_count: succeeded,
    failed_count: failed,
    thread_id: targetThreadId,
    first_checkpoint_id: firstCheckpointId,
    last_checkpoint_id: lastCheckpointId,
    warnings
  };
}

/**
 * Finds legacy agent-history.json files in known locations.
 *
 * Checks all known legacy file patterns and returns status for each.
 *
 * @param {string} cwd - Current working directory
 * @returns {Array<{filepath: string, exists: boolean, size_bytes: number|null, readable: boolean}>}
 *
 * @example
 * const files = findLegacyFiles(process.cwd());
 * files.forEach(f => {
 *   if (f.exists) {
 *     console.log(`Found: ${f.filepath} (${f.size_bytes} bytes)`);
 *   }
 * });
 */
function findLegacyFiles(cwd) {
  const results = [];

  for (const pattern of LEGACY_FILE_PATTERNS) {
    // Handle absolute paths (like ~/ pattern)
    let filepath = pattern;
    if (!path.isAbsolute(pattern)) {
      filepath = path.join(cwd, pattern);
    }

    const exists = fs.existsSync(filepath);
    let sizeBytes = null;
    let readable = false;

    if (exists) {
      try {
        const stats = fs.statSync(filepath);
        sizeBytes = stats.size;
        fs.accessSync(filepath, fs.constants.R_OK);
        readable = true;
      } catch (err) {
        // File exists but not readable
      }
    }

    results.push({
      filepath,
      exists,
      size_bytes: sizeBytes,
      readable
    });
  }

  return results;
}

/**
 * Automatically migrates all found legacy files.
 *
 * Finds legacy files, validates them, estimates cost, and optionally
 * migrates all valid files. Supports confirmation mode for safety.
 *
 * @param {string} cwd - Current working directory
 * @param {Object} options - Auto-migration options
 * @param {boolean} [options.dryRun=false] - Preview mode, don't migrate
 * @param {boolean} [options.confirm=false] - Require confirmation before migration
 * @returns {{files_found: number, files_migrated: number, total_checkpoints_migrated: number, results: Array}}
 *
 * @example
 * // Preview auto-migration
 * const preview = await autoMigrate(process.cwd(), { dryRun: true });
 * console.log(`Found ${preview.files_found} files, would migrate ${preview.files_migrated}`);
 *
 * @example
 * // Execute auto-migration
 * const result = await autoMigrate(process.cwd(), { confirm: true });
 * console.log(`Migrated ${result.total_checkpoints_migrated} checkpoints from ${result.files_migrated} files`);
 */
async function autoMigrate(cwd, options = {}) {
  const { dryRun = false, confirm = false } = options;

  // Find legacy files
  const files = findLegacyFiles(cwd);
  const validFiles = files.filter(f => f.exists && f.readable);

  const results = [];
  let totalCheckpointsMigrated = 0;

  for (const file of validFiles) {
    // Validate file
    const validation = validateLegacyFile(cwd, file.filepath);

    if (!validation.valid) {
      results.push({
        filepath: file.filepath,
        status: 'invalid',
        errors: validation.errors
      });
      continue;
    }

    // Estimate migration cost
    const estimate = estimateMigrationTokens(cwd, file.filepath);

    const fileResult = {
      filepath: file.filepath,
      status: 'pending',
      entry_count: validation.entry_count,
      estimated_tokens: estimate.estimated_tokens
    };

    // If confirm or dry run, just return summary
    if (confirm || dryRun) {
      fileResult.status = 'preview';
      fileResult.recommended_batch_size = estimate.recommended_batch_size;
      results.push(fileResult);
      continue;
    }

    // Migrate file
    try {
      const migrationResult = await migrateFromLegacy(cwd, file.filepath, {
        dryRun,
        batchSize: estimate.recommended_batch_size
      });

      fileResult.status = 'migrated';
      fileResult.migrated_count = migrationResult.migrated_count;
      fileResult.failed_count = migrationResult.failed_count;
      fileResult.thread_id = migrationResult.thread_id;

      totalCheckpointsMigrated += migrationResult.migrated_count;

      results.push(fileResult);
    } catch (err) {
      fileResult.status = 'error';
      fileResult.error = err.message;
      results.push(fileResult);
    }
  }

  return {
    files_found: files.length,
    files_migrated: results.filter(r => r.status === 'migrated').length,
    total_checkpoints_migrated: totalCheckpointsMigrated,
    results
  };
}

module.exports = {
  // Constants
  LEGACY_FILE_PATTERNS,
  DEFAULT_BATCH_SIZE,

  // Functions
  validateLegacyFile,
  estimateMigrationTokens,
  migrateFromLegacy,
  findLegacyFiles,
  autoMigrate
};
