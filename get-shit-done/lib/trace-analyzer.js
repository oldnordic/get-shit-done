/**
 * Trace Analyzer - Analyze trace logs for patterns, regressions, and efficiency
 *
 * This is what makes trace logging valuable:
 * - Detect repeated mistakes (regressions)
 * - Find inefficient patterns (too many tool calls)
 * - Compare model performance (small vs large)
 * - Calculate true cost per outcome
 *
 * @module get-shit-done/lib/trace-analyzer
 */

const { initDatabase } = require('./database');

/**
 * Analyze a single run
 *
 * @param {string} cwd - Current working directory
 * @param {string} runId - Run to analyze
 * @returns {Object} Analysis results
 */
function analyzeRun(cwd, runId) {
  const db = initDatabase(cwd);

  // Get run data
  const runStmt = db.prepare('SELECT * FROM trace_runs WHERE run_id = ?');
  const run = runStmt.get(runId);
  if (!run) {
    throw new Error(`Run ${runId} not found`);
  }

  // Get events
  const eventsStmt = db.prepare('SELECT * FROM trace_events WHERE run_id = ? ORDER BY step_id ASC');
  const events = eventsStmt.all(runId).map(e => ({ ...e, data: JSON.parse(e.data) }));

  // Get decisions
  const decisionsStmt = db.prepare('SELECT * FROM trace_decisions WHERE run_id = ?');
  const decisions = decisionsStmt.all(runId);

  // Get artifacts
  const artifactsStmt = db.prepare('SELECT * FROM trace_artifacts WHERE run_id = ?');
  const artifacts = artifactsStmt.all(runId);

  // Analyze tool calls
  const toolCalls = events.filter(e => e.event_type === 'tool_call');
  const toolCallStats = analyzeToolCalls(toolCalls);

  // Analyze decisions
  const decisionStats = analyzeDecisions(decisions);

  // Check for patterns
  const patterns = detectPatterns(events, decisions);

  // Efficiency score
  const efficiency = calculateEfficiency(run, toolCallStats, decisionStats);

  db.close();

  return {
    run: {
      id: run.run_id,
      agent_type: run.agent_type,
      model_id: run.model_id,
      phase: run.phase,
      plan: run.plan,
      status: run.status,
      started_at: run.started_at,
      completed_at: run.completed_at
    },
    summary: {
      duration_ms: run.total_latency_ms,
      total_steps: run.total_steps,
      total_tokens: run.total_tokens_in + run.total_tokens_out,
      handoffs: run.handoff_count,
      errors: run.error_count
    },
    tool_calls: toolCallStats,
    decisions: decisionStats,
    artifacts: {
      total: artifacts.length,
      by_type: groupBy(artifacts, 'artifact_type')
    },
    patterns,
    efficiency,
    recommendations: generateRecommendations(toolCallStats, decisionStats, patterns, efficiency)
  };
}

/**
 * Compare multiple runs
 *
 * @param {string} cwd - Current working directory
 * @param {Object} options - Comparison options
 * @param {string} [options.agent_type] - Filter by agent type
 * @param {string} [options.model_id] - Filter by model
 * @param {string} [options.phase] - Filter by phase
 * @param {number} [options.limit] - Limit results
 * @returns {Object} Comparison results
 */
function compareRuns(cwd, options = {}) {
  const db = initDatabase(cwd);

  let sql = 'SELECT * FROM trace_runs WHERE 1=1';
  const params = [];

  if (options.agent_type) {
    sql += ' AND agent_type = ?';
    params.push(options.agent_type);
  }
  if (options.model_id) {
    sql += ' AND model_id = ?';
    params.push(options.model_id);
  }
  if (options.phase) {
    sql += ' AND phase = ?';
    params.push(options.phase);
  }

  sql += ' ORDER BY started_at DESC';

  if (options.limit) {
    sql += ' LIMIT ?';
    params.push(options.limit);
  }

  const stmt = db.prepare(sql);
  const runs = stmt.all(...params);

  const comparisons = runs.map(run => {
    const eventsStmt = db.prepare('SELECT event_type, COUNT(*) as count, SUM(tokens_in) as tokens_in, SUM(tokens_out) as tokens_out FROM trace_events WHERE run_id = ? GROUP BY event_type');
    const events = eventsStmt.all(run.run_id);

    const decisionsStmt = db.prepare('SELECT AVG(confidence) as avg_confidence, COUNT(*) as count FROM trace_decisions WHERE run_id = ?');
    const decisions = decisionsStmt.get(run.run_id);

    return {
      run_id: run.run_id,
      model_id: run.model_id,
      status: run.status,
      started_at: run.started_at,
      completed_at: run.completed_at,
      metrics: {
        total_steps: run.total_steps,
        total_tokens: run.total_tokens_in + run.total_tokens_out,
        total_latency_ms: run.total_latency_ms,
        avg_confidence: decisions?.avg_confidence || 0,
        decision_count: decisions?.count || 0,
        events_by_type: events
      }
    };
  });

  db.close();

  return {
    total_runs: runs.length,
    runs: comparisons,
    summary: summarizeComparisons(comparisons)
  };
}

/**
 * Detect regressions across runs
 *
 * @param {string} cwd - Current working directory
 * @param {Object} options - Detection options
 * @param {string} [options.phase] - Filter by phase
 * @param {string} [options.plan] - Filter by plan
 * @returns {Object} Regression analysis
 */
function detectRegressions(cwd, options = {}) {
  const db = initDatabase(cwd);

  // Get recent completed runs
  let sql = `
    SELECT * FROM trace_runs
    WHERE status = 'completed'
  `;
  const params = [];

  if (options.phase) {
    sql += ' AND phase = ?';
    params.push(options.phase);
  }
  if (options.plan) {
    sql += ' AND plan = ?';
    params.push(options.plan);
  }

  sql += ' ORDER BY started_at DESC LIMIT 20';

  const stmt = db.prepare(sql);
  const runs = stmt.all(...params);

  const regressions = [];

  // Check for repeated failures
  const failedRuns = runs.filter(r => r.error_count > 0);
  if (failedRuns.length > 2) {
    regressions.push({
      type: 'repeated_failures',
      severity: 'high',
      description: `${failedRuns.length} recent runs had errors`,
      affected_runs: failedRuns.map(r => r.run_id)
    });
  }

  // Check for token increase
  if (runs.length >= 5) {
    const recent5 = runs.slice(0, 5);
    const avgTokens = recent5.reduce((sum, r) => sum + r.total_tokens_in + r.total_tokens_out, 0) / 5;

    const older5 = runs.slice(5, 10);
    if (older5.length > 0) {
      const oldAvgTokens = older5.reduce((sum, r) => sum + r.total_tokens_in + r.total_tokens_out, 0) / older5.length;
      if (avgTokens > oldAvgTokens * 1.5) {
        regressions.push({
          type: 'token_bloat',
          severity: 'medium',
          description: `Recent runs use ${((avgTokens / oldAvgTokens - 1) * 100).toFixed(0)}% more tokens`,
          recent_avg: avgTokens,
          baseline_avg: oldAvgTokens
        });
      }
    }
  }

  // Check for low confidence decisions
  const lowConfStmt = db.prepare(`
    SELECT run_id, COUNT(*) as count
    FROM trace_decisions
    WHERE confidence < 0.7
    GROUP BY run_id
    HAVING count > 3
  `);
  const lowConfRuns = lowConfStmt.all();

  lowConfRuns.forEach(lc => {
    const run = runs.find(r => r.run_id === lc.run_id);
    if (run) {
      regressions.push({
        type: 'low_confidence',
        severity: 'medium',
        description: `Run ${lc.run_id.slice(0, 8)} has ${lc.count} low-confidence decisions`,
        run_id: lc.run_id
      });
    }
  });

  // Check for repeated mistakes (same error, same context)
  const errorEventsStmt = db.prepare(`
    SELECT data, COUNT(*) as count
    FROM trace_events
    WHERE event_type = 'error' AND success = 0
    GROUP BY data
    HAVING count > 2
  `);
  const repeatedErrors = errorEventsStmt.all();

  repeatedErrors.forEach(err => {
    const errorData = JSON.parse(err.data);
    regressions.push({
      type: 'repeated_error',
      severity: 'high',
      description: `"${errorData.message}" occurred ${err.count} times`,
      error: errorData
    });
  });

  db.close();

  return {
    total_analyzed: runs.length,
    regressions_detected: regressions.length,
    regressions,
    has_regressions: regressions.length > 0
  };
}

/**
 * Generate cost report
 *
 * @param {string} cwd - Current working directory
 * @param {Object} options - Report options
 * @param {string} [options.phase] - Filter by phase
 * @param {number} [options.days] - Last N days
 * @returns {Object} Cost report
 */
function generateCostReport(cwd, options = {}) {
  const db = initDatabase(cwd);

  let sql = 'SELECT * FROM trace_runs WHERE status = ?';
  const params = ['completed'];

  if (options.phase) {
    sql += ' AND phase = ?';
    params.push(options.phase);
  }

  if (options.days) {
    const cutoff = new Date(Date.now() - options.days * 24 * 60 * 60 * 1000).toISOString();
    sql += ' AND started_at >= ?';
    params.push(cutoff);
  }

  const stmt = db.prepare(sql);
  const runs = stmt.all(...params);

  // Group by model
  const byModel = groupBy(runs, 'model_id');

  const report = {
    period_days: options.days || 'all',
    total_runs: runs.length,
    total_cost_usd: 0,
    total_tokens: 0,
    total_steps: 0,
    by_model: {},
    efficiency_metrics: {}
  };

  Object.entries(byModel).forEach(([modelId, modelRuns]) => {
    const totalTokens = modelRuns.reduce((sum, r) => sum + r.total_tokens_in + r.total_tokens_out, 0);
    const totalSteps = modelRuns.reduce((sum, r) => sum + r.total_steps, 0);
    const totalLatency = modelRuns.reduce((sum, r) => sum + r.total_latency_ms, 0);

    // Cost estimation (rough USD per 1M tokens)
    const costPer1M = estimateCostPer1M(modelId);
    const costUsd = (totalTokens / 1_000_000) * costPer1M;

    report.by_model[modelId] = {
      runs: modelRuns.length,
      total_tokens: totalTokens,
      total_steps: totalSteps,
      total_latency_ms: totalLatency,
      avg_tokens_per_run: totalTokens / modelRuns.length,
      avg_steps_per_run: totalSteps / modelRuns.length,
      cost_usd: costUsd,
      estimated_cost_per_1m: costPer1M
    };

    report.total_cost_usd += costUsd;
    report.total_tokens += totalTokens;
    report.total_steps += totalSteps;
  });

  // Efficiency metrics
  report.efficiency_metrics = {
    avg_tokens_per_step: report.total_tokens / report.total_steps,
    avg_steps_per_run: report.total_steps / report.total_runs,
    avg_tokens_per_run: report.total_tokens / report.total_runs,
    avg_cost_per_run: report.total_cost_usd / report.total_runs
  };

  db.close();

  return report;
}

// Helper functions

function analyzeToolCalls(toolCalls) {
  const byTool = groupBy(toolCalls, c => c.data.tool_name);

  return {
    total: toolCalls.length,
    by_tool: Object.entries(byTool).map(([tool, calls]) => ({
      tool,
      count: calls.length,
      total_latency_ms: calls.reduce((sum, c) => sum + c.latency_ms, 0),
      avg_latency_ms: calls.reduce((sum, c) => sum + c.latency_ms, 0) / calls.length,
      success_rate: calls.filter(c => c.success).length / calls.length
    })),
    most_used: Object.entries(byTool)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 3)
      .map(([tool, calls]) => ({ tool, count: calls.length }))
  };
}

function analyzeDecisions(decisions) {
  return {
    total: decisions.length,
    avg_confidence: decisions.reduce((sum, d) => sum + (d.confidence || 1), 0) / decisions.length,
    low_confidence_count: decisions.filter(d => d.confidence < 0.7).length,
    high_confidence_count: decisions.filter(d => d.confidence >= 0.9).length,
    with_alternatives: decisions.filter(d => d.alternatives).length
  };
}

function detectPatterns(events, decisions) {
  const patterns = [];

  // Check for read-heavy patterns (could be optimized with graph queries)
  const reads = events.filter(e => e.event_type === 'tool_call' && e.data.tool_name === 'Read');
  if (reads.length > 10) {
    patterns.push({
      type: 'read_heavy',
      severity: 'info',
      description: `${reads.length} file reads - consider graph-based context`,
      recommendation: 'Use Mag reachable queries to reduce file reads'
    });
  }

  // Check for sequential tool calls (could be parallelized)
  let maxSequential = 0;
  let currentSequential = 0;
  events.forEach(e => {
    if (e.event_type === 'tool_call' && e.success) {
      currentSequential++;
      maxSequential = Math.max(maxSequential, currentSequential);
    } else {
      currentSequential = 0;
    }
  });

  if (maxSequential > 5) {
    patterns.push({
      type: 'sequential_tools',
      severity: 'info',
      description: `${maxSequential} sequential tool calls detected`,
      recommendation: 'Consider parallelizing independent tool calls'
    });
  }

  // Check for handoff frequency
  const handoffs = events.filter(e => e.event_type === 'handoff');
  if (handoffs.length > 3) {
    patterns.push({
      type: 'frequent_handoffs',
      severity: 'warning',
      description: `${handoffs.length} handoffs - agent hitting token limits`,
      recommendation: 'Increase checkpoint frequency or reduce context per step'
    });
  }

  return patterns;
}

function calculateEfficiency(run, toolStats, decisionStats) {
  let score = 100;

  // Penalize excessive tool calls
  if (toolStats.total > 50) score -= 10;
  if (toolStats.total > 100) score -= 10;

  // Penalize low confidence decisions
  const lowConfRatio = decisionStats.low_confidence_count / decisionStats.total;
  score -= lowConfRatio * 20;

  // Penalize errors
  score -= run.error_count * 5;

  // Penalize excessive handoffs
  if (run.handoff_count > 3) score -= run.handoff_count * 2;

  // Reward high token efficiency (tokens per step)
  const tokensPerStep = (run.total_tokens_in + run.total_tokens_out) / run.total_steps;
  if (tokensPerStep < 5000) score += 10;
  else if (tokensPerStep > 20000) score -= 10;

  return {
    score: Math.max(0, Math.min(100, score)),
    grade: score >= 80 ? 'A' : score >= 60 ? 'B' : score >= 40 ? 'C' : 'D'
  };
}

function generateRecommendations(toolStats, decisionStats, patterns, efficiency) {
  const recommendations = [];

  // Tool-based recommendations
  const mostUsed = toolStats.most_used[0];
  if (mostUsed && mostUsed.count > 20) {
    recommendations.push({
      priority: 'medium',
      category: 'tool_usage',
      message: `High frequency of ${mostUsed.tool} calls (${mostUsed.count}) - consider batching or alternative approach`
    });
  }

  // Decision-based recommendations
  if (decisionStats.low_confidence_count > 3) {
    recommendations.push({
      priority: 'high',
      category: 'decisions',
      message: `${decisionStats.low_confidence_count} low-confidence decisions - consider escalating to larger model or human`
    });
  }

  // Pattern-based recommendations
  patterns.forEach(p => {
    if (p.severity === 'warning' || p.severity === 'high') {
      recommendations.push({
        priority: p.severity === 'high' ? 'high' : 'medium',
        category: 'pattern',
        message: p.recommendation
      });
    }
  });

  // Efficiency-based recommendations
  if (efficiency.score < 60) {
    recommendations.push({
      priority: 'high',
      category: 'efficiency',
      message: `Efficiency score ${efficiency.score}/${efficiency.grade} - review execution pattern`
    });
  }

  return recommendations;
}

function summarizeComparisons(comparisons) {
  if (comparisons.length === 0) return null;

  const totalTokens = comparisons.reduce((sum, c) => sum + c.metrics.total_tokens, 0);
  const totalSteps = comparisons.reduce((sum, c) => sum + c.metrics.total_steps, 0);
  const avgConfidence = comparisons.reduce((sum, c) => sum + c.metrics.avg_confidence, 0) / comparisons.length;

  const byModel = groupBy(comparisons, c => c.model_id);

  return {
    total_runs: comparisons.length,
    total_tokens: totalTokens,
    total_steps: totalSteps,
    avg_tokens_per_run: totalTokens / comparisons.length,
    avg_steps_per_run: totalSteps / comparisons.length,
    avg_confidence: avgConfidence,
    by_model_count: Object.keys(byModel).length
  };
}

function groupBy(array, keyFn) {
  return array.reduce((acc, item) => {
    const key = typeof keyFn === 'function' ? keyFn(item) : item[keyFn];
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
}

function estimateCostPer1M(modelId) {
  // Rough cost estimates per 1M tokens (input+output average)
  const costs = {
    'claude-opus-4-6': 15.0,
    'claude-sonnet-4-6': 3.0,
    'claude-haiku-4-5': 0.25,
    'gpt-4o': 5.0,
    'gpt-4o-mini': 0.15,
    'llama-3-70b': 0.1, // Local hosting
    'llama-3-8b': 0.01, // Local hosting
    'qwen-2.5-7b': 0.01, // Local hosting
    'deepseek-coder': 0.05 // Local hosting
  };

  // Check for partial matches
  for (const [key, cost] of Object.entries(costs)) {
    if (modelId.toLowerCase().includes(key.toLowerCase())) {
      return cost;
    }
  }

  // Default estimate for unknown models
  return 1.0;
}

module.exports = {
  analyzeRun,
  compareRuns,
  detectRegressions,
  generateCostReport
};
