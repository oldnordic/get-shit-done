/**
 * Checkpoint validation module using ajv JSON Schema validator.
 *
 * Provides validation functions for checkpoint data structures to ensure
 * all saved checkpoints conform to the expected schema, preventing
 * database corruption and enabling reliable handoffs between agents.
 */

const Ajv = require('ajv');
const checkpointSchemaV1 = require('../schemas/checkpoint-v1.json');
const checkpointSchemaV2 = require('../schemas/checkpoint-v2.json');
const checkpointSchemaV3 = require('../schemas/checkpoint-v3.json');
const checkpointSchemaV4 = require('../schemas/checkpoint-v4.json');
const checkpointSchemaV5 = require('../schemas/checkpoint-v5.json');

// Create ajv instance with allErrors for comprehensive validation messages
// and format validation for date-time strings
const ajv = new Ajv({ allErrors: true, formats: { 'date-time': true } });

// Compile the validators once for reuse
const _validateV1 = ajv.compile(checkpointSchemaV1);
const _validateV2 = ajv.compile(checkpointSchemaV2);
const _validateV3 = ajv.compile(checkpointSchemaV3);
const _validateV4 = ajv.compile(checkpointSchemaV4);
const _validateV5 = ajv.compile(checkpointSchemaV5);

/**
 * Returns the compiled ajv validator for external use.
 *
 * Use this if you need raw ajv validation results or want to
 * integrate validation into a larger workflow.
 *
 * @returns {Function} Compiled ajv validate function
 */
function compileValidator() {
  return _validateV1;
}

/**
 * Returns the compiled v2 ajv validator for external use.
 *
 * Use this if you need raw ajv validation results for v2 checkpoints.
 *
 * @returns {Function} Compiled ajv validate function for v2
 */
function compileValidatorV2() {
  return _validateV2;
}

/**
 * Returns the compiled v3 ajv validator for external use.
 *
 * Use this if you need raw ajv validation results for v3 checkpoints.
 *
 * @returns {Function} Compiled ajv validate function for v3
 */
function compileValidatorV3() {
  return _validateV3;
}

/**
 * Returns the compiled v4 ajv validator for external use.
 *
 * Use this if you need raw ajv validation results for v4 checkpoints.
 *
 * @returns {Function} Compiled ajv validate function for v4
 */
function compileValidatorV4() {
  return _validateV4;
}

/**
 * Returns the compiled v5 ajv validator for external use.
 *
 * Use this if you need raw ajv validation results for v5 checkpoints.
 *
 * @returns {Function} Compiled ajv validate function for v5
 */
function compileValidatorV5() {
  return _validateV5;
}

/**
 * Validates a checkpoint object against the checkpoint-v1 schema.
 *
 * Throws an Error with human-readable messages if validation fails.
 * Returns true if validation passes.
 *
 * @param {object} data - The checkpoint data to validate
 * @returns {true} If validation passes
 * @throws {Error} If validation fails, with all error messages joined by newline
 *
 * @example
 *   // Valid checkpoint - returns true
 *   validateCheckpoint({
 *     agent_id: '123e4567-e89b-12d3-a456-426614174000',
 *     agent_type: 'gsd-executor',
 *     work_summary: 'Completed task 1',
 *     pending_tasks: ['task 2'],
 *     context_for_resume: { task: 2 }
 *   });
 *
 * @example
 *   // Invalid checkpoint - throws Error
 *   validateCheckpoint({ agent_id: 'test' });
 *   // Error: /agent_type: must be equal to one of the allowed values
 *   //        /work_summary: must have required property 'work_summary'
 */
function validateCheckpoint(data) {
  const valid = _validateV1(data);

  if (!valid) {
    // Format all errors into readable messages
    const errors = _validateV1.errors.map((err) => {
      const path = err.instancePath || 'root';
      return `${path}: ${err.message}`;
    });

    throw new Error(`Checkpoint validation failed:\n${errors.join('\n')}`);
  }

  return true;
}

/**
 * Validates a checkpoint object against the checkpoint-v2 schema.
 *
 * V2 schema extends v1 with error context fields:
 * - last_error (string, nullable): Error message from failure
 * - failed_step (string, nullable): Name of operation that failed
 * - retry_count (integer, nullable): Number of retry attempts
 *
 * Throws an Error with human-readable messages if validation fails.
 * Returns true if validation passes.
 *
 * @param {object} data - The checkpoint data to validate
 * @returns {true} If validation passes
 * @throws {Error} If validation fails, with all error messages joined by newline
 *
 * @example
 *   // Valid v2 checkpoint - returns true
 *   validateCheckpointV2({
 *     agent_id: '123e4567-e89b-12d3-a456-426614174000',
 *     agent_type: 'gsd-executor',
 *     work_summary: 'Failed during task execution',
 *     pending_tasks: ['task 2'],
 *     context_for_resume: { task: 2 },
 *     last_error: 'Database connection timeout',
 *     failed_step: 'connect_to_db',
 *     retry_count: 3
 *   });
 *
 * @example
 *   // Invalid v2 checkpoint - throws Error
 *   validateCheckpointV2({ agent_id: 'test' });
 *   // Error: /agent_type: must be equal to one of the allowed values
 *   //        /work_summary: must have required property 'work_summary'
 */
function validateCheckpointV2(data) {
  const valid = _validateV2(data);

  if (!valid) {
    // Format all errors into readable messages
    const errors = _validateV2.errors.map((err) => {
      const path = err.instancePath || 'root';
      return `${path}: ${err.message}`;
    });

    throw new Error(`Checkpoint v2 validation failed:\n${errors.join('\n')}`);
  }

  return true;
}

/**
 * Validates a checkpoint object against the checkpoint-v3 schema.
 *
 * V3 schema extends v2 with thread coordination fields:
 * - thread_id (string, nullable): UUID linking checkpoint to a thread
 * - parent_checkpoint_id (string, nullable): UUID linking checkpoint to parent
 *
 * Thread-based coordination enables multiple agents (researcher, planner, executor)
 * to work on the same phase via thread_id linking, maintaining coherent narrative
 * across agent type transitions.
 *
 * Throws an Error with human-readable messages if validation fails.
 * Returns true if validation passes.
 *
 * @param {object} data - The checkpoint data to validate
 * @returns {true} If validation passes
 * @throws {Error} If validation fails, with all error messages joined by newline
 *
 * @example
 *   // Valid v3 checkpoint - returns true
 *   validateCheckpointV3({
 *     agent_id: '123e4567-e89b-12d3-a456-426614174000',
 *     agent_type: 'gsd-executor',
 *     work_summary: 'Working on phase 05',
 *     pending_tasks: ['task 2'],
 *     context_for_resume: { task: 2 },
 *     thread_id: 'abc123-def4-5678-90ab-cdef12345678',
 *     parent_checkpoint_id: null
 *   });
 *
 * @example
 *   // Invalid v3 checkpoint - throws Error
 *   validateCheckpointV3({ agent_id: 'test' });
 *   // Error: /agent_type: must be equal to one of the allowed values
 *   //        /work_summary: must have required property 'work_summary'
 */
function validateCheckpointV3(data) {
  const valid = _validateV3(data);

  if (!valid) {
    // Format all errors into readable messages
    const errors = _validateV3.errors.map((err) => {
      const path = err.instancePath || 'root';
      return `${path}: ${err.message}`;
    });

    throw new Error(`Checkpoint v3 validation failed:\n${errors.join('\n')}`);
  }

  return true;
}

/**
 * Validates a checkpoint object against the checkpoint-v4 schema.
 *
 * V4 schema extends v3 with state verification fields:
 * - self_check (object, nullable): Verification metadata including:
 *   - verified_at: ISO timestamp of verification
 *   - files: Array of verified file metadata (path, exists, hash, size, mtime)
 *   - git: Git repository state (commit_hash, branch, HEAD_at_write, working_tree_clean, staged_files)
 *
 * State verification ensures checkpoint claims accurately reflect filesystem
 * and repository reality, preventing state drift corruption.
 *
 * Throws an Error with human-readable messages if validation fails.
 * Returns true if validation passes.
 *
 * @param {object} data - The checkpoint data to validate
 * @returns {true} If validation passes
 * @throws {Error} If validation fails, with all error messages joined by newline
 *
 * @example
 *   // Valid v4 checkpoint - returns true
 *   validateCheckpointV4({
 *     agent_id: '123e4567-e89b-12d3-a456-426614174000',
 *     agent_type: 'gsd-executor',
 *     work_summary: 'Working on phase 06',
 *     pending_tasks: ['task 2'],
 *     context_for_resume: { task: 2 },
 *     thread_id: 'abc123-def4-5678-90ab-cdef12345678',
 *     parent_checkpoint_id: null,
 *     self_check: {
 *       verified_at: '2026-02-16T08:00:00Z',
 *       files: [{ path: '/path/to/file.js', exists: true, hash: 'abc123...', size: 1234 }],
 *       git: { commit_hash: 'def456...', branch: 'main', HEAD_at_write: 'def456...', working_tree_clean: true, staged_files: [] }
 *     }
 *   });
 *
 * @example
 *   // Invalid v4 checkpoint - throws Error
 *   validateCheckpointV4({ agent_id: 'test' });
 *   // Error: /agent_type: must be equal to one of the allowed values
 *   //        /work_summary: must have required property 'work_summary'
 */
function validateCheckpointV4(data) {
  const valid = _validateV4(data);

  if (!valid) {
    // Format all errors into readable messages
    const errors = _validateV4.errors.map((err) => {
      const path = err.instancePath || 'root';
      return `${path}: ${err.message}`;
    });

    throw new Error(`Checkpoint v4 validation failed:\n${errors.join('\n')}`);
  }

  return true;
}

/**
 * Validates a checkpoint object against the checkpoint-v5 schema.
 *
 * V5 schema extends v4 with compaction and time travel fields:
 * - compacted_from (array, nullable): List of source checkpoint IDs merged into this summary
 * - compacted_at (string, nullable): ISO timestamp when compaction occurred
 * - is_summary (boolean): Marks this checkpoint as a summary created by compaction
 * - rolled_back_from (string, nullable): Source checkpoint ID that was rolled back to
 * - rollback_branch (string, nullable): Branch name created for rollback exploration
 * - restored_at (string, nullable): ISO timestamp when checkpoint was restored via rollback
 *
 * Compaction enables progressive checkpoint merging to control token growth in
 * long-running agent threads. Time travel enables checkpoint rollback for debugging
 * and exploration of alternative code paths.
 *
 * Throws an Error with human-readable messages if validation fails.
 * Returns true if validation passes.
 *
 * @param {object} data - The checkpoint data to validate
 * @returns {true} If validation passes
 * @throws {Error} If validation fails, with all error messages joined by newline
 *
 * @example
 *   // Valid v5 summary checkpoint - returns true
 *   validateCheckpointV5({
 *     agent_id: '123e4567-e89b-12d3-a456-426614174000',
 *     agent_type: 'gsd-executor',
 *     work_summary: 'Summary of tasks 1-10',
 *     pending_tasks: ['task 11'],
 *     context_for_resume: { task: 11 },
 *     thread_id: 'abc123-def4-5678-90ab-cdef12345678',
 *     compacted_from: ['aaa111-b222-c333-d444-e55555555555', 'bbb222-c333-d444-e555-f66666666666'],
 *     compacted_at: '2026-02-16T12:00:00Z',
 *     is_summary: true
 *   });
 *
 * @example
 *   // Valid v5 rollback checkpoint - returns true
 *   validateCheckpointV5({
 *     agent_id: '123e4567-e89b-12d3-a456-426614174000',
 *     agent_type: 'gsd-executor',
 *     work_summary: 'Rolled back to checkpoint abc123...',
 *     pending_tasks: ['Continue work from rollback'],
 *     context_for_resume: { task: 11 },
 *     rolled_back_from: 'abc123-def4-5678-90ab-cdef12345678',
 *     rollback_branch: 'gsd/rollback/abc123de',
 *     restored_at: '2026-02-16T13:00:00Z'
 *   });
 *
 * @example
 *   // Invalid v5 checkpoint - throws Error
 *   validateCheckpointV5({ agent_id: 'test' });
 *   // Error: /agent_type: must be equal to one of the allowed values
 *   //        /work_summary: must have required property 'work_summary'
 */
function validateCheckpointV5(data) {
  const valid = _validateV5(data);

  if (!valid) {
    // Format all errors into readable messages
    const errors = _validateV5.errors.map((err) => {
      const path = err.instancePath || 'root';
      return `${path}: ${err.message}`;
    });

    throw new Error(`Checkpoint v5 validation failed:\n${errors.join('\n')}`);
  }

  return true;
}

module.exports = {
  compileValidator,
  compileValidatorV2,
  compileValidatorV3,
  compileValidatorV4,
  compileValidatorV5,
  validateCheckpoint,
  validateCheckpointV2,
  validateCheckpointV3,
  validateCheckpointV4,
  validateCheckpointV5
};
