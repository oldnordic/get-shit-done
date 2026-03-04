#!/usr/bin/env node

/**
 * Orchestrator CLI - Run the handoff processor
 *
 * Usage:
 *   node orchestrator.js run [--dry-run] [--interval MS]
 *   node orchestrator.js status
 *   node orchestrator.js list [--pending]
 *   node orchestrator cleanup [--hours N]
 *
 * @module get-shit-done/bin/orchestrator
 */

const fs = require('fs');
const path = require('path');

function findProjectRoot() {
  let currentDir = __dirname;
  while (currentDir !== '/') {
    const planningDir = path.join(currentDir, '.planning');
    if (fs.existsSync(planningDir)) {
      const parentPlanning = path.join(path.dirname(currentDir), '.planning');
      if (fs.existsSync(parentPlanning)) {
        currentDir = path.dirname(currentDir);
      } else {
        return currentDir;
      }
    } else {
      currentDir = path.dirname(currentDir);
    }
  }
  return process.cwd();
}

const PROJECT_ROOT = findProjectRoot();
const orchestrator = require('../lib/orchestrator');

// CLI helpers
function parseArgs(args) {
  const parsed = { _: [], options: {} };
  let currentKey = null;

  args.forEach(arg => {
    if (arg.startsWith('--')) {
      if (currentKey) parsed.options[currentKey] = true;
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

  if (currentKey) parsed.options[currentKey] = true;
  return parsed;
}

async function main() {
  const args = process.argv.slice(2);
  const parsed = parseArgs(args);

  if (parsed._.length === 0) {
    console.log(`
Orchestrator CLI - Handoff processing and agent spawning

Usage: node orchestrator.js <command> [args]

Commands:
  run                    Start the orchestrator loop
    [--dry-run]         Simulate processing without spawning
    [--interval MS]      Poll interval (default: 1000)
    [--concurrent N]     Max concurrent jobs (default: 1)

  status                 Show queue status
  list [--pending]       List handoffs in queue
  cleanup [--hours N]    Remove old completed handoffs (default: 24h)

Examples:
  node orchestrator.js run
  node orchestrator.js run --dry-run --interval 5000
  node orchestrator.js status
  node orchestrator.js list --pending
`);
    process.exit(0);
  }

  const cmd = parsed._[0];
  const cmdArgs = parsed._.slice(1);

  try {
    switch (cmd) {
      case 'run':
        await orchestrator.runOrchestrator(PROJECT_ROOT, {
          dryRun: parsed.options['dry-run'] || false,
          pollInterval: parsed.options.interval ? parseInt(parsed.options.interval) : 1000,
          maxConcurrent: parsed.options.concurrent ? parseInt(parsed.options.concurrent) : 1
        });
        break;

      case 'status':
        const status = orchestrator.getQueueStatus(PROJECT_ROOT);
        console.log('\nQueue Status:');
        console.log(`  Total:     ${status.total}`);
        console.log(`  Pending:   ${status.pending}`);
        console.log(`  Processing: ${status.processing}`);
        console.log(`  Completed: ${status.completed}`);
        console.log(`  Failed:    ${status.failed}`);
        console.log('');
        break;

      case 'list': {
        const db = orchestrator.initOrchestratorDb(PROJECT_ROOT);
        let sql = 'SELECT * FROM handoff_queue ORDER BY created_at DESC';
        const params = [];

        if (parsed.options.pending) {
          sql = 'SELECT * FROM handoff_queue WHERE status = ? ORDER BY created_at DESC';
          params.push('pending');
        }

        const stmt = db.prepare(sql);
        const entries = stmt.all(...params);
        db.close();

        console.log(`\nHandoffs (${entries.length}):\n`);
        entries.forEach(e => {
          console.log(`  ${e.handoff_id.slice(0, 8)}... | ${e.status} | ${e.handoff_type}`);
          console.log(`    From: ${e.from_agent_type} | Priority: ${e.priority}`);
          console.log(`    Created: ${e.created_at}`);
          if (e.error_message) {
            console.log(`    Error: ${e.error_message}`);
          }
          console.log('');
        });
        break;
      }

      case 'cleanup':
        const hours = parsed.options.hours ? parseInt(parsed.options.hours) : 24;
        const deleted = orchestrator.cleanupQueue(PROJECT_ROOT, hours);
        console.log(`Cleaned up ${deleted} handoffs older than ${hours}h`);
        break;

      default:
        console.error(`Unknown command: ${cmd}`);
        process.exit(1);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { main };
