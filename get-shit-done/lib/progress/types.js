/**
 * TypeScript-style type definitions for GSD Progress Tracking
 *
 * This file provides JSDoc type definitions for progress tracking entities.
 * While this is a JavaScript project, these types serve as both documentation
 * and can be used with TypeScript's JSDoc type checking.
 *
 * @module get-shit-done/lib/progress/types
 */

/**
 * Task status enum
 * @readonly
 * @enum {string}
 */
const TaskStatus = {
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  BLOCKED: 'blocked',
  FAILED: 'failed',
  SKIPPED: 'skipped'
};

/**
 * Checkpoint reason enum
 * @readonly
 * @enum {string}
 */
const CheckpointReason = {
  TOKEN_LIMIT: 'token_limit',
  CHECKPOINT_TASK: 'checkpoint_task',
  ERROR: 'error',
  HUMAN_ACTION: 'human_action',
  DECISION: 'decision',
  COMPLETION: 'completion',
  MANUAL: 'manual'
};

/**
 * Metric type enum
 * @readonly
 * @enum {string}
 */
const MetricType = {
  VELOCITY: 'velocity',
  TOKEN_EFFICIENCY: 'token_efficiency',
  COMPLETION_RATE: 'completion_rate',
  ERROR_RATE: 'error_rate',
  STALL_DETECTION: 'stall_detection'
};

/**
 * Metric unit enum
 * @readonly
 * @enum {string}
 */
const MetricUnit = {
  TASKS_PER_MINUTE: 'tasks_per_minute',
  TOKENS_PER_TASK: 'tokens_per_task',
  PERCENTAGE: 'percentage',
  COUNT: 'count',
  MINUTES: 'minutes',
  TOKENS: 'tokens'
};

/**
 * @typedef {Object} TaskProgress
 * @property {string} id - Unique identifier (UUID)
 * @property {string} phase - Phase identifier (e.g., '08', '08-real-world-feature')
 * @property {string} plan - Plan identifier (e.g., '01', '08-01')
 * @property {string} task_name - Name of the task
 * @property {TaskStatus[keyof TaskStatus]} status - Current task status
 * @property {string|null} started_at - ISO timestamp when started
 * @property {string|null} completed_at - ISO timestamp when completed
 * @property {number} token_count - Estimated token usage
 * @property {string|null} agent_id - ID of executing agent
 * @property {string|null} checkpoint_id - Associated checkpoint if resumed
 * @property {string|null} error_message - Error message if failed
 * @property {number} retry_count - Number of retry attempts
 * @property {Object} [metadata={}] - Additional task metadata
 */

/**
 * @typedef {Object} PhaseProgress
 * @property {string} phase - Phase identifier
 * @property {string|null} phase_name - Human-readable phase name
 * @property {number} total_plans - Total plans in phase
 * @property {number} completed_plans - Completed plans in phase
 * @property {number} total_tasks - Total tasks in phase
 * @property {number} completed_tasks - Completed tasks in phase
 * @property {number} blocked_tasks - Blocked tasks in phase
 * @property {number} progress_percentage - Progress (0-100)
 * @property {string|null} started_at - Phase start timestamp
 * @property {string|null} completed_at - Phase completion timestamp
 * @property {number} total_token_usage - Total tokens used in phase
 * @property {number|null} estimated_remaining_tokens - Estimated remaining tokens
 */

/**
 * @typedef {Object} CheckpointLog
 * @property {string} checkpoint_id - Checkpoint UUID
 * @property {string} timestamp - ISO timestamp
 * @property {string|null} phase - Phase at checkpoint time
 * @property {string|null} plan - Plan at checkpoint time
 * @property {number} token_count - Token count at checkpoint
 * @property {CheckpointReason[keyof CheckpointReason]} reason - Reason for checkpoint
 * @property {string|null} agent_type - Agent type that wrote checkpoint
 * @property {string|null} agent_id - Agent ID that wrote checkpoint
 * @property {string|null} pending_tasks - JSON string of pending tasks
 * @property {string|null} resumed_at - Resume timestamp (null if not resumed)
 */

/**
 * @typedef {Object} ProgressMetric
 * @property {string} metric_id - Unique metric ID (UUID)
 * @property {string} phase - Phase identifier
 * @property {MetricType[keyof MetricType]} metric_type - Type of metric
 * @property {number} metric_value - Metric value
 * @property {MetricUnit[keyof MetricUnit]|null} metric_unit - Unit of measurement
 * @property {string} recorded_at - ISO timestamp
 * @property {Object} [metadata={}] - Additional metric context
 */

/**
 * @typedef {Object} TaskProgressInput
 * @property {string} [id] - Optional ID (generated if not provided)
 * @property {string} phase - Phase identifier
 * @property {string} plan - Plan identifier
 * @property {string} task_name - Task name
 * @property {TaskStatus[keyof TaskStatus]} [status='pending'] - Task status
 * @property {string|null} [started_at=null] - Start timestamp
 * @property {string|null} [completed_at=null] - Completion timestamp
 * @property {number} [token_count=0] - Token count
 * @property {string|null} [agent_id=null] - Agent ID
 * @property {string|null} [checkpoint_id=null] - Checkpoint ID
 * @property {string|null} [error_message=null] - Error message
 * @property {number} [retry_count=0] - Retry count
 * @property {Object} [metadata={}] - Additional metadata
 */

/**
 * @typedef {Object} PhaseProgressInput
 * @property {string} phase - Phase identifier
 * @property {string|null} [phase_name=null] - Phase name
 * @property {number} [total_plans=0] - Total plans
 * @property {number} [completed_plans=0] - Completed plans
 * @property {number} [total_tasks=0] - Total tasks
 * @property {number} [completed_tasks=0] - Completed tasks
 * @property {number} [blocked_tasks=0] - Blocked tasks
 * @property {number} [progress_percentage=0] - Progress percentage
 * @property {string|null} [started_at=null] - Start timestamp
 * @property {string|null} [completed_at=null] - Completion timestamp
 * @property {number} [total_token_usage=0] - Total token usage
 * @property {number|null} [estimated_remaining_tokens=null] - Estimated remaining
 */

/**
 * @typedef {Object} CheckpointLogInput
 * @property {string} checkpoint_id - Checkpoint UUID
 * @property {string} [timestamp] - Timestamp (generated if not provided)
 * @property {string|null} [phase=null] - Phase identifier
 * @property {string|null} [plan=null] - Plan identifier
 * @property {number} token_count - Token count
 * @property {CheckpointReason[keyof CheckpointReason]} reason - Checkpoint reason
 * @property {string|null} [agent_type=null] - Agent type
 * @property {string|null} [agent_id=null] - Agent ID
 * @property {string|null} [pending_tasks=null] - Pending tasks JSON
 * @property {string|null} [resumed_at=null] - Resume timestamp
 */

/**
 * @typedef {Object} ProgressMetricInput
 * @property {string} [metric_id] - Metric ID (generated if not provided)
 * @property {string} phase - Phase identifier
 * @property {MetricType[keyof MetricType]} metric_type - Metric type
 * @property {number} metric_value - Metric value
 * @property {MetricUnit[keyof MetricUnit]|null} [metric_unit=null] - Metric unit
 * @property {string} [recorded_at] - Record timestamp (generated if not provided)
 * @property {Object} [metadata={}] - Additional metadata
 */

/**
 * @typedef {Object} TaskQueryOptions
 * @property {string|null} [phase=null] - Filter by phase
 * @property {string|null} [plan=null] - Filter by plan
 * @property {TaskStatus[keyof TaskStatus]|null} [status=null] - Filter by status
 * @property {string|null} [agent_id=null] - Filter by agent ID
 * @property {number|null} [limit=null] - Limit results
 * @property {number} [offset=0] - Offset for pagination
 * @property {string} [sort_by='started_at'] - Sort field
 * @property {'ASC'|'DESC'} [sort_order='DESC'] - Sort order
 */

/**
 * @typedef {Object} ProgressStatistics
 * @property {number} total_tasks - Total task count
 * @property {number} completed_tasks - Completed task count
 * @property {number} pending_tasks - Pending task count
 * @property {number} in_progress_tasks - In-progress task count
 * @property {number} blocked_tasks - Blocked task count
 * @property {number} failed_tasks - Failed task count
 * @property {number} skipped_tasks - Skipped task count
 * @property {number} total_tokens - Total tokens used
 * @property {number} average_tokens_per_task - Average tokens per task
 * @property {string|null} earliest_start - Earliest start timestamp
 * @property {string|null} latest_completion - Latest completion timestamp
 */

module.exports = {
  TaskStatus,
  CheckpointReason,
  MetricType,
  MetricUnit
};
