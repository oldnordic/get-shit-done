/**
 * Progress reporting module for GSD
 *
 * Generates human-readable reports, CSV exports, and visualizations
 * for progress tracking data.
 *
 * @module get-shit-done/lib/progress/reporter
 */

const service = require('./service.js');
const storage = require('./storage.js');

/**
 * Format duration in milliseconds to human-readable string
 *
 * @param {number} ms - Duration in milliseconds
 * @returns {string} Formatted duration (e.g., "2h 34m 12s")
 */
function formatDuration(ms) {
  if (!ms || ms < 0) return '0s';

  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  const parts = [];

  if (days > 0) {
    parts.push(`${days}d`);
  }
  if (hours % 24 > 0) {
    parts.push(`${hours % 24}h`);
  }
  if (minutes % 60 > 0) {
    parts.push(`${minutes % 60}m`);
  }
  if (seconds % 60 > 0 || parts.length === 0) {
    parts.push(`${seconds % 60}s`);
  }

  return parts.join(' ');
}

/**
 * Format ISO timestamp to readable date/time
 *
 * @param {string} isoString - ISO timestamp string
 * @returns {string} Formatted date/time
 */
function formatTimestamp(isoString) {
  if (!isoString) return 'N/A';
  const date = new Date(isoString);
  return date.toISOString().replace('T', ' ').substring(0, 19);
}

/**
 * Format number with thousand separators
 *
 * @param {number} num - Number to format
 * @returns {string} Formatted number
 */
function formatNumber(num) {
  // Split into integer and decimal parts
  const parts = num.toString().split('.');
  const integerPart = parts[0];
  const decimalPart = parts.length > 1 ? '.' + parts[1] : '';

  // Add thousand separators to integer part only
  const formatted = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  return formatted + decimalPart;
}

/**
 * Generate progress bar visualization
 *
 * @param {number} percentage - Progress percentage (0-100)
 * @param {number} [width=40] - Width of progress bar in characters
 * @returns {string} Progress bar string
 */
function generateProgressBar(percentage, width = 40) {
  const filled = Math.round((percentage / 100) * width);
  const empty = width - filled;
  return '[' + '='.repeat(filled) + ' '.repeat(empty) + ']';
}

/**
 * Generate human-readable progress report for a phase
 *
 * @param {string} phase - Phase identifier
 * @returns {string} Multi-line progress report
 */
function generateProgressReport(phase) {
  const summary = service.getPhaseSummary(phase);
  const lines = [];

  lines.push('');
  lines.push(`Progress Report: Phase ${phase}${summary.phase_name ? ` - ${summary.phase_name}` : ''}`);
  lines.push('='.repeat(60));
  lines.push('');

  // Progress bar
  const pct = summary.progress.progress_percentage;
  lines.push(`Overall Progress: ${pct.toFixed(1)}% ${generateProgressBar(pct)}`);
  lines.push('');

  // Task breakdown
  lines.push('Tasks:');
  const byStatus = summary.tasks.by_status;
  lines.push(`  Total:     ${byStatus.total}`);
  lines.push(`  Completed: ${byStatus.completed} ${getPercentageBar(byStatus.completed, byStatus.total)}`);
  lines.push(`  In Progress: ${byStatus.in_progress}`);
  lines.push(`  Pending:   ${byStatus.pending}`);
  lines.push(`  Blocked:   ${byStatus.blocked}`);
  lines.push(`  Failed:    ${byStatus.failed}`);
  lines.push('');

  // Plans
  lines.push('Plans:');
  lines.push(`  Completed: ${summary.plans.completed} / ${summary.plans.total}`);
  lines.push('');

  // Timing
  lines.push('Timing:');
  lines.push(`  Started:   ${formatTimestamp(summary.timing.started_at)}`);
  if (summary.timing.completed_at) {
    lines.push(`  Completed: ${formatTimestamp(summary.timing.completed_at)}`);
  }
  lines.push(`  Duration:  ${formatDuration(summary.timing.duration_minutes * 60 * 1000)}`);
  lines.push('');

  // Velocity
  lines.push('Velocity:');
  lines.push(`  Tasks/min: ${summary.velocity.tasks_per_minute}`);
  lines.push(`  Avg task duration: ${summary.velocity.average_task_duration_minutes} min`);
  lines.push('');

  // Token efficiency
  lines.push('Token Usage:');
  lines.push(`  Total:     ${formatNumber(summary.efficiency.total_tokens)} tokens`);
  lines.push(`  Per task:  ${formatNumber(summary.efficiency.tokens_per_task)} tokens`);
  lines.push(`  Est. remaining: ${formatNumber(summary.progress.estimated_remaining_tokens)} tokens`);
  lines.push('');

  // Blocked tasks
  if (summary.tasks.blocked.length > 0) {
    lines.push('Blocked Tasks:');
    summary.tasks.blocked.forEach(task => {
      const duration = task.duration_ms ? ` (${formatDuration(task.duration_ms)})` : '';
      lines.push(`  - ${task.task_name} [${task.plan}]${duration}`);
      lines.push(`    Reason: ${task.reason}`);
    });
    lines.push('');
  }

  // Failed tasks
  if (summary.tasks.failed.length > 0) {
    lines.push('Failed Tasks:');
    summary.tasks.failed.forEach(task => {
      lines.push(`  - ${task.task_name} [${task.plan}]`);
      lines.push(`    Error: ${task.error_message}`);
      lines.push(`    Retries: ${task.retry_count}`);
    });
    lines.push('');
  }

  // Stalled tasks
  const stalled = service.detectStalledTasks(phase, 60);
  if (stalled.length > 0) {
    lines.push('Stalled Tasks (>60 min):');
    stalled.forEach(task => {
      lines.push(`  - ${task.task_name} [${task.plan}] - ${task.elapsed_minutes} min`);
    });
    lines.push('');
  }

  lines.push('='.repeat(60));
  lines.push('');

  return lines.join('\n');
}

/**
 * Generate percentage bar for status display
 *
 * @param {number} count - Count for this status
 * @param {number} total - Total count
 * @returns {string} Percentage bar or empty string
 */
function getPercentageBar(count, total) {
  if (total === 0) return '';
  const pct = Math.round((count / total) * 100);
  return `(${pct}%)`;
}

/**
 * Generate CSV export for phase progress
 *
 * @param {string} phase - Phase identifier
 * @returns {string} CSV formatted data
 */
function generateCSV(phase) {
  const tasks = storage.queryTaskProgress({ phase });
  const lines = [];

  // Header
  lines.push([
    'id',
    'phase',
    'plan',
    'task_name',
    'status',
    'started_at',
    'completed_at',
    'token_count',
    'agent_id',
    'checkpoint_id',
    'error_message',
    'retry_count'
  ].join(','));

  // Data rows
  tasks.forEach(task => {
    // Escape CSV fields with quotes if they contain commas
    const escape = (s) => {
      if (s === null || s === undefined) return '';
      const str = String(s);
      return str.includes(',') || str.includes('"') || str.includes('\n')
        ? `"${str.replace(/"/g, '""')}"`
        : str;
    };

    lines.push([
      escape(task.id),
      escape(task.phase),
      escape(task.plan),
      escape(task.task_name),
      escape(task.status),
      escape(task.started_at || ''),
      escape(task.completed_at || ''),
      escape(task.token_count),
      escape(task.agent_id || ''),
      escape(task.checkpoint_id || ''),
      escape(task.error_message || ''),
      escape(task.retry_count)
    ].join(','));
  });

  return lines.join('\n');
}

/**
 * Generate timeline visualization for a phase
 *
 * @param {string} phase - Phase identifier
 * @returns {string} Timeline visualization
 */
function generateTimeline(phase) {
  const tasks = storage.queryTaskProgress({
    phase,
    sort_by: 'started_at',
    sort_order: 'ASC'
  });

  if (tasks.length === 0) {
    return `No tasks found for phase ${phase}`;
  }

  const lines = [];
  lines.push('');
  lines.push(`Timeline: Phase ${phase}`);
  lines.push('='.repeat(60));
  lines.push('');

  // Find earliest and latest timestamps for scaling
  const startTimes = tasks
    .filter(t => t.started_at)
    .map(t => new Date(t.started_at).getTime());
  const endTimes = tasks
    .filter(t => t.completed_at)
    .map(t => new Date(t.completed_at).getTime());

  if (startTimes.length === 0) {
    return 'No timestamped tasks found.';
  }

  const earliestTime = Math.min(...startTimes);
  const latestTime = Math.max(
    ...endTimes.length > 0 ? endTimes : [Date.now()]
  );
  const totalDuration = latestTime - earliestTime;

  // Status colors/indicators
  const statusIcons = {
    completed: '✓',
    in_progress: '→',
    pending: '○',
    blocked: '⚠',
    failed: '✗',
    skipped: '⊘'
  };

  tasks.forEach(task => {
    const icon = statusIcons[task.status] || '?';
    const startTime = task.started_at
      ? new Date(task.started_at).getTime()
      : earliestTime;
    const offset = startTime - earliestTime;
    const position = totalDuration > 0
      ? Math.round((offset / totalDuration) * 50)
      : 0;

    const positionBar = ' '.repeat(position) + icon;

    lines.push(`${positionBar} ${task.task_name} [${task.plan}]`);
    lines.push(`   Status: ${task.status}`);

    if (task.started_at) {
      lines.push(`   Started: ${formatTimestamp(task.started_at)}`);
    }
    if (task.completed_at) {
      lines.push(`   Completed: ${formatTimestamp(task.completed_at)}`);
      if (task.started_at) {
        const duration = new Date(task.completed_at).getTime() -
                         new Date(task.started_at).getTime();
        lines.push(`   Duration: ${formatDuration(duration)}`);
      }
    }
    if (task.token_count > 0) {
      lines.push(`   Tokens: ${formatNumber(task.token_count)}`);
    }
    if (task.error_message) {
      lines.push(`   Error: ${task.error_message}`);
    }
    lines.push('');
  });

  lines.push('='.repeat(60));
  lines.push('');

  return lines.join('\n');
}

/**
 * Generate compact summary table
 *
 * @param {string} phase - Phase identifier
 * @param {Object} [summary=null] - Pre-fetched phase summary (optional)
 * @returns {string} Compact table string
 */
function generateSummaryTable(phase, summary = null) {
  if (!summary) {
    summary = service.getPhaseSummary(phase);
  }
  const byStatus = summary.tasks.by_status;
  const lines = [];

  lines.push('');
  lines.push(`Phase ${phase} Summary`);
  lines.push('-'.repeat(40));

  // Progress line
  const pct = summary.progress.progress_percentage;
  lines.push(`Progress: ${pct.toFixed(0)}% ${generateProgressBar(pct, 20)}`);

  // Tasks line
  lines.push(`Tasks: ${byStatus.completed}/${byStatus.total} ` +
    `(${byStatus.in_progress} in progress, ${byStatus.blocked} blocked)`);

  // Time line
  const duration = formatDuration(summary.timing.duration_minutes * 60 * 1000);
  lines.push(`Time: ${duration}`);

  // Tokens line
  lines.push(`Tokens: ${formatNumber(summary.efficiency.total_tokens)}`);

  lines.push('');

  return lines.join('\n');
}

/**
 * Generate JSON output for programmatic consumption
 *
 * @param {string} phase - Phase identifier
 * @returns {string} JSON string
 */
function generateJSON(phase) {
  const summary = service.getPhaseSummary(phase);
  return JSON.stringify(summary, null, 2);
}

/**
 * Generate multi-phase summary report
 *
 * @param {Array<string>} phases - Array of phase identifiers
 * @returns {string} Multi-phase report
 */
function generateMultiPhaseReport(phases) {
  const lines = [];

  lines.push('');
  lines.push('Multi-Phase Progress Report');
  lines.push('='.repeat(60));
  lines.push('');
  lines.push('Phase'.padEnd(15) + 'Progress'.padEnd(12) + 'Tasks'.padEnd(12) + 'Duration');
  lines.push('-'.repeat(60));

  phases.forEach(phase => {
    const summary = service.getPhaseSummary(phase);
    const pct = summary.progress.progress_percentage.toFixed(0).padStart(3) + '%';
    const tasks = `${summary.tasks.by_status.completed}/${summary.tasks.by_status.total}`.padStart(7);
    const duration = formatDuration(summary.timing.duration_minutes * 60 * 1000);

    lines.push(
      phase.padEnd(15) +
      pct.padEnd(12) +
      tasks.padEnd(12) +
      duration
    );
  });

  lines.push('');
  lines.push('='.repeat(60));
  lines.push('');

  return lines.join('\n');
}

/**
 * Generate checkpoint history report
 *
 * @param {string} phase - Phase identifier
 * @param {number} [limit=20] - Number of checkpoints to show
 * @returns {string} Checkpoint history report
 */
function generateCheckpointReport(phase, limit = 20) {
  const checkpoints = service.getCheckpointHistory(phase, limit);

  if (checkpoints.length === 0) {
    return `No checkpoints found for phase ${phase}`;
  }

  const lines = [];
  lines.push('');
  lines.push(`Checkpoint History: Phase ${phase}`);
  lines.push('='.repeat(60));
  lines.push('');

  checkpoints.forEach(cp => {
    lines.push(`Checkpoint: ${cp.checkpoint_id}`);
    lines.push(`  Time: ${formatTimestamp(cp.timestamp)}`);
    lines.push(`  Reason: ${cp.reason}`);
    if (cp.plan) {
      lines.push(`  Plan: ${cp.plan}`);
    }
    lines.push(`  Tokens: ${formatNumber(cp.token_count)}`);
    if (cp.agent_type) {
      lines.push(`  Agent: ${cp.agent_type} (${cp.agent_id || 'unknown'})`);
    }
    if (cp.resumed_at) {
      lines.push(`  Resumed: ${formatTimestamp(cp.resumed_at)}`);
    }
    lines.push('');
  });

  lines.push('='.repeat(60));
  lines.push('');

  return lines.join('\n');
}

module.exports = {
  formatDuration,
  formatTimestamp,
  formatNumber,
  generateProgressBar,
  generateProgressReport,
  generateCSV,
  generateTimeline,
  generateSummaryTable,
  generateJSON,
  generateMultiPhaseReport,
  generateCheckpointReport
};
