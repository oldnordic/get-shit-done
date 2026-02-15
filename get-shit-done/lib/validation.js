/**
 * Checkpoint validation module using ajv JSON Schema validator.
 *
 * Provides validation functions for checkpoint data structures to ensure
 * all saved checkpoints conform to the expected schema, preventing
 * database corruption and enabling reliable handoffs between agents.
 */

const Ajv = require('ajv');
const checkpointSchema = require('../schemas/checkpoint-v1.json');

// Create ajv instance with allErrors for comprehensive validation messages
const ajv = new Ajv({ allErrors: true });

// Compile the validator once for reuse
const _validate = ajv.compile(checkpointSchema);

/**
 * Returns the compiled ajv validator for external use.
 *
 * Use this if you need raw ajv validation results or want to
 * integrate validation into a larger workflow.
 *
 * @returns {Function} Compiled ajv validate function
 */
function compileValidator() {
  return _validate;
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
  const valid = _validate(data);

  if (!valid) {
    // Format all errors into readable messages
    const errors = _validate.errors.map((err) => {
      const path = err.instancePath || 'root';
      return `${path}: ${err.message}`;
    });

    throw new Error(`Checkpoint validation failed:\n${errors.join('\n')}`);
  }

  return true;
}

module.exports = {
  compileValidator,
  validateCheckpoint
};
