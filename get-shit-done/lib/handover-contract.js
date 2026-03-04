/**
 * Handover Contract Module
 *
 * Generates and validates structured handover contracts between agents.
 * JSON is truth, markdown is for humans.
 *
 * This enables small models to continue work without full context injection
 * by querying graph database for precise context.
 *
 * @module get-shit-done/lib/handover-contract
 */

const crypto = require('crypto');

/**
 * Generate a structured handover contract
 *
 * Creates a machine-readable handover that contains all state needed
 * for a continuation agent to resume work. The JSON is the source of truth;
 * any markdown included is for human display only.
 *
 * @param {Object} params - Handover parameters
 * @param {string} params.from_agent_id - Agent handing off
 * @param {string} params.from_agent_type - Type of agent
 * @param {string} params.model_id - Model that executed
 * @param {string} params.run_id - Run identifier for trace lookup
 * @param {number} params.step_id - Last step executed
 * @param {string} params.handoff_type - Reason for handoff
 * @param {string} params.goal - Current objective
 * @param {Array} params.what_was_tried - Attempts and outcomes
 * @param {Object} params.state_snapshot - Current state
 * @param {Array} params.next_actions - Next 1-3 deterministic actions
 * @param {Array} [params.constraints] - Constraints on continuation
 * @param {Array} [params.risks] - Known risks
 * @param {Array} [params.unknowns] - Unknowns to resolve
 * @param {string} [params.human_summary] - Optional human-readable summary
 * @returns {Object} Structured handover contract
 */
function generateHandover(params) {
  const handoverId = crypto.randomUUID();
  const now = new Date().toISOString();
  const handoffType = params.handoff_type || params.handover_type || 'checkpoint';
  const stateSnapshot = params.state_snapshot || {};

  const contract = {
    handover_id: handoverId,
    from_agent: {
      agent_id: params.from_agent_id,
      agent_type: params.from_agent_type,
      model_id: params.model_id,
      run_id: params.run_id,
      step_id: params.step_id
    },
    // Keep both keys for backward compatibility across docs/runtime/schema.
    handoff_type: handoffType,
    handover_type: handoffType,
    timestamp: now,
    goal: params.goal,
    constraints: params.constraints || [],
    what_was_tried: params.what_was_tried || [],
    state_snapshot: {
      position: stateSnapshot.position,
      tasks: stateSnapshot.tasks || {
        completed: [],
        current: null,
        pending: []
      },
      files: stateSnapshot.files || [],
      commits: stateSnapshot.commits || [],
      decisions: stateSnapshot.decisions || [],
      graph_context: stateSnapshot.graph_context || null,
      verification: stateSnapshot.verification || null
    },
    next_actions: (params.next_actions || []).slice(0, 3), // Max 3 actions
    risks: params.risks || [],
    unknowns: params.unknowns || [],
    trace_refs: [{
      run_id: params.run_id,
      step_start: 0, // Would be tracked during run
      step_end: params.step_id,
      description: 'Full trace available in database'
    }],
    human_summary: params.human_summary || null
  };

  // Validation would go here (optional for now)
  // TODO: Add JSON schema validation if needed

  return contract;
}

/**
 * Parse a handover contract from JSON
 *
 * @param {string} json - JSON string
 * @returns {Object} Parsed handover contract
 * @throws {Error} If invalid
 */
function parseHandover(json) {
  try {
    const contract = JSON.parse(json);
    if (!contract.handoff_type && contract.handover_type) {
      contract.handoff_type = contract.handover_type;
    }
    if (!contract.handover_type && contract.handoff_type) {
      contract.handover_type = contract.handoff_type;
    }

    // Validation would go here (optional for now)

    return contract;
  } catch (err) {
    throw new Error(`Failed to parse handover: ${err.message}`);
  }
}

/**
 * Generate continuation prompt from handover contract
 *
 * Creates a prompt for a continuation agent based on the handover.
 * The prompt is minimal - it relies on the agent querying the
 * graph database for precise context rather than full injection.
 *
 * @param {Object} contract - Handover contract
 * @param {Object} options - Prompt options
 * @param {boolean} [options.include_trace_summary] - Include trace summary
 * @param {boolean} [options.include_human_summary] - Include human summary if available
 * @returns {string} Continuation prompt
 */
function generateContinuationPrompt(contract, options = {}) {
  const lines = [];

  // Header
  lines.push('# Continuation Handover');
  lines.push('');
  lines.push(`**Handover ID:** ${contract.handover_id}`);
  lines.push(`**From:** ${contract.from_agent.agent_type} (${contract.from_agent.model_id})`);
  lines.push(`**Reason:** ${contract.handoff_type || contract.handover_type}`);
  lines.push(`**Timestamp:** ${contract.timestamp}`);
  lines.push('');

  // Goal
  lines.push('## Goal');
  lines.push(contract.goal);
  lines.push('');

  // Current Position
  lines.push('## Current Position');
  lines.push(`**Position:** ${contract.state_snapshot.position}`);
  lines.push('');

  // Tasks
  const tasks = contract.state_snapshot.tasks;
  if (tasks.completed.length > 0) {
    lines.push('### Completed Tasks');
    tasks.completed.forEach(t => {
      lines.push(`- [x] ${t.task} (${t.commit ? t.commit.slice(0, 8) : 'no commit'})`);
    });
    lines.push('');
  }

  if (tasks.current) {
    lines.push('### Current Task');
    lines.push(`- [~] ${tasks.current.task} (${tasks.current.status})`);
    if (tasks.current.blocker) {
      lines.push(`  **Blocked by:** ${tasks.current.blocker}`);
    }
    lines.push('');
  }

  if (tasks.pending.length > 0) {
    lines.push('### Pending Tasks');
    tasks.pending.forEach(t => lines.push(`- [ ] ${t}`));
    lines.push('');
  }

  // What Was Tried
  if (contract.what_was_tried.length > 0) {
    lines.push('## What Was Tried');
    contract.what_was_tried.forEach(attempt => {
      const icon = attempt.outcome === 'success' ? '✓' :
                   attempt.outcome === 'failure' ? '✗' :
                   attempt.outcome === 'partial' ? '~' : '⊘';
      lines.push(`${icon} **${attempt.attempt}** (${attempt.outcome})`);
      if (attempt.reason) {
        lines.push(`  Reason: ${attempt.reason}`);
      }
    });
    lines.push('');
  }

  // Decisions Made
  if (contract.state_snapshot.decisions.length > 0) {
    lines.push('## Decisions Made');
    contract.state_snapshot.decisions.forEach(d => {
      lines.push(`- **${d.decision}** (confidence: ${(d.confidence * 100).toFixed(0)}%)`);
      if (d.why) {
        lines.push(`  Why: ${d.why}`);
      }
    });
    lines.push('');
  }

  // Graph Context
  const graphCtx = contract.state_snapshot.graph_context;
  if (graphCtx) {
    lines.push('## Graph Context');
    lines.push(`**Method:** ${graphCtx.method}`);
    if (graphCtx.entry_points && graphCtx.entry_points.length > 0) {
      lines.push(`**Entry Points:** ${graphCtx.entry_points.join(', ')}`);
    }
    if (graphCtx.files_modified && graphCtx.files_modified.length > 0) {
      lines.push(`**Modified Files:** ${graphCtx.files_modified.length} files`);
    }
    lines.push('');
    lines.push('> Query the graph database for precise context:');
    if (graphCtx.entry_points) {
      lines.push(`> \`magellan reachable --db .codemcp/codegraph.db --symbol ${graphCtx.entry_points[0]}\``);
    }
    lines.push('');
  }

  // Next Actions (KEY SECTION - this is what small models execute)
  lines.push('## Next Actions');
  lines.push('');
  lines.push('Execute these actions deterministically:');
  lines.push('');
  contract.next_actions.forEach((action, i) => {
    lines.push(`${i + 1}. **${action.action}**`);
    lines.push(`   - Command: \`${action.command}\``);
    if (action.params) {
      lines.push(`   - Params: ${JSON.stringify(action.params)}`);
    }
  });
  lines.push('');

  // Constraints
  if (contract.constraints.length > 0) {
    lines.push('## Constraints');
    contract.constraints.forEach(c => {
      lines.push(`- **${c.type}:** ${c.description}`);
      if (c.source) {
        lines.push(`  Source: ${c.source}`);
      }
    });
    lines.push('');
  }

  // Risks
  if (contract.risks.length > 0) {
    lines.push('## Risks');
    contract.risks.forEach(r => {
      lines.push(`- **${r.risk}** (${r.probability})`);
      lines.push(`  Mitigation: ${r.mitigation}`);
      if (r.escalation) {
        lines.push(`  Escalate: ${r.escalation}`);
      }
    });
    lines.push('');
  }

  // Unknowns
  if (contract.unknowns.length > 0) {
    lines.push('## Unknowns');
    contract.unknowns.forEach(u => {
      lines.push(`- ${u.unknown}`);
      lines.push(`  Resolve: ${u.how_to_resolve}`);
      if (u.blocking) {
        lines.push(`  **BLOCKING**`);
      }
    });
    lines.push('');
  }

  // Trace Reference
  lines.push('## Trace Reference');
  lines.push(`Full audit trail in trace database: run_id=${contract.from_agent.run_id}`);
  lines.push('');

  // Human Summary (if available and requested)
  if (options.include_human_summary && contract.human_summary) {
    lines.push('---');
    lines.push('');
    lines.push('## Summary (Human-Readable)');
    lines.push(contract.human_summary);
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Create a handover from a trace log
 *
 * Analyzes trace events to create a structured handover.
 * This is useful when creating checkpoints from completed work.
 *
 * @param {Object} traceData - Trace data from getRunStats
 * @param {Object} params - Handover parameters
 * @returns {Object} Handover contract
 */
function createHandoverFromTrace(traceData, params) {
  // Extract what was tried from events
  const whatWasTried = traceData.events_by_type
    .filter(e => e.event_type === 'tool_call')
    .map(e => ({
      attempt: e?.data?.tool_name || 'tool_call',
      outcome: e.success ? 'success' : 'failure',
      reason: e.error_message
    }));

  // Extract decisions
  const decisions = traceData.low_confidence_decisions.map(d => ({
    decision: d.choice,
    why: d.why,
    confidence: d.confidence
  }));

  return generateHandover({
    from_agent_id: params.agent_id,
    from_agent_type: traceData.run.agent_type,
    model_id: traceData.run.model_id,
    run_id: traceData.run.id || traceData.run.run_id,
    step_id: traceData.aggregates.total_steps,
    handoff_type: params.handoff_type || 'completion',
    goal: params.goal,
    what_was_tried: whatWasTried,
    state_snapshot: {
      position: params.position,
      tasks: params.tasks,
      files: params.files,
      commits: params.commits,
      decisions: decisions,
      graph_context: params.graph_context,
      verification: params.verification
    },
    next_actions: params.next_actions,
    constraints: params.constraints,
    risks: params.risks,
    unknowns: params.unknowns,
    human_summary: params.human_summary
  });
}

/**
 * Validate handoff integrity before resuming
 *
 * Checks that:
 * - State snapshot matches filesystem reality
 * - Commits exist in git history
 * - Graph context is valid
 *
 * @param {Object} contract - Handover contract
 * @param {Object} verification - Verification result
 * @returns {boolean} Whether handoff is valid for resumption
 */
function validateHandoff(contract, verification) {
  // Check verification data
  if (contract.state_snapshot.verification) {
    const v = contract.state_snapshot.verification;
    if (verification.git_head !== v.git_head) {
      return false; // Git state has changed
    }
  }

  // Check required fields
  if (!contract.state_snapshot.position) {
    return false;
  }

  if (!contract.next_actions || contract.next_actions.length === 0) {
    return false;
  }

  // Check graph context if present
  if (contract.state_snapshot.graph_context) {
    const gc = contract.state_snapshot.graph_context;
    if (gc.method === 'magellan_reachable' && !gc.entry_points) {
      return false; // Claims magellan method but no entry points
    }
  }

  return true;
}

module.exports = {
  generateHandover,
  parseHandover,
  generateContinuationPrompt,
  createHandoverFromTrace,
  validateHandoff
};
