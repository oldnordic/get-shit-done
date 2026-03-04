#!/usr/bin/env node

/**
 * Trace Analyzer CLI - Analyze agent execution traces
 *
 * Usage: node trace-cli.js <command> [args] [--raw]
 *
 * Commands:
 *   analyze <run-id>                    Analyze a single run
 *   compare [--model <id>] [--phase <n>]  Compare multiple runs
 *   regressions [--phase <n>]            Detect regressions
 *   cost [--days <n>]                    Generate cost report
 *   list [--phase <n>] [--limit <n>]     List recent runs
 *   export <run-id> [--format json|md]   Export run trace
 *   decisions <run-id>                   Show decisions from run
 *   tools <run-id>                       Show tool calls from run
 *   patterns <run-id>                    Show detected patterns
 *
 * @module get-shit-done/bin/trace-cli
 */

const fs = require('fs');
const path = require('path');

// Determine project root
function findProjectRoot(startDir = __dirname) {
  let currentDir = startDir;
  while (currentDir !== '/') {
    const planningDir = path.join(currentDir, '.planning');
    if (fs.existsSync(planningDir)) {
      // For trace-cli, we want the TOPMOST .planning directory
      // Keep checking upward to see if there's another .planning above
      const parentDir = path.dirname(currentDir);
      if (parentDir === '/') return currentDir;
      const parentPlanning = path.join(parentDir, '.planning');
      if (fs.existsSync(parentPlanning)) {
        // Parent has .planning, continue searching
        currentDir = parentDir;
      } else {
        // This is the topmost .planning
        return currentDir;
      }
    } else {
      currentDir = path.dirname(currentDir);
    }
  }
  return process.cwd();
}

const PROJECT_ROOT = findProjectRoot();

// Lazy load modules (only load when needed)
let traceAnalyzer, traceLogger;

function loadModules() {
  if (!traceAnalyzer) {
    traceAnalyzer = require('../lib/trace-analyzer');
  }
  if (!traceLogger) {
    traceLogger = require('../lib/trace-logger');
  }
}

// CLI helpers
function parseArgs(args) {
  const parsed = { _: [], options: {} };
  let currentKey = null;

  args.forEach(arg => {
    if (arg.startsWith('--')) {
      // Save any pending key first
      if (currentKey) {
        parsed.options[currentKey] = true;
      }
      currentKey = arg.slice(2);
      if (currentKey.includes('=')) {
        const [key, value] = currentKey.split('=');
        parsed.options[key] = value;
        currentKey = null;
      }
    } else if (currentKey) {
      parsed.options[currentKey] = arg;
      currentKey = null;
    } else {
      parsed._.push(arg);
    }
  });

  // Handle trailing flag without value
  if (currentKey) {
    parsed.options[currentKey] = true;
  }

  return parsed;
}

function output(data, raw) {
  if (raw) {
    console.log(JSON.stringify(data, null, 2));
  } else {
    console.log(formatOutput(data));
  }
}

function formatOutput(data) {
  if (typeof data !== 'object') {
    return String(data);
  }

  // Pretty print for common structures
  let out = '';

  if (data.run) {
    const r = data.run;
    out += `\n## Run: ${r.id?.slice(0, 8)}...\n`;
    out += `Agent: ${r.agent_type} (${r.model_id})\n`;
    out += `Phase: ${r.phase || 'N/A'} Plan: ${r.plan || 'N/A'}\n`;
    out += `Status: ${r.status}\n`;
    out += `Started: ${r.started_at} | Completed: ${r.completed_at || 'In progress'}\n`;
  }

  if (data.summary) {
    const s = data.summary;
    out += `\n### Summary\n`;
    out += `Duration: ${Math.floor(s.duration_ms / 1000)}s | `;
    out += `Steps: ${s.total_steps} | `;
    out += `Tokens: ${s.total_tokens?.toLocaleString()} | `;
    out += `Handoffs: ${s.handoffs} | `;
    out += `Errors: ${s.errors}\n`;
  }

  if (data.tool_calls) {
    const tc = data.tool_calls;
    out += `\n### Tool Calls (${tc.total})\n`;
    tc.most_used?.forEach(u => {
      out += `  - ${u.tool}: ${u.count}x\n`;
    });
  }

  if (data.decisions && Array.isArray(data.decisions)) {
    const d = data;
    out += `\n### Decisions (${d.decisions.length})\n`;
    out += `Avg Confidence: ${((d.avg_confidence || 1) * 100).toFixed(0)}%\n`;
    out += `Low Confidence: ${d.low_confidence_count} | `;
    out += `High Confidence: ${d.high_confidence_count}\n`;
  }

  if (data.efficiency) {
    const e = data.efficiency;
    out += `\n### Efficiency: ${e.score}/100 (${e.grade})\n`;
  }

  if (data.recommendations && data.recommendations.length > 0) {
    out += `\n### Recommendations\n`;
    data.recommendations.forEach(r => {
      out += `  [${r.priority.toUpperCase()}] ${r.message}\n`;
    });
  }

  if (data.patterns && data.patterns.length > 0) {
    out += `\n### Patterns Detected\n`;
    data.patterns.forEach(p => {
      out += `  [${p.severity}] ${p.description}\n`;
    });
  }

  if (data.regressions_detected !== undefined) {
    out += `\n### Regression Analysis\n`;
    out += `Runs Analyzed: ${data.total_analyzed}\n`;
    out += `Regressions Found: ${data.regressions_detected}\n`;
    if (data.regressions.length > 0) {
      out += `\n`;
      data.regressions.forEach(r => {
        out += `  [${r.severity.toUpperCase()}] ${r.description}\n`;
      });
    }
  }

  if (data.by_model) {
    out += `\n### Cost by Model\n`;
    Object.entries(data.by_model).forEach(([model, stats]) => {
      out += `  ${model}:\n`;
      out += `    Runs: ${stats.runs}\n`;
      out += `    Tokens: ${stats.total_tokens?.toLocaleString()}\n`;
      out += `    Cost: $${stats.cost_usd?.toFixed(4)}\n`;
    });
  }

  if (data.efficiency_metrics) {
    const m = data.efficiency_metrics;
    out += `\n### Efficiency Metrics\n`;
    out += `Avg tokens/step: ${Math.round(m.avg_tokens_per_step)}\n`;
    out += `Avg steps/run: ${Math.round(m.avg_steps_per_run)}\n`;
    out += `Avg cost/run: $${m.avg_cost_per_run?.toFixed(4)}\n`;
  }

  if (data.runs) {
    out += `\n### Recent Runs (${data.runs.length})\n`;
    data.runs.forEach(r => {
      const tokens = r.total_tokens || r.metrics?.total_tokens;
      out += `  ${r.run_id?.slice(0, 8)} | ${r.model_id} | ${r.status} | `;
      out += `${tokens?.toLocaleString() || 'N/A'} tokens\n`;
    });
  }

  return out || JSON.stringify(data, null, 2);
}

// Commands
function cmdAnalyze(args, options) {
  loadModules();
  const runId = args[0];
  if (!runId) {
    throw new Error('Usage: trace analyze <run-id>');
  }
  return traceAnalyzer.analyzeRun(PROJECT_ROOT, runId);
}

function cmdCompare(args, options) {
  loadModules();
  return traceAnalyzer.compareRuns(PROJECT_ROOT, {
    agent_type: options.agent,
    model_id: options.model,
    phase: options.phase,
    limit: options.limit ? parseInt(options.limit) : 10
  });
}

function cmdRegressions(args, options) {
  loadModules();
  return traceAnalyzer.detectRegressions(PROJECT_ROOT, {
    phase: options.phase,
    plan: options.plan
  });
}

function cmdCost(args, options) {
  loadModules();
  return traceAnalyzer.generateCostReport(PROJECT_ROOT, {
    phase: options.phase,
    days: options.days ? parseInt(options.days) : 7
  });
}

function cmdList(args, options) {
  loadModules();
  const db = require('../lib/database').initDatabase(PROJECT_ROOT);

  let sql = 'SELECT run_id, agent_type, model_id, phase, plan, started_at, completed_at, status, total_steps, total_tokens_in, total_tokens_out FROM trace_runs WHERE 1=1';
  const params = [];

  if (options.phase) {
    sql += ' AND phase = ?';
    params.push(options.phase);
  }
  if (options.model) {
    sql += ' AND model_id LIKE ?';
    params.push(`%${options.model}%`);
  }
  if (options.status) {
    sql += ' AND status = ?';
    params.push(options.status);
  }

  sql += ' ORDER BY started_at DESC';

  if (options.limit) {
    sql += ' LIMIT ?';
    params.push(parseInt(options.limit));
  }

  const stmt = db.prepare(sql);
  const runs = stmt.all(...params);
  db.close();

  return {
    total: runs.length,
    runs: runs.map(r => ({
      run_id: r.run_id,
      agent_type: r.agent_type,
      model_id: r.model_id,
      phase: r.phase,
      plan: r.plan,
      status: r.status,
      started_at: r.started_at,
      completed_at: r.completed_at,
      total_steps: r.total_steps,
      total_tokens: r.total_tokens_in + r.total_tokens_out
    }))
  };
}

function cmdExport(args, options) {
  loadModules();
  const runId = args[0];
  const format = options.format || 'json';

  if (!runId) {
    throw new Error('Usage: trace export <run-id> [--format json|md]');
  }

  const analysis = traceAnalyzer.analyzeRun(PROJECT_ROOT, runId);

  if (format === 'md') {
    return {
      format: 'markdown',
      content: formatOutput(analysis)
    };
  }

  return analysis;
}

function cmdDecisions(args, options) {
  loadModules();
  const runId = args[0];

  if (!runId) {
    throw new Error('Usage: trace decisions <run-id>');
  }

  const db = require('../lib/database').initDatabase(PROJECT_ROOT);
  const stmt = db.prepare('SELECT * FROM trace_decisions WHERE run_id = ? ORDER BY step_id ASC');
  const decisions = stmt.all(runId);
  db.close();

  const parsed = decisions.map(d => ({
    step_id: d.step_id,
    intent: d.intent,
    choice: d.choice,
    why: d.why,
    confidence: d.confidence,
    alternatives: d.alternatives ? JSON.parse(d.alternatives) : null,
    sources_queried: d.sources_queried ? JSON.parse(d.sources_queried) : null
  }));

  return {
    run_id: runId,
    decisions: parsed,
    // For formatOutput compatibility
    decisions_count: parsed.length,
    avg_confidence: parsed.length > 0 ? parsed.reduce((sum, d) => sum + (d.confidence || 1), 0) / parsed.length : 1,
    low_confidence_count: parsed.filter(d => d.confidence && d.confidence < 0.7).length,
    high_confidence_count: parsed.filter(d => d.confidence && d.confidence >= 0.9).length
  };
}

function cmdTools(args, options) {
  loadModules();
  const runId = args[0];

  if (!runId) {
    throw new Error('Usage: trace tools <run-id>');
  }

  const db = require('../lib/database').initDatabase(PROJECT_ROOT);
  const stmt = db.prepare('SELECT * FROM trace_events WHERE run_id = ? AND event_type = ? ORDER BY step_id ASC');
  const tools = stmt.all(runId, 'tool_call');
  db.close();

  return {
    run_id: runId,
    total: tools.length,
    tools: tools.map(t => ({
      step_id: t.step_id,
      tool_name: t.data ? JSON.parse(t.data).tool_name : 'unknown',
      latency_ms: t.latency_ms,
      tokens_in: t.tokens_in,
      tokens_out: t.tokens_out,
      success: t.success === 1
    }))
  };
}

function cmdPatterns(args, options) {
  loadModules();
  const runId = args[0];

  if (!runId) {
    throw new Error('Usage: trace patterns <run-id>');
  }

  const analysis = traceAnalyzer.analyzeRun(PROJECT_ROOT, runId);
  return analysis.patterns || [];
}

// Main
function main() {
  const args = process.argv.slice(2);
  const parsed = parseArgs(args);

  if (parsed._.length === 0) {
    console.log(`
Trace Analyzer CLI - Analyze agent execution traces

Usage: node trace-cli.js <command> [args] [--raw]

Commands:
  analyze <run-id>                    Analyze a single run
  compare [--model <id>] [--phase <n>]  Compare multiple runs
  regressions [--phase <n>]            Detect regressions
  cost [--days <n>]                    Generate cost report
  list [--phase <n>] [--limit <n>]     List recent runs
  export <run-id> [--format json|md]   Export run trace
  decisions <run-id>                   Show decisions from run
  tools <run-id>                       Show tool calls from run
  patterns <run-id>                    Show detected patterns

Options:
  --raw        Output JSON instead of formatted text
  --phase <n>  Filter by phase number
  --model <id> Filter by model ID
  --limit <n>  Limit results
  --format     Output format (for export)

Examples:
  node trace-cli.js list --limit 5
  node trace-cli.js analyze abc123-def4-5678
  node trace-cli.js cost --days 30
  node trace-cli.js regressions --phase 04
  node trace-cli.js decisions abc123-def4-5678 --raw
`);
    process.exit(0);
  }

  const cmd = parsed._[0];
  const cmdArgs = parsed._.slice(1);

  try {
    let result;
    switch (cmd) {
      case 'analyze':
        result = cmdAnalyze(cmdArgs, parsed.options);
        break;
      case 'compare':
        result = cmdCompare(cmdArgs, parsed.options);
        break;
      case 'regressions':
        result = cmdRegressions(cmdArgs, parsed.options);
        break;
      case 'cost':
        result = cmdCost(cmdArgs, parsed.options);
        break;
      case 'list':
        result = cmdList(cmdArgs, parsed.options);
        break;
      case 'export':
        result = cmdExport(cmdArgs, parsed.options);
        break;
      case 'decisions':
        result = cmdDecisions(cmdArgs, parsed.options);
        break;
      case 'tools':
        result = cmdTools(cmdArgs, parsed.options);
        break;
      case 'patterns':
        result = cmdPatterns(cmdArgs, parsed.options);
        break;
      default:
        console.error(`Unknown command: ${cmd}`);
        process.exit(1);
    }

    output(result, parsed.options.raw || cmd === 'export' && parsed.options.format === 'json');
  } catch (err) {
    console.error(`Error: ${err.message}`);
    if (parsed.options.raw) {
      console.error(JSON.stringify({ error: err.message, stack: err.stack }, null, 2));
    }
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { main, cmdAnalyze, cmdCompare, cmdRegressions, cmdCost, cmdList };
