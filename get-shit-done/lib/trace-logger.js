/**
 * Trace Logger Wrapper - Easy API for agents to log their execution
 *
 * This is the main API agents should use to log their decisions,
 * tool calls, and outcomes. Abstracts away the database details.
 *
 * Usage:
 *   const tracer = new TraceLogger(process.cwd(), {
 *     agent_type: 'executor',
 *     agent_id: 'uuid',
 *     model_id: 'claude-opus-4-6',
 *     phase: '04',
 *     plan: '02'
 *   });
 *
 *   await tracer.logDecision('implement auth', 'use JWT', 'simple and standard');
 *   await tracer.logToolCall('Read', { file_path: 'src/auth.ts' }, result);
 *   await tracer.complete({ status: 'completed' });
 *
 * @module get-shit-done/lib/trace-logger
 */

const { randomUUID } = require('crypto');
const { initDatabase } = require('./database');

/**
 * Trace Logger class for agent execution logging
 */
class TraceLogger {
  /**
   * Create a new trace logger
   *
   * @param {string} cwd - Current working directory
   * @param {Object} config - Logger configuration
   * @param {string} config.agent_type - Type of agent (executor, planner, etc.)
   * @param {string} config.agent_id - Agent UUID
   * @param {string} config.model_id - Model identifier
   * @param {string} [config.phase] - Phase identifier
   * @param {string} [config.plan] - Plan identifier
   * @param {string} [config.parent_run_id] - Parent run for subagents
   */
  constructor(cwd, config) {
    this.cwd = cwd;
    this.config = config;
    this.db = null;
    this.runId = null;
    this.stepId = 0;
    this.startTime = Date.now();
  }

  /**
   * Initialize the trace run
   *
   * Call this at the start of agent execution.
   *
   * @returns {string} run_id
   */
  start() {
    this.db = initDatabase(this.cwd);
    const requestedRunId = this.config.run_id || null;
    if (requestedRunId) {
      const existing = this.db.prepare('SELECT run_id FROM trace_runs WHERE run_id = ?').get(requestedRunId);
      if (existing) {
        this.runId = requestedRunId;
        this.stepId = this._getLatestStepId();
        return this.runId;
      }
      this.runId = requestedRunId;
    } else {
      this.runId = randomUUID();
    }

    const now = new Date().toISOString();

    const insert = this.db.prepare(`
      INSERT INTO trace_runs (
        run_id, parent_run_id, agent_type, agent_id, model_id,
        phase, plan, started_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'running')
    `);

    insert.run(
      this.runId,
      this.config.parent_run_id || null,
      this.config.agent_type,
      this.config.agent_id,
      this.config.model_id,
      this.config.phase || null,
      this.config.plan || null,
      now
    );

    return this.runId;
  }

  /**
   * Log a decision with full audit trail
   *
   * @param {string} intent - What was being attempted
   * @param {string} choice - What was chosen
   * @param {string} why - Rationale for choice
   * @param {Object} [options] - Additional options
   * @param {Array} [options.alternatives] - Alternatives considered
   * @param {number} [options.confidence] - Confidence 0-1
   * @param {Array} [options.sources_queried] - External sources (Magellan, llmgrep)
   * @param {string} [options.plan_step] - Related plan step
   * @returns {string} decision_id
   */
  logDecision(intent, choice, why, options = {}) {
    if (!this.db) this.start();

    const decisionId = randomUUID();
    const now = new Date().toISOString();
    this.stepId++;

    // Insert into trace_decisions
    const insert = this.db.prepare(`
      INSERT INTO trace_decisions (
        decision_id, run_id, step_id, timestamp,
        intent, plan_step, choice, why, alternatives, confidence, sources_queried
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insert.run(
      decisionId,
      this.runId,
      this.stepId,
      now,
      intent,
      options.plan_step || null,
      choice,
      why,
      options.alternatives ? JSON.stringify(options.alternatives) : null,
      options.confidence || null,
      options.sources_queried ? JSON.stringify(options.sources_queried) : null
    );

    // Also log as event
    this._logEvent('decision', {
      decision_id: decisionId,
      intent,
      choice,
      confidence: options.confidence
    });

    // Low confidence decision = potential escalation point
    if (options.confidence !== undefined && options.confidence < 0.7) {
      console.error(`[trace] Low confidence decision (${(options.confidence * 100).toFixed(0)}%): ${choice}`);
    }

    return decisionId;
  }

  /**
   * Log a tool call
   *
   * @param {string} toolName - Name of tool called
   * @param {Object} args - Arguments passed to tool
   * @param {Object} result - Result returned by tool
   * @param {Object} [options] - Additional options
   * @param {number} [options.latency_ms] - Execution time
   * @param {boolean} [options.success] - Whether operation succeeded
   * @param {string} [options.error] - Error message if failed
   * @param {number} [options.tokens_in] - Input tokens
   * @param {number} [options.tokens_out] - Output tokens
   * @returns {string} event_id
   */
  logToolCall(toolName, args, result, options = {}) {
    if (!this.db) this.start();

    const eventId = randomUUID();
    const now = new Date().toISOString();
    this.stepId++;

    // Create hashes for deduplication
    const argsHash = this._hash(JSON.stringify(args));
    const resultHash = this._hash(JSON.stringify(result));

    const eventData = {
      tool_name: toolName,
      args_hash: argsHash,
      args: args,
      result_hash: resultHash,
      result: this._truncate(result),
      latency_ms: options.latency_ms || 0
    };

    this._logEvent('tool_call', eventData, {
      tokens_in: options.tokens_in || 0,
      tokens_out: options.tokens_out || 0,
      latency_ms: options.latency_ms || 0,
      success: options.success !== false,
      error_message: options.error || null
    });

    // Update aggregates
    this._updateAggregates({
      tokens_in: options.tokens_in || 0,
      tokens_out: options.tokens_out || 0,
      latency_ms: options.latency_ms || 0
    });

    return eventId;
  }

  /**
   * Log a generic event
   *
   * Public wrapper for writing custom events from integration points.
   *
   * @param {string} eventType - Event type label
   * @param {Object} data - Event payload
   * @param {Object} [options] - Optional event metrics/flags
   * @returns {string} event_id
   */
  logEvent(eventType, data = {}, options = {}) {
    if (!this.db) this.start();

    this.stepId++;
    return this._logEvent(eventType, data, options);
  }

  /**
   * Log a handoff
   *
   * @param {Object} handoff - Handover contract
   * @param {string} handoffType - Type of handoff
   * @returns {string} event_id
   */
  logHandoff(handoff, handoffType) {
    if (!this.db) this.start();

    this.stepId++;

    this._logEvent('handoff', {
      handoff_id: handoff.handover_id,
      handoff_type: handoffType,
      next_actions: handoff.next_actions,
      state_snapshot: handoff.state_snapshot
    });

    // Update handoff count
    this.db.prepare('UPDATE trace_runs SET handoff_count = handoff_count + 1 WHERE run_id = ?')
      .run(this.runId);

    return this.runId;
  }

  /**
   * Log an artifact (file, diff, benchmark, citation)
   *
   * @param {string} artifactType - Type of artifact
   * @param {Object} artifact - Artifact details
   * @returns {string} artifact_id
   */
  logArtifact(artifactType, artifact) {
    if (!this.db) this.start();

    const artifactId = randomUUID();
    const now = new Date().toISOString();
    this.stepId++;

    const insert = this.db.prepare(`
      INSERT INTO trace_artifacts (
        artifact_id, run_id, step_id, timestamp,
        artifact_type, path, hash, size_bytes, reference, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insert.run(
      artifactId,
      this.runId,
      this.stepId,
      now,
      artifactType,
      artifact.path || null,
      artifact.hash || null,
      artifact.size_bytes || null,
      artifact.reference || null,
      artifact.metadata ? JSON.stringify(artifact.metadata) : null
    );

    // Also log as event
    this._logEvent('artifact', {
      artifact_id: artifactId,
      artifact_type: artifactType,
      ...artifact
    });

    return artifactId;
  }

  /**
   * Log an error
   *
   * @param {Error} error - The error that occurred
   * @param {string} errorType - Type of error
   * @param {boolean} recoverable - Whether error is recoverable
   */
  logError(error, errorType, recoverable = true) {
    if (!this.db) this.start();

    this.stepId++;

    this._logEvent('error', {
      type: errorType,
      message: error.message,
      recoverable: recoverable,
      stack: error.stack ? error.stack.split('\n').slice(0, 5).join('\n') : null
    }, {
      success: false,
      error_message: error.message
    });

    // Update error count
    this.db.prepare('UPDATE trace_runs SET error_count = error_count + 1 WHERE run_id = ?')
      .run(this.runId);
  }

  /**
   * Complete the trace run
   *
   * @param {Object} [options] - Completion options
   * @param {string} [options.status] - Final status
   * @param {string} [options.checkpoint_id] - Associated checkpoint
   * @returns {Object} Run statistics
   */
  complete(options = {}) {
    if (!this.db) return null;

    const now = new Date().toISOString();

    const update = this.db.prepare(`
      UPDATE trace_runs
      SET completed_at = ?,
          status = ?,
          checkpoint_id = COALESCE(?, checkpoint_id)
      WHERE run_id = ?
    `);

    update.run(
      now,
      options.status || 'completed',
      options.checkpoint_id || null,
      this.runId
    );

    const stats = this.getStats();

    this.close();

    return stats;
  }

  /**
   * Close database connection without mutating run status
   */
  close() {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  /**
   * Get current run statistics
   *
   * @returns {Object} Run statistics
   */
  getStats() {
    if (!this.db) this.start();

    const stmt = this.db.prepare('SELECT * FROM trace_runs WHERE run_id = ?');
    const run = stmt.get(this.runId);

    if (!run) {
      throw new Error(`Run ${this.runId} not found`);
    }

    // Get event breakdown
    const eventsStmt = this.db.prepare(`
      SELECT event_type, COUNT(*) as count,
             SUM(tokens_in) as tokens_in,
             SUM(tokens_out) as tokens_out,
             SUM(latency_ms) as latency_ms
      FROM trace_events
      WHERE run_id = ?
      GROUP BY event_type
    `);
    const events = eventsStmt.all(this.runId);

    // Get low-confidence decisions
    const decisionsStmt = this.db.prepare(`
      SELECT * FROM trace_decisions
      WHERE run_id = ? AND confidence < 0.7
      ORDER BY confidence ASC
    `);
    const lowConfidence = decisionsStmt.all(this.runId);

    return {
      run_id: this.runId,
      agent_type: run.agent_type,
      model_id: run.model_id,
      status: run.status,
      duration_ms: Date.now() - this.startTime,
      aggregates: {
        total_steps: run.total_steps,
        total_tokens_in: run.total_tokens_in,
        total_tokens_out: run.total_tokens_out,
        total_tokens: run.total_tokens_in + run.total_tokens_out,
        total_latency_ms: run.total_latency_ms,
        handoffs: run.handoff_count,
        errors: run.error_count
      },
      events_by_type: events,
      low_confidence_decisions: lowConfidence
    };
  }

  /**
   * Get the current run ID
   *
   * @returns {string} run_id
   */
  getRunId() {
    return this.runId;
  }

  /**
   * Get the current step ID
   *
   * @returns {number} step_id
   */
  getStepId() {
    return this.stepId;
  }

  /**
   * Generate a handover and enqueue it for processing
   *
   * This is the main method for agent handoff. Creates a structured
   * handover contract and adds it to the queue for the orchestrator.
   *
   * @param {Object} params - Handover parameters
   * @param {string} params.handoff_type - Type of handoff
   * @param {string} params.goal - Current objective
   * @param {Array} params.next_actions - Next 1-3 actions
   * @param {Object} params.state_snapshot - Current state
   * @returns {Object} Handoff result with ID
   */
  async enqueueHandoff(params) {
    const { enqueueHandoff: addToQueue } = require('./orchestrator');
    const { generateHandover } = require('./handover-contract');

    // Generate handover contract
    const handoff = generateHandover({
      from_agent_id: this.config.agent_id,
      from_agent_type: this.config.agent_type,
      model_id: this.config.model_id,
      run_id: this.runId,
      step_id: this.stepId,
      handoff_type: params.handoff_type,
      goal: params.goal,
      what_was_tried: params.what_was_tried || [],
      state_snapshot: params.state_snapshot || {},
      next_actions: params.next_actions || [],
      constraints: params.constraints || [],
      risks: params.risks || [],
      unknowns: params.unknowns || [],
      human_summary: params.human_summary
    });

    // Enqueue for processing
    const queueResult = addToQueue(this.cwd, handoff);

    // Log the handoff event
    this.logHandoff(handoff, params.handoff_type);

    return {
      handoff_id: handoff.handover_id,
      queue_status: queueResult.status,
      priority: queueResult.priority
    };
  }

  // Private methods

  /**
   * Log an event to trace_events table
   */
  _logEvent(eventType, data, options = {}) {
    const eventId = randomUUID();
    const now = new Date().toISOString();

    const insert = this.db.prepare(`
      INSERT INTO trace_events (
        event_id, run_id, step_id, parent_step_id, timestamp,
        event_type, data, tokens_in, tokens_out, latency_ms, success, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insert.run(
      eventId,
      this.runId,
      this.stepId,
      null, // parent_step_id
      now,
      eventType,
      JSON.stringify(data),
      options.tokens_in || 0,
      options.tokens_out || 0,
      options.latency_ms || 0,
      options.success !== false ? 1 : 0,
      options.error_message || null
    );

    // Every trace event is a logical step in the run timeline.
    this._updateAggregates({ step_count: 1 });

    return eventId;
  }

  /**
   * Find latest step id across all step-indexed trace tables.
   *
   * @returns {number} Highest observed step id for current run
   */
  _getLatestStepId() {
    const events = this.db.prepare('SELECT COALESCE(MAX(step_id), 0) AS max_step FROM trace_events WHERE run_id = ?').get(this.runId).max_step;
    const decisions = this.db.prepare('SELECT COALESCE(MAX(step_id), 0) AS max_step FROM trace_decisions WHERE run_id = ?').get(this.runId).max_step;
    const artifacts = this.db.prepare('SELECT COALESCE(MAX(step_id), 0) AS max_step FROM trace_artifacts WHERE run_id = ?').get(this.runId).max_step;
    return Math.max(events || 0, decisions || 0, artifacts || 0);
  }

  /**
   * Update run aggregates
   */
  _updateAggregates(deltas) {
    const updates = [];
    const values = [];

    if (deltas.tokens_in) {
      updates.push('total_tokens_in = total_tokens_in + ?');
      values.push(deltas.tokens_in);
    }
    if (deltas.tokens_out) {
      updates.push('total_tokens_out = total_tokens_out + ?');
      values.push(deltas.tokens_out);
    }
    if (deltas.latency_ms) {
      updates.push('total_latency_ms = total_latency_ms + ?');
      values.push(deltas.latency_ms);
    }
    if (deltas.step_count) {
      updates.push('total_steps = total_steps + ?');
      values.push(deltas.step_count);
    }

    if (updates.length === 0) return;

    values.push(this.runId);

    const update = this.db.prepare(`
      UPDATE trace_runs
      SET ${updates.join(', ')}
      WHERE run_id = ?
    `);

    update.run(...values);
  }

  /**
   * Create SHA-256 hash
   */
  _hash(data) {
    return require('crypto')
      .createHash('sha256')
      .update(data)
      .digest('hex')
      .slice(0, 16);
  }

  /**
   * Truncate large objects for storage
   */
  _truncate(obj, maxSize = 10000) {
    const str = JSON.stringify(obj);
    if (str.length <= maxSize) return obj;
    return { _truncated: true, _size: str.length, _preview: str.slice(0, maxSize) };
  }
}

/**
 * Factory function to create and start a tracer in one call
 *
 * @param {string} cwd - Current working directory
 * @param {Object} config - Logger configuration
 * @returns {TraceLogger} Started trace logger
 */
function createTracer(cwd, config) {
  const tracer = new TraceLogger(cwd, config);
  tracer.start();
  return tracer;
}

module.exports = {
  TraceLogger,
  createTracer
};
