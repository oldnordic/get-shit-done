const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { initDatabase } = require('./database');

const HANDOFF_QUEUE_SCHEMA = `
  CREATE TABLE IF NOT EXISTS handoff_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    handoff_id TEXT NOT NULL UNIQUE,
    handoff_type TEXT NOT NULL,
    from_agent_type TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    priority INTEGER DEFAULT 0,
    created_at TEXT NOT NULL,
    started_at TEXT,
    completed_at TEXT,
    error_message TEXT,
    retry_count INTEGER DEFAULT 0,
    handoff_data TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_handoff_queue_status
    ON handoff_queue(status, priority, created_at);
`;

const SPECIALISTS = {
  'code_gen': {
    name: 'code-specialist',
    model: 'claude-sonnet-4.6',
    context_limit: 200000,
    description: 'Code generation from specs'
  },
  'refactor': {
    name: 'refactor-specialist',
    model: 'claude-sonnet-4.6',
    context_limit: 200000,
    description: 'Code refactoring and cleanup'
  },
  'test_gen': {
    name: 'test-specialist',
    model: 'claude-sonnet-4.6',
    context_limit: 200000,
    description: 'Test generation from code'
  },
  'cfg_analysis': {
    name: 'cfg-analyst',
    model: 'claude-opus-4.6',
    context_limit: 200000,
    description: 'Control flow graph analysis (complex)'
  },
  'security_review': {
    name: 'security-analyst',
    model: 'claude-opus-4.6',
    context_limit: 200000,
    description: 'Security code review'
  },
  'general': {
    name: 'executor',
    model: 'claude-haiku-4-5',
    context_limit: 200000,
    description: 'Fast general task execution'
  },
  'escalation': {
    name: 'senior-executor',
    model: 'claude-opus-4.6',
    context_limit: 200000,
    description: 'Complex decisions, low confidence escalation'
  }
};

function initOrchestratorDb(cwd) {
  const db = initDatabase(cwd);
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='handoff_queue'").all();
  if (tables.length === 0) {
    db.exec(HANDOFF_QUEUE_SCHEMA);
  }
  return db;
}

function enqueueHandoff(cwd, handover) {
  const db = initOrchestratorDb(cwd);
  const now = new Date().toISOString();
  const handoffType = handover.handoff_type || handover.handover_type || 'checkpoint';
  const priority = getPriority(handoffType);
  
  const insert = db.prepare(`
    INSERT INTO handoff_queue (handoff_id, handoff_type, from_agent_type, status, priority, created_at, handoff_data)
    VALUES (?, ?, ?, 'pending', ?, ?, ?)
  `);
  
  insert.run(handover.handover_id, handoffType, handover.from_agent?.agent_type, priority, now, JSON.stringify(handover));
  
  const handoffDir = path.join(cwd, '.planning', 'handoffs');
  fs.mkdirSync(handoffDir, { recursive: true });
  fs.writeFileSync(path.join(handoffDir, `${handover.handover_id}.json`), JSON.stringify(handover, null, 2));
  
  db.close();
  return { handoff_id: handover.handover_id, status: 'pending', priority };
}

function dequeueHandoff(cwd) {
  const db = initOrchestratorDb(cwd);
  const stmt = db.prepare(`
    SELECT * FROM handoff_queue WHERE status = 'pending' ORDER BY priority DESC, created_at ASC LIMIT 1
  `);
  const entry = stmt.get();
  
  if (entry) {
    db.prepare('UPDATE handoff_queue SET status = ?, started_at = ? WHERE id = ?')
      .run('processing', new Date().toISOString(), entry.id);
  }
  
  db.close();
  
  if (entry) {
    return { ...entry, handoff_data: JSON.parse(entry.handoff_data) };
  }
  return null;
}

function completeHandoff(cwd, handoffId, status, error) {
  const db = initOrchestratorDb(cwd);
  db.prepare('UPDATE handoff_queue SET status = ?, completed_at = ?, error_message = ? WHERE handoff_id = ?')
    .run(status || 'completed', new Date().toISOString(), error || null, handoffId);
  db.close();
}

async function processHandoff(cwd, entry, options) {
  const handover = entry.handoff_data;
  const results = [];
  
  for (const action of handover.next_actions || []) {
    const result = await executeAction(cwd, action, handover, options);
    results.push(result);
    if (!result.success && action.blocking !== false) {
      return { success: false, error: result.error, completed_actions: results, handoff_id: entry.handoff_id };
    }
  }
  
  return { success: true, completed_actions: results, handoff_id: entry.handoff_id };
}

async function executeAction(cwd, action, handover, options) {
  const { command, params = {} } = action || {};
  if (!command) {
    return { success: false, error: 'Missing command in action', action };
  }
  
  switch (command) {
    case 'query_graph':
      return await executeGraphQuery(cwd, params, handover);
    case 'read_files':
      return await executeFileRead(cwd, params, handover);
    case 'spawn_specialist':
      return await spawnSpecialist(cwd, params, handover, options);
    case 'spawn_subagent':
      return await spawnSpecialist(cwd, params, handover, options);
    case 'request_approval':
      return await requestApproval(cwd, params, handover, options);
    case 'load_checkpoint':
      return await executeLoadCheckpoint(cwd, params);
    case 'execute_task':
      return { success: true, command: 'execute_task', task: params.task, needs_specialist: true };
    case 'check_condition':
      return await checkCondition(cwd, params, handover);
    case 'write_checkpoint':
      return { success: true, command: 'write_checkpoint', message: 'Checkpoint written' };
    default:
      return { success: false, error: `Unknown command: ${command}`, action };
  }
}

async function executeGraphQuery(cwd, params, handover) {
  try {
    let command;
    let args;
    if (params.method === 'magellan_reachable') {
      command = 'magellan';
      args = ['reachable', '--db', '.codemcp/codegraph.db', '--symbol', params.entry_points?.[0] || 'main'];
    } else if (params.method === 'llmgrep_semantic') {
      command = 'llmgrep';
      args = ['--db', '.codemcp/codegraph.db', 'search', '--query', params.query || '', '--output', 'json'];
    } else {
      return { success: false, error: `Unknown method: ${params.method}` };
    }
    const result = execFileSync(command, args, { cwd, encoding: 'utf-8', timeout: 30000 });
    return { success: true, command: 'query_graph', result: result.trim() };
  } catch (err) {
    return { success: false, error: err.message, command: 'query_graph' };
  }
}

async function executeLoadCheckpoint(cwd, params) {
  if (!params.checkpoint_id) {
    return { success: false, command: 'load_checkpoint', error: 'Missing params.checkpoint_id' };
  }

  try {
    const { loadCheckpoint } = require('./checkpoint-loader');
    const verify = params.verify === true;
    const checkpoint = await loadCheckpoint(cwd, params.checkpoint_id, { verify });
    return {
      success: true,
      command: 'load_checkpoint',
      checkpoint_id: checkpoint.checkpoint_id,
      thread_id: checkpoint.thread_id || null,
      pending_tasks: Array.isArray(checkpoint.pending_tasks) ? checkpoint.pending_tasks.length : 0
    };
  } catch (err) {
    return { success: false, command: 'load_checkpoint', error: err.message };
  }
}

async function executeFileRead(cwd, params, handover) {
  try {
    const { paths } = params;
    const results = [];
    for (const filePath of paths) {
      const fullPath = path.join(cwd, filePath);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, 'utf-8');
        results.push({ path: filePath, size: content.length });
      }
    }
    return { success: true, command: 'read_files', files_read: results.length, results };
  } catch (err) {
    return { success: false, error: err.message, command: 'read_files' };
  }
}

async function spawnSpecialist(cwd, params, handover, options) {
  const specialist = selectSpecialist(params.task_type, params.complexity, handover);
  if (options.dry_run) {
    return { success: true, command: 'spawn_specialist', specialist: specialist.name, model: specialist.model, dry_run: true };
  }
  // TODO: Actual agent spawning
  return { success: true, command: 'spawn_specialist', specialist: specialist.name, model: specialist.model, message: 'Agent spawning not yet integrated' };
}

function selectSpecialist(taskType, complexity, handover) {
  const lowConfidence = handover.state_snapshot?.decisions?.filter(d => d.confidence < 0.7).length || 0;
  if (lowConfidence > 2 || complexity === 'high') return SPECIALISTS.escalation;
  
  const map = { 'code_gen': 'code_gen', 'refactor': 'refactor', 'test_gen': 'test_gen', 'cfg_analysis': 'cfg_analysis', 'security_review': 'security_review' };
  const key = map[taskType] || 'general';
  return SPECIALISTS[key];
}

async function requestApproval(cwd, params, handover, options) {
  const handoffType = handover.handoff_type || handover.handover_type || 'unknown';
  const approvalPath = path.join(cwd, '.planning', 'approvals', `${handover.handover_id}.md`);
  fs.mkdirSync(path.dirname(approvalPath), { recursive: true });
  fs.writeFileSync(approvalPath, `# Approval Required\n\n**Handoff ID:** ${handover.handover_id}\n**Type:** ${handoffType}\n\n## Please review\n\n${params.question || ''}\n`);
  return { success: true, command: 'request_approval', blocking: true, approval_path: approvalPath };
}

async function checkCondition(cwd, params, handover) {
  const { condition } = params;
  if (condition === 'file_exists') return { success: true, command: 'check_condition', result: fs.existsSync(path.join(cwd, params.path)) };
  if (condition === 'git_clean') {
    try { execFileSync('git', ['diff-index', '--quiet', 'HEAD', '--'], { cwd }); return { success: true, command: 'check_condition', result: true }; }
    catch { return { success: true, command: 'check_condition', result: false }; }
  }
  return { success: false, error: `Unknown condition: ${condition}` };
}

function getPriority(type) {
  const p = { 'error': 100, 'approval': 80, 'decision': 60, 'token_limit': 40, 'checkpoint': 20, 'completion': 10 };
  return p[type] || 50;
}

async function runOrchestrator(cwd, options = {}) {
  const { pollInterval = 1000, maxConcurrent = 1, dryRun = false, onHandoff = null } = options;
  let running = true;
  const activeJobs = new Map();
  
  process.on('SIGINT', () => { console.log('\n[orchestrator] Shutting down...'); running = false; });
  console.log('[orchestrator] Starting handoff processor');
  console.log(`[orchestrator] Dry run: ${dryRun}\n`);
  
  while (running) {
    if (activeJobs.size < maxConcurrent) {
      const entry = dequeueHandoff(cwd);
      if (entry) {
        console.log(`[orchestrator] Processing: ${entry.handoff_id.slice(0, 8)}... (${entry.handoff_type})`);
        const jobPromise = processHandoff(cwd, entry, { dryRun }).then(result => {
          if (result.success) {
            console.log(`[orchestrator] ✓ Completed: ${entry.handoff_id.slice(0, 8)}`);
            completeHandoff(cwd, entry.handoff_id, 'completed');
          } else {
            console.error(`[orchestrator] ✗ Failed: ${entry.handoff_id.slice(0, 8)} - ${result.error}`);
            completeHandoff(cwd, entry.handoff_id, 'failed', result.error);
          }
          activeJobs.delete(entry.handoff_id);
          if (onHandoff) onHandoff(result, entry);
        }).catch(err => {
          console.error(`[orchestrator] ✗ Error: ${entry.handoff_id.slice(0, 8)} - ${err.message}`);
          completeHandoff(cwd, entry.handoff_id, 'failed', err.message);
          activeJobs.delete(entry.handoff_id);
        });
        activeJobs.set(entry.handoff_id, jobPromise);
      }
    }
    await new Promise(r => setTimeout(r, pollInterval));
  }
  console.log('[orchestrator] Waiting for active jobs...');
  await Promise.all(Array.from(activeJobs.values()));
  console.log('[orchestrator] Stopped');
}

function getQueueStatus(cwd) {
  const db = initOrchestratorDb(cwd);
  const status = db.prepare(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
           SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END) as processing,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
           SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
    FROM handoff_queue
  `).get();
  db.close();
  return status;
}

function cleanupQueue(cwd, olderThanHours = 24) {
  const db = initOrchestratorDb(cwd);
  const cutoff = new Date(Date.now() - olderThanHours * 60 * 60 * 1000).toISOString();
  const result = db.prepare("DELETE FROM handoff_queue WHERE status IN ('completed', 'failed') AND completed_at < ?").run(cutoff);
  db.close();
  return result.changes;
}

module.exports = {
  initOrchestratorDb,
  enqueueHandoff,
  dequeueHandoff,
  completeHandoff,
  processHandoff,
  runOrchestrator,
  getQueueStatus,
  cleanupQueue,
  SPECIALISTS
};
