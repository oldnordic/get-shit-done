#!/usr/bin/env node

/**
 * GSD Tools — CLI utility for GSD workflow operations
 *
 * Replaces repetitive inline bash patterns across ~50 GSD command/workflow/agent files.
 * Centralizes: config parsing, model resolution, phase lookup, git commits, summary verification.
 *
 * Usage: node pathfinder-tools.js <command> [args] [--raw]
 *
 * Atomic Commands:
 *   state load                         Load project config + state
 *   state update <field> <value>       Update a STATE.md field
 *   state get [section]                Get STATE.md content or section
 *   state patch --field val ...        Batch update STATE.md fields
 *   resolve-model <agent-type>         Get model for agent based on profile
 *   find-phase <phase>                 Find phase directory by number
 *   commit <message> [--files f1 f2]   Commit planning docs
 *   verify-summary <path>              Verify a SUMMARY.md file
 *   generate-slug <text>               Convert text to URL-safe slug
 *   current-timestamp [format]         Get timestamp (full|date|filename)
 *   list-todos [area]                  Count and enumerate pending todos
 *   verify-path-exists <path>          Check file/directory existence
 *   config-ensure-section              Initialize .planning/config.json
 *   history-digest                     Aggregate all SUMMARY.md data
 *   summary-extract <path> [--fields]  Extract structured data from SUMMARY.md
 *   state-snapshot                     Structured parse of STATE.md
 *   phase-plan-index <phase>           Index plans with waves and status
 *   websearch <query>                  Search web via Brave API (if configured)
 *     [--limit N] [--freshness day|week|month]
 *
 * Phase Operations:
 *   phase next-decimal <phase>         Calculate next decimal phase number
 *   phase add <description>            Append new phase to roadmap + create dir
 *   phase insert <after> <description> Insert decimal phase after existing
 *   phase remove <phase> [--force]     Remove phase, renumber all subsequent
 *   phase complete <phase>             Mark phase done, update state + roadmap
 *
 * Roadmap Operations:
 *   roadmap get-phase <phase>          Extract phase section from ROADMAP.md
 *   roadmap analyze                    Full roadmap parse with disk status
 *
 * Milestone Operations:
 *   milestone complete <version>       Archive milestone, create MILESTONES.md
 *     [--name <name>]
 *
 * Validation:
 *   validate consistency               Check phase numbering, disk/roadmap sync
 *
 * Progress:
 *   progress [json|table|bar]          Render progress in various formats
 *
 * Todos:
 *   todo complete <filename>           Move todo from pending to completed
 *
 * Scaffolding:
 *   scaffold context --phase <N>       Create CONTEXT.md template
 *   scaffold uat --phase <N>           Create UAT.md template
 *   scaffold verification --phase <N>  Create VERIFICATION.md template
 *   scaffold phase-dir --phase <N>     Create phase directory
 *     --name <name>
 *
 * Frontmatter CRUD:
 *   frontmatter get <file> [--field k] Extract frontmatter as JSON
 *   frontmatter set <file> --field k   Update single frontmatter field
 *     --value jsonVal
 *   frontmatter merge <file>           Merge JSON into frontmatter
 *     --data '{json}'
 *   frontmatter validate <file>        Validate required fields
 *     --schema plan|summary|verification
 *
 * Verification Suite:
 *   verify plan-structure <file>       Check PLAN.md structure + tasks
 *   verify phase-completeness <phase>  Check all plans have summaries
 *   verify references <file>           Check @-refs + paths resolve
 *   verify commits <h1> [h2] ...      Batch verify commit hashes
 *   verify artifacts <plan-file>       Check must_haves.artifacts
 *   verify key-links <plan-file>       Check must_haves.key_links
 *
 * Template Fill:
 *   template fill summary --phase N    Create pre-filled SUMMARY.md
 *     [--plan M] [--name "..."]
 *     [--fields '{json}']
 *   template fill plan --phase N       Create pre-filled PLAN.md
 *     [--plan M] [--type execute|tdd]
 *     [--wave N] [--fields '{json}']
 *   template fill verification         Create pre-filled VERIFICATION.md
 *     --phase N [--fields '{json}']
 *
 * State Progression:
 *   state advance-plan                 Increment plan counter
 *   state record-metric --phase N      Record execution metrics
 *     --plan M --duration Xmin
 *     [--tasks N] [--files N]
 *   state update-progress              Recalculate progress bar
 *   state add-decision --summary "..."  Add decision to STATE.md
 *     [--phase N] [--rationale "..."]
 *   state add-blocker --text "..."     Add blocker
 *   state resolve-blocker --text "..." Remove blocker
 *   state record-session               Update session continuity
 *     --stopped-at "..."
 *     [--resume-file path]
 *
 * Checkpoint Operations:
 *   checkpoint init                     Initialize database
 *   checkpoint save <data>              Save checkpoint JSON
 *   checkpoint write-for-agent <type>   Write checkpoint for agent type
 *     <data>
 *   checkpoint load --agent <id>        Load checkpoint by agent ID
 *   checkpoint list [--agent id]        List checkpoints with filters
 *     [--status s] [--limit N] [--sort field]
 *   checkpoint count <content>          Count tokens for content
 *     [--file path]
 *   checkpoint status                   Show checkpoint system status
 *   checkpoint verify <id>              Verify checkpoint state
 *   checkpoint repair <id>              Repair checkpoint with current state
 *
 *   Compaction Operations:
 *     checkpoint compact thread <thread-id>       Compact checkpoints in thread
 *       [--threshold N] [--keep N]               Custom threshold/recent count
 *     checkpoint compact before <date>           Compact checkpoints before date
 *       [--thread <id>] [--dry-run]              Optional thread filter, preview mode
 *     checkpoint compact status <thread-id>      Check if thread needs compaction
 *     checkpoint compact list-summaries           List all summary checkpoints
 *
 *   Time Travel Operations:
 *     checkpoint rollback <checkpoint-id>         Rollback to checkpoint state
 *       [--dry-run] [--force] [--no-branch]      Preview, force restore, skip branch creation
 *     checkpoint return [--delete-branch]        Return from rollback to original state
 *     checkpoint history <checkpoint-id>         Show checkpoint timeline with ancestors/descendants
 *     checkpoint timeline <thread-id>            Show full thread timeline with git commits
 *
 * Thread Operations:
 *   thread create --phase <N> --name <name>   Create new thread for phase
 *   thread list [--phase <N>]                 List threads (optionally filter by phase)
 *   thread status <thread-id>                 Get detailed thread status with checkpoints
 *     [--raw]
 *   thread checkpoints <thread-id>            List all checkpoints in thread
 *     [--limit N] [--include-archived]
 *   thread narrative <thread-id>              Get thread narrative summary
 *
 * Handoff Operations:
 *   handoff generate <checkpoint-id> <agent-type>  Generate HANDOFF signal
 *     [--reason <text>] [--next-agent <type>] [--work-summary <text>]
 *
 * Maintenance Operations:
 *   token budget <thread-id>                    Show thread token budget status
 *   token stats                                 Show system-wide token statistics
 *   token auto-compact <thread-id>              Trigger auto-compaction
 *     [--force] [--dry-run]                     Force compaction, preview mode
 *   orphan detect [--type <type>] [--thread <id>] Detect orphaned checkpoints
 *   orphan stats                                Show orphan statistics
 *   orphan cleanup [--older-than N] [--mark-only] Clean up orphan checkpoints
 *     [--dry-run]                               Preview mode
 *   orphan adopt <checkpoint-id> <thread-id>     Reassign orphan to new thread
 *   migration find                              Find legacy agent-history.json files
 *   migration validate <filepath>               Validate legacy file structure
 *   migration estimate <filepath>               Estimate migration token cost
 *   migration migrate <filepath>                Migrate legacy file to database
 *     [--thread <id>] [--batch N] [--dry-run]   Custom thread, batch size, preview
 *   migration auto [--confirm]                  Auto-migrate all found files
 *
 * Graph Operations (ForgeKit Integration):
 *   graph status                               Check ForgeKit/graph database availability
 *   graph seeds --files <paths>                Capture query seeds for checkpoint
 *     [--entry-points <symbols>] [--phase <N>] [--plan <M>]
 *   graph boundary <checkpoint-id>             Query context boundary from checkpoint seeds
 *   graph drift <checkpoint-id>                Detect code drift since checkpoint
 *   graph find-dependents <files>              Find files that depend on modified files
 *   graph reachable <symbol> [--depth N]       Find code reachable from symbol
 *   graph symbols <file>                       List exported symbols in file
 *   graph usages <symbol> [--file <path>]      Find usages of a symbol
 *
 * Smart Context Operations (Forge-based):
 *   smart status                               Check forge_py availability
 *   smart index [--db <name>]                  Index current workspace
 *   smart find <query> [--db <name>]           Find symbols by query
 *   smart refs <symbol> [--db <name>]          Find references to symbol
 *   smart impact <symbol> [--db <name>]        Analyze impact of changing symbol
 *   smart resume <checkpoint-id> [--db <name>] Load smart context for resume
 *   smart context <checkpoint-id> [--db <name>] Get full smart context
 *
 * Compound Commands (workflow-specific initialization):
 *   init execute-phase <phase>         All context for execute-phase workflow
 *   init plan-phase <phase>            All context for plan-phase workflow
 *   init new-project                   All context for new-project workflow
 *   init new-milestone                 All context for new-milestone workflow
 *   init quick <description>           All context for quick workflow
 *   init resume                        All context for resume-project workflow
 *   init verify-work <phase>           All context for verify-work workflow
 *   init phase-op <phase>              Generic phase operation context
 *   init todos [area]                  All context for todo workflows
 *   init milestone-op                  All context for milestone operations
 *   init map-codebase                  All context for map-codebase workflow
 *   init progress                      All context for progress workflow
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { randomUUID } = require('crypto');
const { initDatabase, SCHEMA_VERSION } = require('../lib/database');
const { validateCheckpoint } = require('../lib/validation');
const tokenCounter = require('../lib/token-counter');
const checkpointWriter = require('../lib/checkpoint-writer');
const { loadCheckpoint, listCheckpoints, verifyCheckpointState, repairCheckpoint, getCheckpointTimeline } = require('../lib/checkpoint-loader');
const { generateHandoffSignal, parseHandoffSignal } = require('../lib/handoff-signaler');
const threadManager = require('../lib/thread-manager');
const compactor = require('../lib/checkpoint-compactor');
const timeTravel = require('../lib/time-travel');
const tokenBudget = require('../lib/token-budget-aware');
const orphanDetector = require('../lib/orphan-detector');
const migration = require('../lib/migration');
const graphHelper = require('../lib/checkpoint-graph-helper');

// Smart Context (Forge-based)
let forgeService, smartContext, checkpointLoaderSmart;
try {
  forgeService = require('../lib/forge-service');
  smartContext = require('../lib/smart-context');
  checkpointLoaderSmart = require('../lib/checkpoint-loader-smart');
} catch (e) {
  // Smart context modules optional - fallback to graph-helper
}

// ─── Model Profile Table ─────────────────────────────────────────────────────

const MODEL_PROFILES = {
  'gsd-planner':              { quality: 'opus', balanced: 'opus',   budget: 'sonnet' },
  'gsd-roadmapper':           { quality: 'opus', balanced: 'sonnet', budget: 'sonnet' },
  'gsd-executor':             { quality: 'opus', balanced: 'sonnet', budget: 'sonnet' },
  'gsd-phase-researcher':     { quality: 'opus', balanced: 'sonnet', budget: 'haiku' },
  'gsd-project-researcher':   { quality: 'opus', balanced: 'sonnet', budget: 'haiku' },
  'gsd-research-synthesizer': { quality: 'sonnet', balanced: 'sonnet', budget: 'haiku' },
  'gsd-debugger':             { quality: 'opus', balanced: 'sonnet', budget: 'sonnet' },
  'gsd-codebase-mapper':      { quality: 'sonnet', balanced: 'haiku', budget: 'haiku' },
  'gsd-verifier':             { quality: 'sonnet', balanced: 'sonnet', budget: 'haiku' },
  'gsd-plan-checker':         { quality: 'sonnet', balanced: 'sonnet', budget: 'haiku' },
  'gsd-integration-checker':  { quality: 'sonnet', balanced: 'sonnet', budget: 'haiku' },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseIncludeFlag(args) {
  const includeIndex = args.indexOf('--include');
  if (includeIndex === -1) return new Set();
  const includeValue = args[includeIndex + 1];
  if (!includeValue) return new Set();
  return new Set(includeValue.split(',').map(s => s.trim()));
}

function parseResumeCheckpointFlag(args) {
  const resumeIndex = args.indexOf('--resume-checkpoint');
  if (resumeIndex === -1) return null;
  const checkpointId = args[resumeIndex + 1];
  if (!checkpointId) return null;
  return checkpointId;
}

function safeReadFile(filePath) {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

function loadConfig(cwd) {
  const configPath = path.join(cwd, '.planning', 'config.json');
  const defaults = {
    model_profile: 'balanced',
    commit_docs: true,
    search_gitignored: false,
    branching_strategy: 'none',
    phase_branch_template: 'gsd/phase-{phase}-{slug}',
    milestone_branch_template: 'gsd/{milestone}-{slug}',
    research: true,
    plan_checker: true,
    verifier: true,
    parallelization: true,
    brave_search: false,
  };

  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw);

    const get = (key, nested) => {
      if (parsed[key] !== undefined) return parsed[key];
      if (nested && parsed[nested.section] && parsed[nested.section][nested.field] !== undefined) {
        return parsed[nested.section][nested.field];
      }
      return undefined;
    };

    const parallelization = (() => {
      const val = get('parallelization');
      if (typeof val === 'boolean') return val;
      if (typeof val === 'object' && val !== null && 'enabled' in val) return val.enabled;
      return defaults.parallelization;
    })();

    return {
      model_profile: get('model_profile') ?? defaults.model_profile,
      commit_docs: get('commit_docs', { section: 'planning', field: 'commit_docs' }) ?? defaults.commit_docs,
      search_gitignored: get('search_gitignored', { section: 'planning', field: 'search_gitignored' }) ?? defaults.search_gitignored,
      branching_strategy: get('branching_strategy', { section: 'git', field: 'branching_strategy' }) ?? defaults.branching_strategy,
      phase_branch_template: get('phase_branch_template', { section: 'git', field: 'phase_branch_template' }) ?? defaults.phase_branch_template,
      milestone_branch_template: get('milestone_branch_template', { section: 'git', field: 'milestone_branch_template' }) ?? defaults.milestone_branch_template,
      research: get('research', { section: 'workflow', field: 'research' }) ?? defaults.research,
      plan_checker: get('plan_checker', { section: 'workflow', field: 'plan_check' }) ?? defaults.plan_checker,
      verifier: get('verifier', { section: 'workflow', field: 'verifier' }) ?? defaults.verifier,
      parallelization,
      brave_search: get('brave_search') ?? defaults.brave_search,
    };
  } catch {
    return defaults;
  }
}

function isGitIgnored(cwd, targetPath) {
  try {
    execSync('git check-ignore -q -- ' + targetPath.replace(/[^a-zA-Z0-9._\-/]/g, ''), {
      cwd,
      stdio: 'pipe',
    });
    return true;
  } catch {
    return false;
  }
}

function execGit(cwd, args) {
  try {
    const escaped = args.map(a => {
      if (/^[a-zA-Z0-9._\-/=:@]+$/.test(a)) return a;
      return "'" + a.replace(/'/g, "'\\''") + "'";
    });
    const stdout = execSync('git ' + escaped.join(' '), {
      cwd,
      stdio: 'pipe',
      encoding: 'utf-8',
    });
    return { exitCode: 0, stdout: stdout.trim(), stderr: '' };
  } catch (err) {
    return {
      exitCode: err.status ?? 1,
      stdout: (err.stdout ?? '').toString().trim(),
      stderr: (err.stderr ?? '').toString().trim(),
    };
  }
}

function normalizePhaseName(phase) {
  const match = phase.match(/^(\d+(?:\.\d+)?)/);
  if (!match) return phase;
  const num = match[1];
  const parts = num.split('.');
  const padded = parts[0].padStart(2, '0');
  return parts.length > 1 ? `${padded}.${parts[1]}` : padded;
}

function extractFrontmatter(content) {
  const frontmatter = {};
  const match = content.match(/^---\n([\s\S]+?)\n---/);
  if (!match) return frontmatter;

  const yaml = match[1];
  const lines = yaml.split('\n');

  // Stack to track nested objects: [{obj, key, indent}]
  // obj = object to write to, key = current key collecting array items, indent = indentation level
  let stack = [{ obj: frontmatter, key: null, indent: -1 }];

  for (const line of lines) {
    // Skip empty lines
    if (line.trim() === '') continue;

    // Calculate indentation (number of leading spaces)
    const indentMatch = line.match(/^(\s*)/);
    const indent = indentMatch ? indentMatch[1].length : 0;

    // Pop stack back to appropriate level
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }

    const current = stack[stack.length - 1];

    // Check for key: value pattern
    const keyMatch = line.match(/^(\s*)([a-zA-Z0-9_-]+):\s*(.*)/);
    if (keyMatch) {
      const key = keyMatch[2];
      const value = keyMatch[3].trim();

      if (value === '' || value === '[') {
        // Key with no value or opening bracket — could be nested object or array
        // We'll determine based on next lines, for now create placeholder
        current.obj[key] = value === '[' ? [] : {};
        current.key = null;
        // Push new context for potential nested content
        stack.push({ obj: current.obj[key], key: null, indent });
      } else if (value.startsWith('[') && value.endsWith(']')) {
        // Inline array: key: [a, b, c]
        current.obj[key] = value.slice(1, -1).split(',').map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean);
        current.key = null;
      } else {
        // Simple key: value
        current.obj[key] = value.replace(/^["']|["']$/g, '');
        current.key = null;
      }
    } else if (line.trim().startsWith('- ')) {
      // Array item
      const itemValue = line.trim().slice(2).replace(/^["']|["']$/g, '');

      // If current context is an empty object, convert to array
      if (typeof current.obj === 'object' && !Array.isArray(current.obj) && Object.keys(current.obj).length === 0) {
        // Find the key in parent that points to this object and convert it
        const parent = stack.length > 1 ? stack[stack.length - 2] : null;
        if (parent) {
          for (const k of Object.keys(parent.obj)) {
            if (parent.obj[k] === current.obj) {
              parent.obj[k] = [itemValue];
              current.obj = parent.obj[k];
              break;
            }
          }
        }
      } else if (Array.isArray(current.obj)) {
        current.obj.push(itemValue);
      }
    }
  }

  return frontmatter;
}

function reconstructFrontmatter(obj) {
  const lines = [];
  for (const [key, value] of Object.entries(obj)) {
    if (value === null || value === undefined) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${key}: []`);
      } else if (value.every(v => typeof v === 'string') && value.length <= 3 && value.join(', ').length < 60) {
        lines.push(`${key}: [${value.join(', ')}]`);
      } else {
        lines.push(`${key}:`);
        for (const item of value) {
          lines.push(`  - ${typeof item === 'string' && (item.includes(':') || item.includes('#')) ? `"${item}"` : item}`);
        }
      }
    } else if (typeof value === 'object') {
      lines.push(`${key}:`);
      for (const [subkey, subval] of Object.entries(value)) {
        if (subval === null || subval === undefined) continue;
        if (Array.isArray(subval)) {
          if (subval.length === 0) {
            lines.push(`  ${subkey}: []`);
          } else if (subval.every(v => typeof v === 'string') && subval.length <= 3 && subval.join(', ').length < 60) {
            lines.push(`  ${subkey}: [${subval.join(', ')}]`);
          } else {
            lines.push(`  ${subkey}:`);
            for (const item of subval) {
              lines.push(`    - ${typeof item === 'string' && (item.includes(':') || item.includes('#')) ? `"${item}"` : item}`);
            }
          }
        } else if (typeof subval === 'object') {
          lines.push(`  ${subkey}:`);
          for (const [subsubkey, subsubval] of Object.entries(subval)) {
            if (subsubval === null || subsubval === undefined) continue;
            if (Array.isArray(subsubval)) {
              if (subsubval.length === 0) {
                lines.push(`    ${subsubkey}: []`);
              } else {
                lines.push(`    ${subsubkey}:`);
                for (const item of subsubval) {
                  lines.push(`      - ${item}`);
                }
              }
            } else {
              lines.push(`    ${subsubkey}: ${subsubval}`);
            }
          }
        } else {
          const sv = String(subval);
          lines.push(`  ${subkey}: ${sv.includes(':') || sv.includes('#') ? `"${sv}"` : sv}`);
        }
      }
    } else {
      const sv = String(value);
      if (sv.includes(':') || sv.includes('#') || sv.startsWith('[') || sv.startsWith('{')) {
        lines.push(`${key}: "${sv}"`);
      } else {
        lines.push(`${key}: ${sv}`);
      }
    }
  }
  return lines.join('\n');
}

function spliceFrontmatter(content, newObj) {
  const yamlStr = reconstructFrontmatter(newObj);
  const match = content.match(/^---\n[\s\S]+?\n---/);
  if (match) {
    return `---\n${yamlStr}\n---` + content.slice(match[0].length);
  }
  return `---\n${yamlStr}\n---\n\n` + content;
}

function parseMustHavesBlock(content, blockName) {
  // Extract a specific block from must_haves in raw frontmatter YAML
  // Handles 3-level nesting: must_haves > artifacts/key_links > [{path, provides, ...}]
  const fmMatch = content.match(/^---\n([\s\S]+?)\n---/);
  if (!fmMatch) return [];

  const yaml = fmMatch[1];
  // Find the block (e.g., "truths:", "artifacts:", "key_links:")
  const blockPattern = new RegExp(`^\\s{4}${blockName}:\\s*$`, 'm');
  const blockStart = yaml.search(blockPattern);
  if (blockStart === -1) return [];

  const afterBlock = yaml.slice(blockStart);
  const blockLines = afterBlock.split('\n').slice(1); // skip the header line

  const items = [];
  let current = null;

  for (const line of blockLines) {
    // Stop at same or lower indent level (non-continuation)
    if (line.trim() === '') continue;
    const indent = line.match(/^(\s*)/)[1].length;
    if (indent <= 4 && line.trim() !== '') break; // back to must_haves level or higher

    if (line.match(/^\s{6}-\s+/)) {
      // New list item at 6-space indent
      if (current) items.push(current);
      current = {};
      // Check if it's a simple string item
      const simpleMatch = line.match(/^\s{6}-\s+"?([^"]+)"?\s*$/);
      if (simpleMatch && !line.includes(':')) {
        current = simpleMatch[1];
      } else {
        // Key-value on same line as dash: "- path: value"
        const kvMatch = line.match(/^\s{6}-\s+(\w+):\s*"?([^"]*)"?\s*$/);
        if (kvMatch) {
          current = {};
          current[kvMatch[1]] = kvMatch[2];
        }
      }
    } else if (current && typeof current === 'object') {
      // Continuation key-value at 8+ space indent
      const kvMatch = line.match(/^\s{8,}(\w+):\s*"?([^"]*)"?\s*$/);
      if (kvMatch) {
        const val = kvMatch[2];
        // Try to parse as number
        current[kvMatch[1]] = /^\d+$/.test(val) ? parseInt(val, 10) : val;
      }
      // Array items under a key
      const arrMatch = line.match(/^\s{10,}-\s+"?([^"]+)"?\s*$/);
      if (arrMatch) {
        // Find the last key added and convert to array
        const keys = Object.keys(current);
        const lastKey = keys[keys.length - 1];
        if (lastKey && !Array.isArray(current[lastKey])) {
          current[lastKey] = current[lastKey] ? [current[lastKey]] : [];
        }
        if (lastKey) current[lastKey].push(arrMatch[1]);
      }
    }
  }
  if (current) items.push(current);

  return items;
}

function output(result, raw, rawValue) {
  if (raw && rawValue !== undefined) {
    process.stdout.write(String(rawValue));
  } else {
    process.stdout.write(JSON.stringify(result, null, 2));
  }
  process.exit(0);
}

function error(message) {
  process.stderr.write('Error: ' + message + '\n');
  process.exit(1);
}

// ─── Commands ─────────────────────────────────────────────────────────────────

function cmdGenerateSlug(text, raw) {
  if (!text) {
    error('text required for slug generation');
  }

  const slug = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const result = { slug };
  output(result, raw, slug);
}

function cmdCurrentTimestamp(format, raw) {
  const now = new Date();
  let result;

  switch (format) {
    case 'date':
      result = now.toISOString().split('T')[0];
      break;
    case 'filename':
      result = now.toISOString().replace(/:/g, '-').replace(/\..+/, '');
      break;
    case 'full':
    default:
      result = now.toISOString();
      break;
  }

  output({ timestamp: result }, raw, result);
}

function cmdListTodos(cwd, area, raw) {
  const pendingDir = path.join(cwd, '.planning', 'todos', 'pending');

  let count = 0;
  const todos = [];

  try {
    const files = fs.readdirSync(pendingDir).filter(f => f.endsWith('.md'));

    for (const file of files) {
      try {
        const content = fs.readFileSync(path.join(pendingDir, file), 'utf-8');
        const createdMatch = content.match(/^created:\s*(.+)$/m);
        const titleMatch = content.match(/^title:\s*(.+)$/m);
        const areaMatch = content.match(/^area:\s*(.+)$/m);

        const todoArea = areaMatch ? areaMatch[1].trim() : 'general';

        // Apply area filter if specified
        if (area && todoArea !== area) continue;

        count++;
        todos.push({
          file,
          created: createdMatch ? createdMatch[1].trim() : 'unknown',
          title: titleMatch ? titleMatch[1].trim() : 'Untitled',
          area: todoArea,
          path: path.join('.planning', 'todos', 'pending', file),
        });
      } catch {}
    }
  } catch {}

  const result = { count, todos };
  output(result, raw, count.toString());
}

function cmdVerifyPathExists(cwd, targetPath, raw) {
  if (!targetPath) {
    error('path required for verification');
  }

  const fullPath = path.isAbsolute(targetPath) ? targetPath : path.join(cwd, targetPath);

  try {
    const stats = fs.statSync(fullPath);
    const type = stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : 'other';
    const result = { exists: true, type };
    output(result, raw, 'true');
  } catch {
    const result = { exists: false, type: null };
    output(result, raw, 'false');
  }
}

function cmdConfigEnsureSection(cwd, raw) {
  const configPath = path.join(cwd, '.planning', 'config.json');
  const planningDir = path.join(cwd, '.planning');

  // Ensure .planning directory exists
  try {
    if (!fs.existsSync(planningDir)) {
      fs.mkdirSync(planningDir, { recursive: true });
    }
  } catch (err) {
    error('Failed to create .planning directory: ' + err.message);
  }

  // Check if config already exists
  if (fs.existsSync(configPath)) {
    const result = { created: false, reason: 'already_exists' };
    output(result, raw, 'exists');
    return;
  }

  // Detect Brave Search API key availability
  const homedir = require('os').homedir();
  const braveKeyFile = path.join(homedir, '.gsd', 'brave_api_key');
  const hasBraveSearch = !!(process.env.BRAVE_API_KEY || fs.existsSync(braveKeyFile));

  // Create default config
  const defaults = {
    model_profile: 'balanced',
    commit_docs: true,
    search_gitignored: false,
    branching_strategy: 'none',
    phase_branch_template: 'gsd/phase-{phase}-{slug}',
    milestone_branch_template: 'gsd/{milestone}-{slug}',
    workflow: {
      research: true,
      plan_check: true,
      verifier: true,
    },
    parallelization: true,
    brave_search: hasBraveSearch,
  };

  try {
    fs.writeFileSync(configPath, JSON.stringify(defaults, null, 2), 'utf-8');
    const result = { created: true, path: '.planning/config.json' };
    output(result, raw, 'created');
  } catch (err) {
    error('Failed to create config.json: ' + err.message);
  }
}

function cmdConfigSet(cwd, keyPath, value, raw) {
  const configPath = path.join(cwd, '.planning', 'config.json');

  if (!keyPath) {
    error('Usage: config-set <key.path> <value>');
  }

  // Parse value (handle booleans and numbers)
  let parsedValue = value;
  if (value === 'true') parsedValue = true;
  else if (value === 'false') parsedValue = false;
  else if (!isNaN(value) && value !== '') parsedValue = Number(value);

  // Load existing config or start with empty object
  let config = {};
  try {
    if (fs.existsSync(configPath)) {
      config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
    }
  } catch (err) {
    error('Failed to read config.json: ' + err.message);
  }

  // Set nested value using dot notation (e.g., "workflow.research")
  const keys = keyPath.split('.');
  let current = config;
  for (let i = 0; i < keys.length - 1; i++) {
    const key = keys[i];
    if (current[key] === undefined || typeof current[key] !== 'object') {
      current[key] = {};
    }
    current = current[key];
  }
  current[keys[keys.length - 1]] = parsedValue;

  // Write back
  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8');
    const result = { updated: true, key: keyPath, value: parsedValue };
    output(result, raw, `${keyPath}=${parsedValue}`);
  } catch (err) {
    error('Failed to write config.json: ' + err.message);
  }
}

function cmdHistoryDigest(cwd, raw) {
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const digest = { phases: {}, decisions: [], tech_stack: new Set() };

  if (!fs.existsSync(phasesDir)) {
    digest.tech_stack = [];
    output(digest, raw);
    return;
  }

  try {
    const phaseDirs = fs.readdirSync(phasesDir, { withFileTypes: true })
      .filter(e => e.isDirectory())
      .map(e => e.name)
      .sort();

    for (const dir of phaseDirs) {
      const dirPath = path.join(phasesDir, dir);
      const summaries = fs.readdirSync(dirPath).filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md');

      for (const summary of summaries) {
        try {
          const content = fs.readFileSync(path.join(dirPath, summary), 'utf-8');
          const fm = extractFrontmatter(content);
          
          const phaseNum = fm.phase || dir.split('-')[0];
          
          if (!digest.phases[phaseNum]) {
            digest.phases[phaseNum] = {
              name: fm.name || dir.split('-').slice(1).join(' ') || 'Unknown',
              provides: new Set(),
              affects: new Set(),
              patterns: new Set(),
            };
          }

          // Merge provides
          if (fm['dependency-graph'] && fm['dependency-graph'].provides) {
            fm['dependency-graph'].provides.forEach(p => digest.phases[phaseNum].provides.add(p));
          } else if (fm.provides) {
            fm.provides.forEach(p => digest.phases[phaseNum].provides.add(p));
          }

          // Merge affects
          if (fm['dependency-graph'] && fm['dependency-graph'].affects) {
            fm['dependency-graph'].affects.forEach(a => digest.phases[phaseNum].affects.add(a));
          }

          // Merge patterns
          if (fm['patterns-established']) {
            fm['patterns-established'].forEach(p => digest.phases[phaseNum].patterns.add(p));
          }

          // Merge decisions
          if (fm['key-decisions']) {
            fm['key-decisions'].forEach(d => {
              digest.decisions.push({ phase: phaseNum, decision: d });
            });
          }

          // Merge tech stack
          if (fm['tech-stack'] && fm['tech-stack'].added) {
            fm['tech-stack'].added.forEach(t => digest.tech_stack.add(typeof t === 'string' ? t : t.name));
          }

        } catch (e) {
          // Skip malformed summaries
        }
      }
    }

    // Convert Sets to Arrays for JSON output
    Object.keys(digest.phases).forEach(p => {
      digest.phases[p].provides = [...digest.phases[p].provides];
      digest.phases[p].affects = [...digest.phases[p].affects];
      digest.phases[p].patterns = [...digest.phases[p].patterns];
    });
    digest.tech_stack = [...digest.tech_stack];

    output(digest, raw);
  } catch (e) {
    error('Failed to generate history digest: ' + e.message);
  }
}

function cmdPhasesList(cwd, options, raw) {
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const { type, phase } = options;

  // If no phases directory, return empty
  if (!fs.existsSync(phasesDir)) {
    if (type) {
      output({ files: [], count: 0 }, raw, '');
    } else {
      output({ directories: [], count: 0 }, raw, '');
    }
    return;
  }

  try {
    // Get all phase directories
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    let dirs = entries.filter(e => e.isDirectory()).map(e => e.name);

    // Sort numerically (handles decimals: 01, 02, 02.1, 02.2, 03)
    dirs.sort((a, b) => {
      const aNum = parseFloat(a.match(/^(\d+(?:\.\d+)?)/)?.[1] || '0');
      const bNum = parseFloat(b.match(/^(\d+(?:\.\d+)?)/)?.[1] || '0');
      return aNum - bNum;
    });

    // If filtering by phase number
    if (phase) {
      const normalized = normalizePhaseName(phase);
      const match = dirs.find(d => d.startsWith(normalized));
      if (!match) {
        output({ files: [], count: 0, phase_dir: null, error: 'Phase not found' }, raw, '');
        return;
      }
      dirs = [match];
    }

    // If listing files of a specific type
    if (type) {
      const files = [];
      for (const dir of dirs) {
        const dirPath = path.join(phasesDir, dir);
        const dirFiles = fs.readdirSync(dirPath);

        let filtered;
        if (type === 'plans') {
          filtered = dirFiles.filter(f => f.endsWith('-PLAN.md') || f === 'PLAN.md');
        } else if (type === 'summaries') {
          filtered = dirFiles.filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md');
        } else {
          filtered = dirFiles;
        }

        files.push(...filtered.sort());
      }

      const result = {
        files,
        count: files.length,
        phase_dir: phase ? dirs[0].replace(/^\d+(?:\.\d+)?-?/, '') : null,
      };
      output(result, raw, files.join('\n'));
      return;
    }

    // Default: list directories
    output({ directories: dirs, count: dirs.length }, raw, dirs.join('\n'));
  } catch (e) {
    error('Failed to list phases: ' + e.message);
  }
}

function cmdRoadmapGetPhase(cwd, phaseNum, raw) {
  const roadmapPath = path.join(cwd, '.planning', 'ROADMAP.md');

  if (!fs.existsSync(roadmapPath)) {
    output({ found: false, error: 'ROADMAP.md not found' }, raw, '');
    return;
  }

  try {
    const content = fs.readFileSync(roadmapPath, 'utf-8');

    // Escape special regex chars in phase number, handle decimal
    const escapedPhase = phaseNum.replace(/\./g, '\\.');

    // Match "### Phase X:" or "### Phase X.Y:" with optional name
    const phasePattern = new RegExp(
      `###\\s*Phase\\s+${escapedPhase}:\\s*([^\\n]+)`,
      'i'
    );
    const headerMatch = content.match(phasePattern);

    if (!headerMatch) {
      output({ found: false, phase_number: phaseNum }, raw, '');
      return;
    }

    const phaseName = headerMatch[1].trim();
    const headerIndex = headerMatch.index;

    // Find the end of this section (next ### or end of file)
    const restOfContent = content.slice(headerIndex);
    const nextHeaderMatch = restOfContent.match(/\n###\s+Phase\s+\d/i);
    const sectionEnd = nextHeaderMatch
      ? headerIndex + nextHeaderMatch.index
      : content.length;

    const section = content.slice(headerIndex, sectionEnd).trim();

    // Extract goal if present
    const goalMatch = section.match(/\*\*Goal:\*\*\s*([^\n]+)/i);
    const goal = goalMatch ? goalMatch[1].trim() : null;

    output(
      {
        found: true,
        phase_number: phaseNum,
        phase_name: phaseName,
        goal,
        section,
      },
      raw,
      section
    );
  } catch (e) {
    error('Failed to read ROADMAP.md: ' + e.message);
  }
}

function cmdPhaseNextDecimal(cwd, basePhase, raw) {
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const normalized = normalizePhaseName(basePhase);

  // Check if phases directory exists
  if (!fs.existsSync(phasesDir)) {
    output(
      {
        found: false,
        base_phase: normalized,
        next: `${normalized}.1`,
        existing: [],
      },
      raw,
      `${normalized}.1`
    );
    return;
  }

  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name);

    // Check if base phase exists
    const baseExists = dirs.some(d => d.startsWith(normalized + '-') || d === normalized);

    // Find existing decimal phases for this base
    const decimalPattern = new RegExp(`^${normalized}\\.(\\d+)`);
    const existingDecimals = [];

    for (const dir of dirs) {
      const match = dir.match(decimalPattern);
      if (match) {
        existingDecimals.push(`${normalized}.${match[1]}`);
      }
    }

    // Sort numerically
    existingDecimals.sort((a, b) => {
      const aNum = parseFloat(a);
      const bNum = parseFloat(b);
      return aNum - bNum;
    });

    // Calculate next decimal
    let nextDecimal;
    if (existingDecimals.length === 0) {
      nextDecimal = `${normalized}.1`;
    } else {
      const lastDecimal = existingDecimals[existingDecimals.length - 1];
      const lastNum = parseInt(lastDecimal.split('.')[1], 10);
      nextDecimal = `${normalized}.${lastNum + 1}`;
    }

    output(
      {
        found: baseExists,
        base_phase: normalized,
        next: nextDecimal,
        existing: existingDecimals,
      },
      raw,
      nextDecimal
    );
  } catch (e) {
    error('Failed to calculate next decimal phase: ' + e.message);
  }
}

function cmdStateLoad(cwd, raw) {
  const config = loadConfig(cwd);
  const planningDir = path.join(cwd, '.planning');

  let stateRaw = '';
  try {
    stateRaw = fs.readFileSync(path.join(planningDir, 'STATE.md'), 'utf-8');
  } catch {}

  const configExists = fs.existsSync(path.join(planningDir, 'config.json'));
  const roadmapExists = fs.existsSync(path.join(planningDir, 'ROADMAP.md'));
  const stateExists = stateRaw.length > 0;

  const result = {
    config,
    state_raw: stateRaw,
    state_exists: stateExists,
    roadmap_exists: roadmapExists,
    config_exists: configExists,
  };

  // For --raw, output a condensed key=value format
  if (raw) {
    const c = config;
    const lines = [
      `model_profile=${c.model_profile}`,
      `commit_docs=${c.commit_docs}`,
      `branching_strategy=${c.branching_strategy}`,
      `phase_branch_template=${c.phase_branch_template}`,
      `milestone_branch_template=${c.milestone_branch_template}`,
      `parallelization=${c.parallelization}`,
      `research=${c.research}`,
      `plan_checker=${c.plan_checker}`,
      `verifier=${c.verifier}`,
      `config_exists=${configExists}`,
      `roadmap_exists=${roadmapExists}`,
      `state_exists=${stateExists}`,
    ];
    process.stdout.write(lines.join('\n'));
    process.exit(0);
  }

  output(result);
}

function cmdStateGet(cwd, section, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  try {
    const content = fs.readFileSync(statePath, 'utf-8');
    
    if (!section) {
      output({ content }, raw, content);
      return;
    }

    // Try to find markdown section or field
    const fieldEscaped = section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    
    // Check for **field:** value
    const fieldPattern = new RegExp(`\\*\\*${fieldEscaped}:\\*\\*\\s*(.*)`, 'i');
    const fieldMatch = content.match(fieldPattern);
    if (fieldMatch) {
      output({ [section]: fieldMatch[1].trim() }, raw, fieldMatch[1].trim());
      return;
    }

    // Check for ## Section
    const sectionPattern = new RegExp(`##\\s*${fieldEscaped}\\s*\n([\\s\\S]*?)(?=\\n##|$)`, 'i');
    const sectionMatch = content.match(sectionPattern);
    if (sectionMatch) {
      output({ [section]: sectionMatch[1].trim() }, raw, sectionMatch[1].trim());
      return;
    }

    output({ error: `Section or field "${section}" not found` }, raw, '');
  } catch {
    error('STATE.md not found');
  }
}

function cmdStatePatch(cwd, patches, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  try {
    let content = fs.readFileSync(statePath, 'utf-8');
    const results = { updated: [], failed: [] };

    for (const [field, value] of Object.entries(patches)) {
      const fieldEscaped = field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(`(\\*\\*${fieldEscaped}:\\*\\*\\s*)(.*)`, 'i');
      
      if (pattern.test(content)) {
        content = content.replace(pattern, `$1${value}`);
        results.updated.push(field);
      } else {
        results.failed.push(field);
      }
    }

    if (results.updated.length > 0) {
      fs.writeFileSync(statePath, content, 'utf-8');
    }

    output(results, raw, results.updated.length > 0 ? 'true' : 'false');
  } catch {
    error('STATE.md not found');
  }
}

function cmdStateUpdate(cwd, field, value) {
  if (!field || value === undefined) {
    error('field and value required for state update');
  }

  const statePath = path.join(cwd, '.planning', 'STATE.md');
  try {
    let content = fs.readFileSync(statePath, 'utf-8');
    const fieldEscaped = field.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(\\*\\*${fieldEscaped}:\\*\\*\\s*)(.*)`, 'i');
    if (pattern.test(content)) {
      content = content.replace(pattern, `$1${value}`);
      fs.writeFileSync(statePath, content, 'utf-8');
      output({ updated: true });
    } else {
      output({ updated: false, reason: `Field "${field}" not found in STATE.md` });
    }
  } catch {
    output({ updated: false, reason: 'STATE.md not found' });
  }
}

// ─── State Progression Engine ────────────────────────────────────────────────

function stateExtractField(content, fieldName) {
  const pattern = new RegExp(`\\*\\*${fieldName}:\\*\\*\\s*(.+)`, 'i');
  const match = content.match(pattern);
  return match ? match[1].trim() : null;
}

function stateReplaceField(content, fieldName, newValue) {
  const escaped = fieldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(\\*\\*${escaped}:\\*\\*\\s*)(.*)`, 'i');
  if (pattern.test(content)) {
    return content.replace(pattern, `$1${newValue}`);
  }
  return null;
}

function cmdStateAdvancePlan(cwd, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  if (!fs.existsSync(statePath)) { output({ error: 'STATE.md not found' }, raw); return; }

  let content = fs.readFileSync(statePath, 'utf-8');
  const currentPlan = parseInt(stateExtractField(content, 'Current Plan'), 10);
  const totalPlans = parseInt(stateExtractField(content, 'Total Plans in Phase'), 10);
  const today = new Date().toISOString().split('T')[0];

  if (isNaN(currentPlan) || isNaN(totalPlans)) {
    output({ error: 'Cannot parse Current Plan or Total Plans in Phase from STATE.md' }, raw);
    return;
  }

  if (currentPlan >= totalPlans) {
    content = stateReplaceField(content, 'Status', 'Phase complete — ready for verification') || content;
    content = stateReplaceField(content, 'Last Activity', today) || content;
    fs.writeFileSync(statePath, content, 'utf-8');
    output({ advanced: false, reason: 'last_plan', current_plan: currentPlan, total_plans: totalPlans, status: 'ready_for_verification' }, raw, 'false');
  } else {
    const newPlan = currentPlan + 1;
    content = stateReplaceField(content, 'Current Plan', String(newPlan)) || content;
    content = stateReplaceField(content, 'Status', 'Ready to execute') || content;
    content = stateReplaceField(content, 'Last Activity', today) || content;
    fs.writeFileSync(statePath, content, 'utf-8');
    output({ advanced: true, previous_plan: currentPlan, current_plan: newPlan, total_plans: totalPlans }, raw, 'true');
  }
}

function cmdStateRecordMetric(cwd, options, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  if (!fs.existsSync(statePath)) { output({ error: 'STATE.md not found' }, raw); return; }

  let content = fs.readFileSync(statePath, 'utf-8');
  const { phase, plan, duration, tasks, files } = options;

  if (!phase || !plan || !duration) {
    output({ error: 'phase, plan, and duration required' }, raw);
    return;
  }

  // Find Performance Metrics section and its table
  const metricsPattern = /(##\s*Performance Metrics[\s\S]*?\n\|[^\n]+\n\|[-|\s]+\n)([\s\S]*?)(?=\n##|\n$|$)/i;
  const metricsMatch = content.match(metricsPattern);

  if (metricsMatch) {
    const tableHeader = metricsMatch[1];
    let tableBody = metricsMatch[2].trimEnd();
    const newRow = `| Phase ${phase} P${plan} | ${duration} | ${tasks || '-'} tasks | ${files || '-'} files |`;

    if (tableBody.trim() === '' || tableBody.includes('None yet')) {
      tableBody = newRow;
    } else {
      tableBody = tableBody + '\n' + newRow;
    }

    content = content.replace(metricsPattern, `${tableHeader}${tableBody}\n`);
    fs.writeFileSync(statePath, content, 'utf-8');
    output({ recorded: true, phase, plan, duration }, raw, 'true');
  } else {
    output({ recorded: false, reason: 'Performance Metrics section not found in STATE.md' }, raw, 'false');
  }
}

function cmdStateUpdateProgress(cwd, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  if (!fs.existsSync(statePath)) { output({ error: 'STATE.md not found' }, raw); return; }

  let content = fs.readFileSync(statePath, 'utf-8');

  // Count summaries across all phases
  const phasesDir = path.join(cwd, '.planning', 'phases');
  let totalPlans = 0;
  let totalSummaries = 0;

  if (fs.existsSync(phasesDir)) {
    const phaseDirs = fs.readdirSync(phasesDir, { withFileTypes: true })
      .filter(e => e.isDirectory()).map(e => e.name);
    for (const dir of phaseDirs) {
      const files = fs.readdirSync(path.join(phasesDir, dir));
      totalPlans += files.filter(f => f.match(/-PLAN\.md$/i)).length;
      totalSummaries += files.filter(f => f.match(/-SUMMARY\.md$/i)).length;
    }
  }

  const percent = totalPlans > 0 ? Math.round(totalSummaries / totalPlans * 100) : 0;
  const barWidth = 10;
  const filled = Math.round(percent / 100 * barWidth);
  const bar = '\u2588'.repeat(filled) + '\u2591'.repeat(barWidth - filled);
  const progressStr = `[${bar}] ${percent}%`;

  const progressPattern = /(\*\*Progress:\*\*\s*).*/i;
  if (progressPattern.test(content)) {
    content = content.replace(progressPattern, `$1${progressStr}`);
    fs.writeFileSync(statePath, content, 'utf-8');
    output({ updated: true, percent, completed: totalSummaries, total: totalPlans, bar: progressStr }, raw, progressStr);
  } else {
    output({ updated: false, reason: 'Progress field not found in STATE.md' }, raw, 'false');
  }
}

function cmdStateAddDecision(cwd, options, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  if (!fs.existsSync(statePath)) { output({ error: 'STATE.md not found' }, raw); return; }

  const { phase, summary, rationale } = options;
  if (!summary) { output({ error: 'summary required' }, raw); return; }

  let content = fs.readFileSync(statePath, 'utf-8');
  const entry = `- [Phase ${phase || '?'}]: ${summary}${rationale ? ` — ${rationale}` : ''}`;

  // Find Decisions section (various heading patterns)
  const sectionPattern = /(###?\s*(?:Decisions|Decisions Made|Accumulated.*Decisions)\s*\n)([\s\S]*?)(?=\n###?|\n##[^#]|$)/i;
  const match = content.match(sectionPattern);

  if (match) {
    let sectionBody = match[2];
    // Remove placeholders
    sectionBody = sectionBody.replace(/None yet\.?\s*\n?/gi, '').replace(/No decisions yet\.?\s*\n?/gi, '');
    sectionBody = sectionBody.trimEnd() + '\n' + entry + '\n';
    content = content.replace(sectionPattern, `${match[1]}${sectionBody}`);
    fs.writeFileSync(statePath, content, 'utf-8');
    output({ added: true, decision: entry }, raw, 'true');
  } else {
    output({ added: false, reason: 'Decisions section not found in STATE.md' }, raw, 'false');
  }
}

function cmdStateAddBlocker(cwd, text, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  if (!fs.existsSync(statePath)) { output({ error: 'STATE.md not found' }, raw); return; }
  if (!text) { output({ error: 'text required' }, raw); return; }

  let content = fs.readFileSync(statePath, 'utf-8');
  const entry = `- ${text}`;

  const sectionPattern = /(###?\s*(?:Blockers|Blockers\/Concerns|Concerns)\s*\n)([\s\S]*?)(?=\n###?|\n##[^#]|$)/i;
  const match = content.match(sectionPattern);

  if (match) {
    let sectionBody = match[2];
    sectionBody = sectionBody.replace(/None\.?\s*\n?/gi, '').replace(/None yet\.?\s*\n?/gi, '');
    sectionBody = sectionBody.trimEnd() + '\n' + entry + '\n';
    content = content.replace(sectionPattern, `${match[1]}${sectionBody}`);
    fs.writeFileSync(statePath, content, 'utf-8');
    output({ added: true, blocker: text }, raw, 'true');
  } else {
    output({ added: false, reason: 'Blockers section not found in STATE.md' }, raw, 'false');
  }
}

function cmdStateResolveBlocker(cwd, text, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  if (!fs.existsSync(statePath)) { output({ error: 'STATE.md not found' }, raw); return; }
  if (!text) { output({ error: 'text required' }, raw); return; }

  let content = fs.readFileSync(statePath, 'utf-8');

  const sectionPattern = /(###?\s*(?:Blockers|Blockers\/Concerns|Concerns)\s*\n)([\s\S]*?)(?=\n###?|\n##[^#]|$)/i;
  const match = content.match(sectionPattern);

  if (match) {
    const sectionBody = match[2];
    const lines = sectionBody.split('\n');
    const filtered = lines.filter(line => {
      if (!line.startsWith('- ')) return true;
      return !line.toLowerCase().includes(text.toLowerCase());
    });

    let newBody = filtered.join('\n');
    // If section is now empty, add placeholder
    if (!newBody.trim() || !newBody.includes('- ')) {
      newBody = 'None\n';
    }

    content = content.replace(sectionPattern, `${match[1]}${newBody}`);
    fs.writeFileSync(statePath, content, 'utf-8');
    output({ resolved: true, blocker: text }, raw, 'true');
  } else {
    output({ resolved: false, reason: 'Blockers section not found in STATE.md' }, raw, 'false');
  }
}

function cmdStateRecordSession(cwd, options, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  if (!fs.existsSync(statePath)) { output({ error: 'STATE.md not found' }, raw); return; }

  let content = fs.readFileSync(statePath, 'utf-8');
  const now = new Date().toISOString();
  const updated = [];

  // Update Last session / Last Date
  let result = stateReplaceField(content, 'Last session', now);
  if (result) { content = result; updated.push('Last session'); }
  result = stateReplaceField(content, 'Last Date', now);
  if (result) { content = result; updated.push('Last Date'); }

  // Update Stopped at
  if (options.stopped_at) {
    result = stateReplaceField(content, 'Stopped At', options.stopped_at);
    if (!result) result = stateReplaceField(content, 'Stopped at', options.stopped_at);
    if (result) { content = result; updated.push('Stopped At'); }
  }

  // Update Resume file
  const resumeFile = options.resume_file || 'None';
  result = stateReplaceField(content, 'Resume File', resumeFile);
  if (!result) result = stateReplaceField(content, 'Resume file', resumeFile);
  if (result) { content = result; updated.push('Resume File'); }

  if (updated.length > 0) {
    fs.writeFileSync(statePath, content, 'utf-8');
    output({ recorded: true, updated }, raw, 'true');
  } else {
    output({ recorded: false, reason: 'No session fields found in STATE.md' }, raw, 'false');
  }
}

function cmdResolveModel(cwd, agentType, raw) {
  if (!agentType) {
    error('agent-type required');
  }

  const config = loadConfig(cwd);
  const profile = config.model_profile || 'balanced';

  const agentModels = MODEL_PROFILES[agentType];
  if (!agentModels) {
    const result = { model: 'sonnet', profile, unknown_agent: true };
    output(result, raw, 'sonnet');
    return;
  }

  const model = agentModels[profile] || agentModels['balanced'] || 'sonnet';
  const result = { model, profile };
  output(result, raw, model);
}

function cmdFindPhase(cwd, phase, raw) {
  if (!phase) {
    error('phase identifier required');
  }

  const phasesDir = path.join(cwd, '.planning', 'phases');
  const normalized = normalizePhaseName(phase);

  const notFound = { found: false, directory: null, phase_number: null, phase_name: null, plans: [], summaries: [] };

  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();

    const match = dirs.find(d => d.startsWith(normalized));
    if (!match) {
      output(notFound, raw, '');
      return;
    }

    const dirMatch = match.match(/^(\d+(?:\.\d+)?)-?(.*)/);
    const phaseNumber = dirMatch ? dirMatch[1] : normalized;
    const phaseName = dirMatch && dirMatch[2] ? dirMatch[2] : null;

    const phaseDir = path.join(phasesDir, match);
    const phaseFiles = fs.readdirSync(phaseDir);
    const plans = phaseFiles.filter(f => f.endsWith('-PLAN.md') || f === 'PLAN.md').sort();
    const summaries = phaseFiles.filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md').sort();

    const result = {
      found: true,
      directory: path.join('.planning', 'phases', match),
      phase_number: phaseNumber,
      phase_name: phaseName,
      plans,
      summaries,
    };

    output(result, raw, result.directory);
  } catch {
    output(notFound, raw, '');
  }
}

function cmdCommit(cwd, message, files, raw, amend) {
  if (!message && !amend) {
    error('commit message required');
  }

  const config = loadConfig(cwd);

  // Check commit_docs config
  if (!config.commit_docs) {
    const result = { committed: false, hash: null, reason: 'skipped_commit_docs_false' };
    output(result, raw, 'skipped');
    return;
  }

  // Check if .planning is gitignored
  if (isGitIgnored(cwd, '.planning')) {
    const result = { committed: false, hash: null, reason: 'skipped_gitignored' };
    output(result, raw, 'skipped');
    return;
  }

  // Stage files
  const filesToStage = files && files.length > 0 ? files : ['.planning/'];
  for (const file of filesToStage) {
    execGit(cwd, ['add', file]);
  }

  // Commit
  const commitArgs = amend ? ['commit', '--amend', '--no-edit'] : ['commit', '-m', message];
  const commitResult = execGit(cwd, commitArgs);
  if (commitResult.exitCode !== 0) {
    if (commitResult.stdout.includes('nothing to commit') || commitResult.stderr.includes('nothing to commit')) {
      const result = { committed: false, hash: null, reason: 'nothing_to_commit' };
      output(result, raw, 'nothing');
      return;
    }
    const result = { committed: false, hash: null, reason: 'nothing_to_commit', error: commitResult.stderr };
    output(result, raw, 'nothing');
    return;
  }

  // Get short hash
  const hashResult = execGit(cwd, ['rev-parse', '--short', 'HEAD']);
  const hash = hashResult.exitCode === 0 ? hashResult.stdout : null;
  const result = { committed: true, hash, reason: 'committed' };
  output(result, raw, hash || 'committed');
}

function cmdVerifySummary(cwd, summaryPath, checkFileCount, raw) {
  if (!summaryPath) {
    error('summary-path required');
  }

  const fullPath = path.join(cwd, summaryPath);
  const checkCount = checkFileCount || 2;

  // Check 1: Summary exists
  if (!fs.existsSync(fullPath)) {
    const result = {
      passed: false,
      checks: {
        summary_exists: false,
        files_created: { checked: 0, found: 0, missing: [] },
        commits_exist: false,
        self_check: 'not_found',
      },
      errors: ['SUMMARY.md not found'],
    };
    output(result, raw, 'failed');
    return;
  }

  const content = fs.readFileSync(fullPath, 'utf-8');
  const errors = [];

  // Check 2: Spot-check files mentioned in summary
  const mentionedFiles = new Set();
  const patterns = [
    /`([^`]+\.[a-zA-Z]+)`/g,
    /(?:Created|Modified|Added|Updated|Edited):\s*`?([^\s`]+\.[a-zA-Z]+)`?/gi,
  ];

  for (const pattern of patterns) {
    let m;
    while ((m = pattern.exec(content)) !== null) {
      const filePath = m[1];
      if (filePath && !filePath.startsWith('http') && filePath.includes('/')) {
        mentionedFiles.add(filePath);
      }
    }
  }

  const filesToCheck = Array.from(mentionedFiles).slice(0, checkCount);
  const missing = [];
  for (const file of filesToCheck) {
    if (!fs.existsSync(path.join(cwd, file))) {
      missing.push(file);
    }
  }

  // Check 3: Commits exist
  const commitHashPattern = /\b[0-9a-f]{7,40}\b/g;
  const hashes = content.match(commitHashPattern) || [];
  let commitsExist = false;
  if (hashes.length > 0) {
    for (const hash of hashes.slice(0, 3)) {
      const result = execGit(cwd, ['cat-file', '-t', hash]);
      if (result.exitCode === 0 && result.stdout === 'commit') {
        commitsExist = true;
        break;
      }
    }
  }

  // Check 4: Self-check section
  let selfCheck = 'not_found';
  const selfCheckPattern = /##\s*(?:Self[- ]?Check|Verification|Quality Check)/i;
  if (selfCheckPattern.test(content)) {
    const passPattern = /(?:all\s+)?(?:pass|✓|✅|complete|succeeded)/i;
    const failPattern = /(?:fail|✗|❌|incomplete|blocked)/i;
    const checkSection = content.slice(content.search(selfCheckPattern));
    if (failPattern.test(checkSection)) {
      selfCheck = 'failed';
    } else if (passPattern.test(checkSection)) {
      selfCheck = 'passed';
    }
  }

  if (missing.length > 0) errors.push('Missing files: ' + missing.join(', '));
  if (!commitsExist && hashes.length > 0) errors.push('Referenced commit hashes not found in git history');
  if (selfCheck === 'failed') errors.push('Self-check section indicates failure');

  const checks = {
    summary_exists: true,
    files_created: { checked: filesToCheck.length, found: filesToCheck.length - missing.length, missing },
    commits_exist: commitsExist,
    self_check: selfCheck,
  };

  const passed = missing.length === 0 && selfCheck !== 'failed';
  const result = { passed, checks, errors };
  output(result, raw, passed ? 'passed' : 'failed');
}

function cmdTemplateSelect(cwd, planPath, raw) {
  if (!planPath) {
    error('plan-path required');
  }

  try {
    const fullPath = path.join(cwd, planPath);
    const content = fs.readFileSync(fullPath, 'utf-8');
    
    // Simple heuristics
    const taskMatch = content.match(/###\s*Task\s*\d+/g) || [];
    const taskCount = taskMatch.length;
    
    const decisionMatch = content.match(/decision/gi) || [];
    const hasDecisions = decisionMatch.length > 0;
    
    // Count file mentions
    const fileMentions = new Set();
    const filePattern = /`([^`]+\.[a-zA-Z]+)`/g;
    let m;
    while ((m = filePattern.exec(content)) !== null) {
      if (m[1].includes('/') && !m[1].startsWith('http')) {
        fileMentions.add(m[1]);
      }
    }
    const fileCount = fileMentions.size;

    let template = 'templates/summary-standard.md';
    let type = 'standard';

    if (taskCount <= 2 && fileCount <= 3 && !hasDecisions) {
      template = 'templates/summary-minimal.md';
      type = 'minimal';
    } else if (hasDecisions || fileCount > 6 || taskCount > 5) {
      template = 'templates/summary-complex.md';
      type = 'complex';
    }

    const result = { template, type, taskCount, fileCount, hasDecisions };
    output(result, raw, template);
  } catch (e) {
    // Fallback to standard
    output({ template: 'templates/summary-standard.md', type: 'standard', error: e.message }, raw, 'templates/summary-standard.md');
  }
}

function cmdTemplateFill(cwd, templateType, options, raw) {
  if (!templateType) { error('template type required: summary, plan, or verification'); }
  if (!options.phase) { error('--phase required'); }

  const phaseInfo = findPhaseInternal(cwd, options.phase);
  if (!phaseInfo || !phaseInfo.found) { output({ error: 'Phase not found', phase: options.phase }, raw); return; }

  const padded = normalizePhaseName(options.phase);
  const today = new Date().toISOString().split('T')[0];
  const phaseName = options.name || phaseInfo.phase_name || 'Unnamed';
  const phaseSlug = phaseInfo.phase_slug || generateSlugInternal(phaseName);
  const phaseId = `${padded}-${phaseSlug}`;
  const planNum = (options.plan || '01').padStart(2, '0');
  const fields = options.fields || {};

  let frontmatter, body, fileName;

  switch (templateType) {
    case 'summary': {
      frontmatter = {
        phase: phaseId,
        plan: planNum,
        subsystem: '[primary category]',
        tags: [],
        provides: [],
        affects: [],
        'tech-stack': { added: [], patterns: [] },
        'key-files': { created: [], modified: [] },
        'key-decisions': [],
        'patterns-established': [],
        duration: '[X]min',
        completed: today,
        ...fields,
      };
      body = [
        `# Phase ${options.phase}: ${phaseName} Summary`,
        '',
        '**[Substantive one-liner describing outcome]**',
        '',
        '## Performance',
        '- **Duration:** [time]',
        '- **Tasks:** [count completed]',
        '- **Files modified:** [count]',
        '',
        '## Accomplishments',
        '- [Key outcome 1]',
        '- [Key outcome 2]',
        '',
        '## Task Commits',
        '1. **Task 1: [task name]** - `hash`',
        '',
        '## Files Created/Modified',
        '- `path/to/file.ts` - What it does',
        '',
        '## Decisions & Deviations',
        '[Key decisions or "None - followed plan as specified"]',
        '',
        '## Next Phase Readiness',
        '[What\'s ready for next phase]',
      ].join('\n');
      fileName = `${padded}-${planNum}-SUMMARY.md`;
      break;
    }
    case 'plan': {
      const planType = options.type || 'execute';
      const wave = parseInt(options.wave) || 1;
      frontmatter = {
        phase: phaseId,
        plan: planNum,
        type: planType,
        wave,
        depends_on: [],
        files_modified: [],
        autonomous: true,
        user_setup: [],
        must_haves: { truths: [], artifacts: [], key_links: [] },
        ...fields,
      };
      body = [
        `# Phase ${options.phase} Plan ${planNum}: [Title]`,
        '',
        '## Objective',
        '- **What:** [What this plan builds]',
        '- **Why:** [Why it matters for the phase goal]',
        '- **Output:** [Concrete deliverable]',
        '',
        '## Context',
        '@.planning/PROJECT.md',
        '@.planning/ROADMAP.md',
        '@.planning/STATE.md',
        '',
        '## Tasks',
        '',
        '<task type="code">',
        '  <name>[Task name]</name>',
        '  <files>[file paths]</files>',
        '  <action>[What to do]</action>',
        '  <verify>[How to verify]</verify>',
        '  <done>[Definition of done]</done>',
        '</task>',
        '',
        '## Verification',
        '[How to verify this plan achieved its objective]',
        '',
        '## Success Criteria',
        '- [ ] [Criterion 1]',
        '- [ ] [Criterion 2]',
      ].join('\n');
      fileName = `${padded}-${planNum}-PLAN.md`;
      break;
    }
    case 'verification': {
      frontmatter = {
        phase: phaseId,
        verified: new Date().toISOString(),
        status: 'pending',
        score: '0/0 must-haves verified',
        ...fields,
      };
      body = [
        `# Phase ${options.phase}: ${phaseName} — Verification`,
        '',
        '## Observable Truths',
        '| # | Truth | Status | Evidence |',
        '|---|-------|--------|----------|',
        '| 1 | [Truth] | pending | |',
        '',
        '## Required Artifacts',
        '| Artifact | Expected | Status | Details |',
        '|----------|----------|--------|---------|',
        '| [path] | [what] | pending | |',
        '',
        '## Key Link Verification',
        '| From | To | Via | Status | Details |',
        '|------|----|----|--------|---------|',
        '| [source] | [target] | [connection] | pending | |',
        '',
        '## Requirements Coverage',
        '| Requirement | Status | Blocking Issue |',
        '|-------------|--------|----------------|',
        '| [req] | pending | |',
        '',
        '## Result',
        '[Pending verification]',
      ].join('\n');
      fileName = `${padded}-VERIFICATION.md`;
      break;
    }
    default:
      error(`Unknown template type: ${templateType}. Available: summary, plan, verification`);
      return;
  }

  const fullContent = `---\n${reconstructFrontmatter(frontmatter)}\n---\n\n${body}\n`;
  const outPath = path.join(cwd, phaseInfo.directory, fileName);

  if (fs.existsSync(outPath)) {
    output({ error: 'File already exists', path: path.relative(cwd, outPath) }, raw);
    return;
  }

  fs.writeFileSync(outPath, fullContent, 'utf-8');
  const relPath = path.relative(cwd, outPath);
  output({ created: true, path: relPath, template: templateType }, raw, relPath);
}

function cmdPhasePlanIndex(cwd, phase, raw) {
  if (!phase) {
    error('phase required for phase-plan-index');
  }

  const phasesDir = path.join(cwd, '.planning', 'phases');
  const normalized = normalizePhaseName(phase);

  // Find phase directory
  let phaseDir = null;
  let phaseDirName = null;
  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();
    const match = dirs.find(d => d.startsWith(normalized));
    if (match) {
      phaseDir = path.join(phasesDir, match);
      phaseDirName = match;
    }
  } catch {
    // phases dir doesn't exist
  }

  if (!phaseDir) {
    output({ phase: normalized, error: 'Phase not found', plans: [], waves: {}, incomplete: [], has_checkpoints: false }, raw);
    return;
  }

  // Get all files in phase directory
  const phaseFiles = fs.readdirSync(phaseDir);
  const planFiles = phaseFiles.filter(f => f.endsWith('-PLAN.md') || f === 'PLAN.md').sort();
  const summaryFiles = phaseFiles.filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md');

  // Build set of plan IDs with summaries
  const completedPlanIds = new Set(
    summaryFiles.map(s => s.replace('-SUMMARY.md', '').replace('SUMMARY.md', ''))
  );

  const plans = [];
  const waves = {};
  const incomplete = [];
  let hasCheckpoints = false;

  for (const planFile of planFiles) {
    const planId = planFile.replace('-PLAN.md', '').replace('PLAN.md', '');
    const planPath = path.join(phaseDir, planFile);
    const content = fs.readFileSync(planPath, 'utf-8');
    const fm = extractFrontmatter(content);

    // Count tasks (## Task N patterns)
    const taskMatches = content.match(/##\s*Task\s*\d+/gi) || [];
    const taskCount = taskMatches.length;

    // Parse wave as integer
    const wave = parseInt(fm.wave, 10) || 1;

    // Parse autonomous (default true if not specified)
    let autonomous = true;
    if (fm.autonomous !== undefined) {
      autonomous = fm.autonomous === 'true' || fm.autonomous === true;
    }

    if (!autonomous) {
      hasCheckpoints = true;
    }

    // Parse files-modified
    let filesModified = [];
    if (fm['files-modified']) {
      filesModified = Array.isArray(fm['files-modified']) ? fm['files-modified'] : [fm['files-modified']];
    }

    const hasSummary = completedPlanIds.has(planId);
    if (!hasSummary) {
      incomplete.push(planId);
    }

    const plan = {
      id: planId,
      wave,
      autonomous,
      objective: fm.objective || null,
      files_modified: filesModified,
      task_count: taskCount,
      has_summary: hasSummary,
    };

    plans.push(plan);

    // Group by wave
    const waveKey = String(wave);
    if (!waves[waveKey]) {
      waves[waveKey] = [];
    }
    waves[waveKey].push(planId);
  }

  const result = {
    phase: normalized,
    plans,
    waves,
    incomplete,
    has_checkpoints: hasCheckpoints,
  };

  output(result, raw);
}

function cmdStateSnapshot(cwd, raw) {
  const statePath = path.join(cwd, '.planning', 'STATE.md');

  if (!fs.existsSync(statePath)) {
    output({ error: 'STATE.md not found' }, raw);
    return;
  }

  const content = fs.readFileSync(statePath, 'utf-8');

  // Helper to extract **Field:** value patterns
  const extractField = (fieldName) => {
    const pattern = new RegExp(`\\*\\*${fieldName}:\\*\\*\\s*(.+)`, 'i');
    const match = content.match(pattern);
    return match ? match[1].trim() : null;
  };

  // Extract basic fields
  const currentPhase = extractField('Current Phase');
  const currentPhaseName = extractField('Current Phase Name');
  const totalPhasesRaw = extractField('Total Phases');
  const currentPlan = extractField('Current Plan');
  const totalPlansRaw = extractField('Total Plans in Phase');
  const status = extractField('Status');
  const progressRaw = extractField('Progress');
  const lastActivity = extractField('Last Activity');
  const lastActivityDesc = extractField('Last Activity Description');
  const pausedAt = extractField('Paused At');

  // Parse numeric fields
  const totalPhases = totalPhasesRaw ? parseInt(totalPhasesRaw, 10) : null;
  const totalPlansInPhase = totalPlansRaw ? parseInt(totalPlansRaw, 10) : null;
  const progressPercent = progressRaw ? parseInt(progressRaw.replace('%', ''), 10) : null;

  // Extract decisions table
  const decisions = [];
  const decisionsMatch = content.match(/##\s*Decisions Made[\s\S]*?\n\|[^\n]+\n\|[-|\s]+\n([\s\S]*?)(?=\n##|\n$|$)/i);
  if (decisionsMatch) {
    const tableBody = decisionsMatch[1];
    const rows = tableBody.trim().split('\n').filter(r => r.includes('|'));
    for (const row of rows) {
      const cells = row.split('|').map(c => c.trim()).filter(Boolean);
      if (cells.length >= 3) {
        decisions.push({
          phase: cells[0],
          summary: cells[1],
          rationale: cells[2],
        });
      }
    }
  }

  // Extract blockers list
  const blockers = [];
  const blockersMatch = content.match(/##\s*Blockers\s*\n([\s\S]*?)(?=\n##|$)/i);
  if (blockersMatch) {
    const blockersSection = blockersMatch[1];
    const items = blockersSection.match(/^-\s+(.+)$/gm) || [];
    for (const item of items) {
      blockers.push(item.replace(/^-\s+/, '').trim());
    }
  }

  // Extract session info
  const session = {
    last_date: null,
    stopped_at: null,
    resume_file: null,
  };

  const sessionMatch = content.match(/##\s*Session\s*\n([\s\S]*?)(?=\n##|$)/i);
  if (sessionMatch) {
    const sessionSection = sessionMatch[1];
    const lastDateMatch = sessionSection.match(/\*\*Last Date:\*\*\s*(.+)/i);
    const stoppedAtMatch = sessionSection.match(/\*\*Stopped At:\*\*\s*(.+)/i);
    const resumeFileMatch = sessionSection.match(/\*\*Resume File:\*\*\s*(.+)/i);

    if (lastDateMatch) session.last_date = lastDateMatch[1].trim();
    if (stoppedAtMatch) session.stopped_at = stoppedAtMatch[1].trim();
    if (resumeFileMatch) session.resume_file = resumeFileMatch[1].trim();
  }

  const result = {
    current_phase: currentPhase,
    current_phase_name: currentPhaseName,
    total_phases: totalPhases,
    current_plan: currentPlan,
    total_plans_in_phase: totalPlansInPhase,
    status,
    progress_percent: progressPercent,
    last_activity: lastActivity,
    last_activity_desc: lastActivityDesc,
    decisions,
    blockers,
    paused_at: pausedAt,
    session,
  };

  output(result, raw);
}

function cmdSummaryExtract(cwd, summaryPath, fields, raw) {
  if (!summaryPath) {
    error('summary-path required for summary-extract');
  }

  const fullPath = path.join(cwd, summaryPath);

  if (!fs.existsSync(fullPath)) {
    output({ error: 'File not found', path: summaryPath }, raw);
    return;
  }

  const content = fs.readFileSync(fullPath, 'utf-8');
  const fm = extractFrontmatter(content);

  // Parse key-decisions into structured format
  const parseDecisions = (decisionsList) => {
    if (!decisionsList || !Array.isArray(decisionsList)) return [];
    return decisionsList.map(d => {
      const colonIdx = d.indexOf(':');
      if (colonIdx > 0) {
        return {
          summary: d.substring(0, colonIdx).trim(),
          rationale: d.substring(colonIdx + 1).trim(),
        };
      }
      return { summary: d, rationale: null };
    });
  };

  // Build full result
  const fullResult = {
    path: summaryPath,
    one_liner: fm['one-liner'] || null,
    key_files: fm['key-files'] || [],
    tech_added: (fm['tech-stack'] && fm['tech-stack'].added) || [],
    patterns: fm['patterns-established'] || [],
    decisions: parseDecisions(fm['key-decisions']),
  };

  // If fields specified, filter to only those fields
  if (fields && fields.length > 0) {
    const filtered = { path: summaryPath };
    for (const field of fields) {
      if (fullResult[field] !== undefined) {
        filtered[field] = fullResult[field];
      }
    }
    output(filtered, raw);
    return;
  }

  output(fullResult, raw);
}

// ─── Web Search (Brave API) ──────────────────────────────────────────────────

async function cmdWebsearch(query, options, raw) {
  const apiKey = process.env.BRAVE_API_KEY;

  if (!apiKey) {
    // No key = silent skip, agent falls back to built-in WebSearch
    output({ available: false, reason: 'BRAVE_API_KEY not set' }, raw, '');
    return;
  }

  if (!query) {
    output({ available: false, error: 'Query required' }, raw, '');
    return;
  }

  const params = new URLSearchParams({
    q: query,
    count: String(options.limit || 10),
    country: 'us',
    search_lang: 'en',
    text_decorations: 'false'
  });

  if (options.freshness) {
    params.set('freshness', options.freshness);
  }

  try {
    const response = await fetch(
      `https://api.search.brave.com/res/v1/web/search?${params}`,
      {
        headers: {
          'Accept': 'application/json',
          'X-Subscription-Token': apiKey
        }
      }
    );

    if (!response.ok) {
      output({ available: false, error: `API error: ${response.status}` }, raw, '');
      return;
    }

    const data = await response.json();

    const results = (data.web?.results || []).map(r => ({
      title: r.title,
      url: r.url,
      description: r.description,
      age: r.age || null
    }));

    output({
      available: true,
      query,
      count: results.length,
      results
    }, raw, results.map(r => `${r.title}\n${r.url}\n${r.description}`).join('\n\n'));
  } catch (err) {
    output({ available: false, error: err.message }, raw, '');
  }
}

// ─── Frontmatter CRUD ────────────────────────────────────────────────────────

function cmdFrontmatterGet(cwd, filePath, field, raw) {
  if (!filePath) { error('file path required'); }
  const fullPath = path.isAbsolute(filePath) ? filePath : path.join(cwd, filePath);
  const content = safeReadFile(fullPath);
  if (!content) { output({ error: 'File not found', path: filePath }, raw); return; }
  const fm = extractFrontmatter(content);
  if (field) {
    const value = fm[field];
    if (value === undefined) { output({ error: 'Field not found', field }, raw); return; }
    output({ [field]: value }, raw, JSON.stringify(value));
  } else {
    output(fm, raw);
  }
}

function cmdFrontmatterSet(cwd, filePath, field, value, raw) {
  if (!filePath || !field || value === undefined) { error('file, field, and value required'); }
  const fullPath = path.isAbsolute(filePath) ? filePath : path.join(cwd, filePath);
  if (!fs.existsSync(fullPath)) { output({ error: 'File not found', path: filePath }, raw); return; }
  const content = fs.readFileSync(fullPath, 'utf-8');
  const fm = extractFrontmatter(content);
  let parsedValue;
  try { parsedValue = JSON.parse(value); } catch { parsedValue = value; }
  fm[field] = parsedValue;
  const newContent = spliceFrontmatter(content, fm);
  fs.writeFileSync(fullPath, newContent, 'utf-8');
  output({ updated: true, field, value: parsedValue }, raw, 'true');
}

function cmdFrontmatterMerge(cwd, filePath, data, raw) {
  if (!filePath || !data) { error('file and data required'); }
  const fullPath = path.isAbsolute(filePath) ? filePath : path.join(cwd, filePath);
  if (!fs.existsSync(fullPath)) { output({ error: 'File not found', path: filePath }, raw); return; }
  const content = fs.readFileSync(fullPath, 'utf-8');
  const fm = extractFrontmatter(content);
  let mergeData;
  try { mergeData = JSON.parse(data); } catch { error('Invalid JSON for --data'); return; }
  Object.assign(fm, mergeData);
  const newContent = spliceFrontmatter(content, fm);
  fs.writeFileSync(fullPath, newContent, 'utf-8');
  output({ merged: true, fields: Object.keys(mergeData) }, raw, 'true');
}

const FRONTMATTER_SCHEMAS = {
  plan: { required: ['phase', 'plan', 'type', 'wave', 'depends_on', 'files_modified', 'autonomous', 'must_haves'] },
  summary: { required: ['phase', 'plan', 'subsystem', 'tags', 'duration', 'completed'] },
  verification: { required: ['phase', 'verified', 'status', 'score'] },
};

function cmdFrontmatterValidate(cwd, filePath, schemaName, raw) {
  if (!filePath || !schemaName) { error('file and schema required'); }
  const schema = FRONTMATTER_SCHEMAS[schemaName];
  if (!schema) { error(`Unknown schema: ${schemaName}. Available: ${Object.keys(FRONTMATTER_SCHEMAS).join(', ')}`); }
  const fullPath = path.isAbsolute(filePath) ? filePath : path.join(cwd, filePath);
  const content = safeReadFile(fullPath);
  if (!content) { output({ error: 'File not found', path: filePath }, raw); return; }
  const fm = extractFrontmatter(content);
  const missing = schema.required.filter(f => fm[f] === undefined);
  const present = schema.required.filter(f => fm[f] !== undefined);
  output({ valid: missing.length === 0, missing, present, schema: schemaName }, raw, missing.length === 0 ? 'valid' : 'invalid');
}

// ─── Verification Suite ──────────────────────────────────────────────────────

function cmdVerifyPlanStructure(cwd, filePath, raw) {
  if (!filePath) { error('file path required'); }
  const fullPath = path.isAbsolute(filePath) ? filePath : path.join(cwd, filePath);
  const content = safeReadFile(fullPath);
  if (!content) { output({ error: 'File not found', path: filePath }, raw); return; }

  const fm = extractFrontmatter(content);
  const errors = [];
  const warnings = [];

  // Check required frontmatter fields
  const required = ['phase', 'plan', 'type', 'wave', 'depends_on', 'files_modified', 'autonomous', 'must_haves'];
  for (const field of required) {
    if (fm[field] === undefined) errors.push(`Missing required frontmatter field: ${field}`);
  }

  // Parse and check task elements
  const taskPattern = /<task[^>]*>([\s\S]*?)<\/task>/g;
  const tasks = [];
  let taskMatch;
  while ((taskMatch = taskPattern.exec(content)) !== null) {
    const taskContent = taskMatch[1];
    const nameMatch = taskContent.match(/<name>([\s\S]*?)<\/name>/);
    const taskName = nameMatch ? nameMatch[1].trim() : 'unnamed';
    const hasFiles = /<files>/.test(taskContent);
    const hasAction = /<action>/.test(taskContent);
    const hasVerify = /<verify>/.test(taskContent);
    const hasDone = /<done>/.test(taskContent);

    if (!nameMatch) errors.push('Task missing <name> element');
    if (!hasAction) errors.push(`Task '${taskName}' missing <action>`);
    if (!hasVerify) warnings.push(`Task '${taskName}' missing <verify>`);
    if (!hasDone) warnings.push(`Task '${taskName}' missing <done>`);
    if (!hasFiles) warnings.push(`Task '${taskName}' missing <files>`);

    tasks.push({ name: taskName, hasFiles, hasAction, hasVerify, hasDone });
  }

  if (tasks.length === 0) warnings.push('No <task> elements found');

  // Wave/depends_on consistency
  if (fm.wave && parseInt(fm.wave) > 1 && (!fm.depends_on || (Array.isArray(fm.depends_on) && fm.depends_on.length === 0))) {
    warnings.push('Wave > 1 but depends_on is empty');
  }

  // Autonomous/checkpoint consistency
  const hasCheckpoints = /<task\s+type=["']?checkpoint/.test(content);
  if (hasCheckpoints && fm.autonomous !== 'false' && fm.autonomous !== false) {
    errors.push('Has checkpoint tasks but autonomous is not false');
  }

  output({
    valid: errors.length === 0,
    errors,
    warnings,
    task_count: tasks.length,
    tasks,
    frontmatter_fields: Object.keys(fm),
  }, raw, errors.length === 0 ? 'valid' : 'invalid');
}

function cmdVerifyPhaseCompleteness(cwd, phase, raw) {
  if (!phase) { error('phase required'); }
  const phaseInfo = findPhaseInternal(cwd, phase);
  if (!phaseInfo || !phaseInfo.found) {
    output({ error: 'Phase not found', phase }, raw);
    return;
  }

  const errors = [];
  const warnings = [];
  const phaseDir = path.join(cwd, phaseInfo.directory);

  // List plans and summaries
  let files;
  try { files = fs.readdirSync(phaseDir); } catch { output({ error: 'Cannot read phase directory' }, raw); return; }

  const plans = files.filter(f => f.match(/-PLAN\.md$/i));
  const summaries = files.filter(f => f.match(/-SUMMARY\.md$/i));

  // Extract plan IDs (everything before -PLAN.md)
  const planIds = new Set(plans.map(p => p.replace(/-PLAN\.md$/i, '')));
  const summaryIds = new Set(summaries.map(s => s.replace(/-SUMMARY\.md$/i, '')));

  // Plans without summaries
  const incompletePlans = [...planIds].filter(id => !summaryIds.has(id));
  if (incompletePlans.length > 0) {
    errors.push(`Plans without summaries: ${incompletePlans.join(', ')}`);
  }

  // Summaries without plans (orphans)
  const orphanSummaries = [...summaryIds].filter(id => !planIds.has(id));
  if (orphanSummaries.length > 0) {
    warnings.push(`Summaries without plans: ${orphanSummaries.join(', ')}`);
  }

  output({
    complete: errors.length === 0,
    phase: phaseInfo.phase_number,
    plan_count: plans.length,
    summary_count: summaries.length,
    incomplete_plans: incompletePlans,
    orphan_summaries: orphanSummaries,
    errors,
    warnings,
  }, raw, errors.length === 0 ? 'complete' : 'incomplete');
}

function cmdVerifyReferences(cwd, filePath, raw) {
  if (!filePath) { error('file path required'); }
  const fullPath = path.isAbsolute(filePath) ? filePath : path.join(cwd, filePath);
  const content = safeReadFile(fullPath);
  if (!content) { output({ error: 'File not found', path: filePath }, raw); return; }

  const found = [];
  const missing = [];

  // Find @-references: @path/to/file (must contain / to be a file path)
  const atRefs = content.match(/@([^\s\n,)]+\/[^\s\n,)]+)/g) || [];
  for (const ref of atRefs) {
    const cleanRef = ref.slice(1); // remove @
    const resolved = cleanRef.startsWith('~/')
      ? path.join(process.env.HOME || '', cleanRef.slice(2))
      : path.join(cwd, cleanRef);
    if (fs.existsSync(resolved)) {
      found.push(cleanRef);
    } else {
      missing.push(cleanRef);
    }
  }

  // Find backtick file paths that look like real paths (contain / and have extension)
  const backtickRefs = content.match(/`([^`]+\/[^`]+\.[a-zA-Z]{1,10})`/g) || [];
  for (const ref of backtickRefs) {
    const cleanRef = ref.slice(1, -1); // remove backticks
    if (cleanRef.startsWith('http') || cleanRef.includes('${') || cleanRef.includes('{{')) continue;
    if (found.includes(cleanRef) || missing.includes(cleanRef)) continue; // dedup
    const resolved = path.join(cwd, cleanRef);
    if (fs.existsSync(resolved)) {
      found.push(cleanRef);
    } else {
      missing.push(cleanRef);
    }
  }

  output({
    valid: missing.length === 0,
    found: found.length,
    missing,
    total: found.length + missing.length,
  }, raw, missing.length === 0 ? 'valid' : 'invalid');
}

function cmdVerifyCommits(cwd, hashes, raw) {
  if (!hashes || hashes.length === 0) { error('At least one commit hash required'); }

  const valid = [];
  const invalid = [];
  for (const hash of hashes) {
    const result = execGit(cwd, ['cat-file', '-t', hash]);
    if (result.exitCode === 0 && result.stdout.trim() === 'commit') {
      valid.push(hash);
    } else {
      invalid.push(hash);
    }
  }

  output({
    all_valid: invalid.length === 0,
    valid,
    invalid,
    total: hashes.length,
  }, raw, invalid.length === 0 ? 'valid' : 'invalid');
}

function cmdVerifyArtifacts(cwd, planFilePath, raw) {
  if (!planFilePath) { error('plan file path required'); }
  const fullPath = path.isAbsolute(planFilePath) ? planFilePath : path.join(cwd, planFilePath);
  const content = safeReadFile(fullPath);
  if (!content) { output({ error: 'File not found', path: planFilePath }, raw); return; }

  const artifacts = parseMustHavesBlock(content, 'artifacts');
  if (artifacts.length === 0) {
    output({ error: 'No must_haves.artifacts found in frontmatter', path: planFilePath }, raw);
    return;
  }

  const results = [];
  for (const artifact of artifacts) {
    if (typeof artifact === 'string') continue; // skip simple string items
    const artPath = artifact.path;
    if (!artPath) continue;

    const artFullPath = path.join(cwd, artPath);
    const exists = fs.existsSync(artFullPath);
    const check = { path: artPath, exists, issues: [], passed: false };

    if (exists) {
      const fileContent = safeReadFile(artFullPath) || '';
      const lineCount = fileContent.split('\n').length;

      if (artifact.min_lines && lineCount < artifact.min_lines) {
        check.issues.push(`Only ${lineCount} lines, need ${artifact.min_lines}`);
      }
      if (artifact.contains && !fileContent.includes(artifact.contains)) {
        check.issues.push(`Missing pattern: ${artifact.contains}`);
      }
      if (artifact.exports) {
        const exports = Array.isArray(artifact.exports) ? artifact.exports : [artifact.exports];
        for (const exp of exports) {
          if (!fileContent.includes(exp)) check.issues.push(`Missing export: ${exp}`);
        }
      }
      check.passed = check.issues.length === 0;
    } else {
      check.issues.push('File not found');
    }

    results.push(check);
  }

  const passed = results.filter(r => r.passed).length;
  output({
    all_passed: passed === results.length,
    passed,
    total: results.length,
    artifacts: results,
  }, raw, passed === results.length ? 'valid' : 'invalid');
}

function cmdVerifyKeyLinks(cwd, planFilePath, raw) {
  if (!planFilePath) { error('plan file path required'); }
  const fullPath = path.isAbsolute(planFilePath) ? planFilePath : path.join(cwd, planFilePath);
  const content = safeReadFile(fullPath);
  if (!content) { output({ error: 'File not found', path: planFilePath }, raw); return; }

  const keyLinks = parseMustHavesBlock(content, 'key_links');
  if (keyLinks.length === 0) {
    output({ error: 'No must_haves.key_links found in frontmatter', path: planFilePath }, raw);
    return;
  }

  const results = [];
  for (const link of keyLinks) {
    if (typeof link === 'string') continue;
    const check = { from: link.from, to: link.to, via: link.via || '', verified: false, detail: '' };

    const sourceContent = safeReadFile(path.join(cwd, link.from || ''));
    if (!sourceContent) {
      check.detail = 'Source file not found';
    } else if (link.pattern) {
      try {
        const regex = new RegExp(link.pattern);
        if (regex.test(sourceContent)) {
          check.verified = true;
          check.detail = 'Pattern found in source';
        } else {
          const targetContent = safeReadFile(path.join(cwd, link.to || ''));
          if (targetContent && regex.test(targetContent)) {
            check.verified = true;
            check.detail = 'Pattern found in target';
          } else {
            check.detail = `Pattern "${link.pattern}" not found in source or target`;
          }
        }
      } catch {
        check.detail = `Invalid regex pattern: ${link.pattern}`;
      }
    } else {
      // No pattern: just check source references target
      if (sourceContent.includes(link.to || '')) {
        check.verified = true;
        check.detail = 'Target referenced in source';
      } else {
        check.detail = 'Target not referenced in source';
      }
    }

    results.push(check);
  }

  const verified = results.filter(r => r.verified).length;
  output({
    all_verified: verified === results.length,
    verified,
    total: results.length,
    links: results,
  }, raw, verified === results.length ? 'valid' : 'invalid');
}

// ─── Roadmap Analysis ─────────────────────────────────────────────────────────

function cmdRoadmapAnalyze(cwd, raw) {
  const roadmapPath = path.join(cwd, '.planning', 'ROADMAP.md');

  if (!fs.existsSync(roadmapPath)) {
    output({ error: 'ROADMAP.md not found', milestones: [], phases: [], current_phase: null }, raw);
    return;
  }

  const content = fs.readFileSync(roadmapPath, 'utf-8');
  const phasesDir = path.join(cwd, '.planning', 'phases');

  // Extract all phase headings: ### Phase N: Name
  const phasePattern = /###\s*Phase\s+(\d+(?:\.\d+)?)\s*:\s*([^\n]+)/gi;
  const phases = [];
  let match;

  while ((match = phasePattern.exec(content)) !== null) {
    const phaseNum = match[1];
    const phaseName = match[2].replace(/\(INSERTED\)/i, '').trim();

    // Extract goal from the section
    const sectionStart = match.index;
    const restOfContent = content.slice(sectionStart);
    const nextHeader = restOfContent.match(/\n###\s+Phase\s+\d/i);
    const sectionEnd = nextHeader ? sectionStart + nextHeader.index : content.length;
    const section = content.slice(sectionStart, sectionEnd);

    const goalMatch = section.match(/\*\*Goal:\*\*\s*([^\n]+)/i);
    const goal = goalMatch ? goalMatch[1].trim() : null;

    const dependsMatch = section.match(/\*\*Depends on:\*\*\s*([^\n]+)/i);
    const depends_on = dependsMatch ? dependsMatch[1].trim() : null;

    // Check completion on disk
    const normalized = normalizePhaseName(phaseNum);
    let diskStatus = 'no_directory';
    let planCount = 0;
    let summaryCount = 0;
    let hasContext = false;
    let hasResearch = false;

    try {
      const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
      const dirs = entries.filter(e => e.isDirectory()).map(e => e.name);
      const dirMatch = dirs.find(d => d.startsWith(normalized + '-') || d === normalized);

      if (dirMatch) {
        const phaseFiles = fs.readdirSync(path.join(phasesDir, dirMatch));
        planCount = phaseFiles.filter(f => f.endsWith('-PLAN.md') || f === 'PLAN.md').length;
        summaryCount = phaseFiles.filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md').length;
        hasContext = phaseFiles.some(f => f.endsWith('-CONTEXT.md') || f === 'CONTEXT.md');
        hasResearch = phaseFiles.some(f => f.endsWith('-RESEARCH.md') || f === 'RESEARCH.md');

        if (summaryCount >= planCount && planCount > 0) diskStatus = 'complete';
        else if (summaryCount > 0) diskStatus = 'partial';
        else if (planCount > 0) diskStatus = 'planned';
        else if (hasResearch) diskStatus = 'researched';
        else if (hasContext) diskStatus = 'discussed';
        else diskStatus = 'empty';
      }
    } catch {}

    // Check ROADMAP checkbox status
    const checkboxPattern = new RegExp(`-\\s*\\[(x| )\\]\\s*.*Phase\\s+${phaseNum.replace('.', '\\.')}`, 'i');
    const checkboxMatch = content.match(checkboxPattern);
    const roadmapComplete = checkboxMatch ? checkboxMatch[1] === 'x' : false;

    phases.push({
      number: phaseNum,
      name: phaseName,
      goal,
      depends_on,
      plan_count: planCount,
      summary_count: summaryCount,
      has_context: hasContext,
      has_research: hasResearch,
      disk_status: diskStatus,
      roadmap_complete: roadmapComplete,
    });
  }

  // Extract milestone info
  const milestones = [];
  const milestonePattern = /##\s*(.*v(\d+\.\d+)[^(\n]*)/gi;
  let mMatch;
  while ((mMatch = milestonePattern.exec(content)) !== null) {
    milestones.push({
      heading: mMatch[1].trim(),
      version: 'v' + mMatch[2],
    });
  }

  // Find current and next phase
  const currentPhase = phases.find(p => p.disk_status === 'planned' || p.disk_status === 'partial') || null;
  const nextPhase = phases.find(p => p.disk_status === 'empty' || p.disk_status === 'no_directory' || p.disk_status === 'discussed' || p.disk_status === 'researched') || null;

  // Aggregated stats
  const totalPlans = phases.reduce((sum, p) => sum + p.plan_count, 0);
  const totalSummaries = phases.reduce((sum, p) => sum + p.summary_count, 0);
  const completedPhases = phases.filter(p => p.disk_status === 'complete').length;

  const result = {
    milestones,
    phases,
    phase_count: phases.length,
    completed_phases: completedPhases,
    total_plans: totalPlans,
    total_summaries: totalSummaries,
    progress_percent: totalPlans > 0 ? Math.round((totalSummaries / totalPlans) * 100) : 0,
    current_phase: currentPhase ? currentPhase.number : null,
    next_phase: nextPhase ? nextPhase.number : null,
  };

  output(result, raw);
}

// ─── Phase Add ────────────────────────────────────────────────────────────────

function cmdPhaseAdd(cwd, description, raw) {
  if (!description) {
    error('description required for phase add');
  }

  const roadmapPath = path.join(cwd, '.planning', 'ROADMAP.md');
  if (!fs.existsSync(roadmapPath)) {
    error('ROADMAP.md not found');
  }

  const content = fs.readFileSync(roadmapPath, 'utf-8');
  const slug = generateSlugInternal(description);

  // Find highest integer phase number
  const phasePattern = /###\s*Phase\s+(\d+)(?:\.\d+)?:/gi;
  let maxPhase = 0;
  let m;
  while ((m = phasePattern.exec(content)) !== null) {
    const num = parseInt(m[1], 10);
    if (num > maxPhase) maxPhase = num;
  }

  const newPhaseNum = maxPhase + 1;
  const paddedNum = String(newPhaseNum).padStart(2, '0');
  const dirName = `${paddedNum}-${slug}`;
  const dirPath = path.join(cwd, '.planning', 'phases', dirName);

  // Create directory
  fs.mkdirSync(dirPath, { recursive: true });

  // Build phase entry
  const phaseEntry = `\n### Phase ${newPhaseNum}: ${description}\n\n**Goal:** [To be planned]\n**Depends on:** Phase ${maxPhase}\n**Plans:** 0 plans\n\nPlans:\n- [ ] TBD (run /gsd:plan-phase ${newPhaseNum} to break down)\n`;

  // Find insertion point: before last "---" or at end
  let updatedContent;
  const lastSeparator = content.lastIndexOf('\n---');
  if (lastSeparator > 0) {
    updatedContent = content.slice(0, lastSeparator) + phaseEntry + content.slice(lastSeparator);
  } else {
    updatedContent = content + phaseEntry;
  }

  fs.writeFileSync(roadmapPath, updatedContent, 'utf-8');

  const result = {
    phase_number: newPhaseNum,
    padded: paddedNum,
    name: description,
    slug,
    directory: `.planning/phases/${dirName}`,
  };

  output(result, raw, paddedNum);
}

// ─── Phase Insert (Decimal) ──────────────────────────────────────────────────

function cmdPhaseInsert(cwd, afterPhase, description, raw) {
  if (!afterPhase || !description) {
    error('after-phase and description required for phase insert');
  }

  const roadmapPath = path.join(cwd, '.planning', 'ROADMAP.md');
  if (!fs.existsSync(roadmapPath)) {
    error('ROADMAP.md not found');
  }

  const content = fs.readFileSync(roadmapPath, 'utf-8');
  const slug = generateSlugInternal(description);

  // Verify target phase exists
  const afterPhaseEscaped = afterPhase.replace(/\./g, '\\.');
  const targetPattern = new RegExp(`###\\s*Phase\\s+${afterPhaseEscaped}:`, 'i');
  if (!targetPattern.test(content)) {
    error(`Phase ${afterPhase} not found in ROADMAP.md`);
  }

  // Calculate next decimal using existing logic
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const normalizedBase = normalizePhaseName(afterPhase);
  let existingDecimals = [];

  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name);
    const decimalPattern = new RegExp(`^${normalizedBase}\\.(\\d+)`);
    for (const dir of dirs) {
      const dm = dir.match(decimalPattern);
      if (dm) existingDecimals.push(parseInt(dm[1], 10));
    }
  } catch {}

  const nextDecimal = existingDecimals.length === 0 ? 1 : Math.max(...existingDecimals) + 1;
  const decimalPhase = `${normalizedBase}.${nextDecimal}`;
  const dirName = `${decimalPhase}-${slug}`;
  const dirPath = path.join(cwd, '.planning', 'phases', dirName);

  // Create directory
  fs.mkdirSync(dirPath, { recursive: true });

  // Build phase entry
  const phaseEntry = `\n### Phase ${decimalPhase}: ${description} (INSERTED)\n\n**Goal:** [Urgent work - to be planned]\n**Depends on:** Phase ${afterPhase}\n**Plans:** 0 plans\n\nPlans:\n- [ ] TBD (run /gsd:plan-phase ${decimalPhase} to break down)\n`;

  // Insert after the target phase section
  const headerPattern = new RegExp(`(###\\s*Phase\\s+${afterPhaseEscaped}:[^\\n]*\\n)`, 'i');
  const headerMatch = content.match(headerPattern);
  if (!headerMatch) {
    error(`Could not find Phase ${afterPhase} header`);
  }

  const headerIdx = content.indexOf(headerMatch[0]);
  const afterHeader = content.slice(headerIdx + headerMatch[0].length);
  const nextPhaseMatch = afterHeader.match(/\n###\s+Phase\s+\d/i);

  let insertIdx;
  if (nextPhaseMatch) {
    insertIdx = headerIdx + headerMatch[0].length + nextPhaseMatch.index;
  } else {
    insertIdx = content.length;
  }

  const updatedContent = content.slice(0, insertIdx) + phaseEntry + content.slice(insertIdx);
  fs.writeFileSync(roadmapPath, updatedContent, 'utf-8');

  const result = {
    phase_number: decimalPhase,
    after_phase: afterPhase,
    name: description,
    slug,
    directory: `.planning/phases/${dirName}`,
  };

  output(result, raw, decimalPhase);
}

// ─── Phase Remove ─────────────────────────────────────────────────────────────

function cmdPhaseRemove(cwd, targetPhase, options, raw) {
  if (!targetPhase) {
    error('phase number required for phase remove');
  }

  const roadmapPath = path.join(cwd, '.planning', 'ROADMAP.md');
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const force = options.force || false;

  if (!fs.existsSync(roadmapPath)) {
    error('ROADMAP.md not found');
  }

  // Normalize the target
  const normalized = normalizePhaseName(targetPhase);
  const isDecimal = targetPhase.includes('.');

  // Find and validate target directory
  let targetDir = null;
  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();
    targetDir = dirs.find(d => d.startsWith(normalized + '-') || d === normalized);
  } catch {}

  // Check for executed work (SUMMARY.md files)
  if (targetDir && !force) {
    const targetPath = path.join(phasesDir, targetDir);
    const files = fs.readdirSync(targetPath);
    const summaries = files.filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md');
    if (summaries.length > 0) {
      error(`Phase ${targetPhase} has ${summaries.length} executed plan(s). Use --force to remove anyway.`);
    }
  }

  // Delete target directory
  if (targetDir) {
    fs.rmSync(path.join(phasesDir, targetDir), { recursive: true, force: true });
  }

  // Renumber subsequent phases
  const renamedDirs = [];
  const renamedFiles = [];

  if (isDecimal) {
    // Decimal removal: renumber sibling decimals (e.g., removing 06.2 → 06.3 becomes 06.2)
    const baseParts = normalized.split('.');
    const baseInt = baseParts[0];
    const removedDecimal = parseInt(baseParts[1], 10);

    try {
      const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
      const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();

      // Find sibling decimals with higher numbers
      const decPattern = new RegExp(`^${baseInt}\\.(\\d+)-(.+)$`);
      const toRename = [];
      for (const dir of dirs) {
        const dm = dir.match(decPattern);
        if (dm && parseInt(dm[1], 10) > removedDecimal) {
          toRename.push({ dir, oldDecimal: parseInt(dm[1], 10), slug: dm[2] });
        }
      }

      // Sort descending to avoid conflicts
      toRename.sort((a, b) => b.oldDecimal - a.oldDecimal);

      for (const item of toRename) {
        const newDecimal = item.oldDecimal - 1;
        const oldPhaseId = `${baseInt}.${item.oldDecimal}`;
        const newPhaseId = `${baseInt}.${newDecimal}`;
        const newDirName = `${baseInt}.${newDecimal}-${item.slug}`;

        // Rename directory
        fs.renameSync(path.join(phasesDir, item.dir), path.join(phasesDir, newDirName));
        renamedDirs.push({ from: item.dir, to: newDirName });

        // Rename files inside
        const dirFiles = fs.readdirSync(path.join(phasesDir, newDirName));
        for (const f of dirFiles) {
          // Files may have phase prefix like "06.2-01-PLAN.md"
          if (f.includes(oldPhaseId)) {
            const newFileName = f.replace(oldPhaseId, newPhaseId);
            fs.renameSync(
              path.join(phasesDir, newDirName, f),
              path.join(phasesDir, newDirName, newFileName)
            );
            renamedFiles.push({ from: f, to: newFileName });
          }
        }
      }
    } catch {}

  } else {
    // Integer removal: renumber all subsequent integer phases
    const removedInt = parseInt(normalized, 10);

    try {
      const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
      const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();

      // Collect directories that need renumbering (integer phases > removed, and their decimals)
      const toRename = [];
      for (const dir of dirs) {
        const dm = dir.match(/^(\d+)(?:\.(\d+))?-(.+)$/);
        if (!dm) continue;
        const dirInt = parseInt(dm[1], 10);
        if (dirInt > removedInt) {
          toRename.push({
            dir,
            oldInt: dirInt,
            decimal: dm[2] ? parseInt(dm[2], 10) : null,
            slug: dm[3],
          });
        }
      }

      // Sort descending to avoid conflicts
      toRename.sort((a, b) => {
        if (a.oldInt !== b.oldInt) return b.oldInt - a.oldInt;
        return (b.decimal || 0) - (a.decimal || 0);
      });

      for (const item of toRename) {
        const newInt = item.oldInt - 1;
        const newPadded = String(newInt).padStart(2, '0');
        const oldPadded = String(item.oldInt).padStart(2, '0');
        const decimalSuffix = item.decimal !== null ? `.${item.decimal}` : '';
        const oldPrefix = `${oldPadded}${decimalSuffix}`;
        const newPrefix = `${newPadded}${decimalSuffix}`;
        const newDirName = `${newPrefix}-${item.slug}`;

        // Rename directory
        fs.renameSync(path.join(phasesDir, item.dir), path.join(phasesDir, newDirName));
        renamedDirs.push({ from: item.dir, to: newDirName });

        // Rename files inside
        const dirFiles = fs.readdirSync(path.join(phasesDir, newDirName));
        for (const f of dirFiles) {
          if (f.startsWith(oldPrefix)) {
            const newFileName = newPrefix + f.slice(oldPrefix.length);
            fs.renameSync(
              path.join(phasesDir, newDirName, f),
              path.join(phasesDir, newDirName, newFileName)
            );
            renamedFiles.push({ from: f, to: newFileName });
          }
        }
      }
    } catch {}
  }

  // Update ROADMAP.md
  let roadmapContent = fs.readFileSync(roadmapPath, 'utf-8');

  // Remove the target phase section
  const targetEscaped = targetPhase.replace(/\./g, '\\.');
  const sectionPattern = new RegExp(
    `\\n?###\\s*Phase\\s+${targetEscaped}\\s*:[\\s\\S]*?(?=\\n###\\s+Phase\\s+\\d|$)`,
    'i'
  );
  roadmapContent = roadmapContent.replace(sectionPattern, '');

  // Remove from phase list (checkbox)
  const checkboxPattern = new RegExp(`\\n?-\\s*\\[[ x]\\]\\s*.*Phase\\s+${targetEscaped}[:\\s][^\\n]*`, 'gi');
  roadmapContent = roadmapContent.replace(checkboxPattern, '');

  // Remove from progress table
  const tableRowPattern = new RegExp(`\\n?\\|\\s*${targetEscaped}\\.?\\s[^|]*\\|[^\\n]*`, 'gi');
  roadmapContent = roadmapContent.replace(tableRowPattern, '');

  // Renumber references in ROADMAP for subsequent phases
  if (!isDecimal) {
    const removedInt = parseInt(normalized, 10);

    // Collect all integer phases > removedInt
    const maxPhase = 99; // reasonable upper bound
    for (let oldNum = maxPhase; oldNum > removedInt; oldNum--) {
      const newNum = oldNum - 1;
      const oldStr = String(oldNum);
      const newStr = String(newNum);
      const oldPad = oldStr.padStart(2, '0');
      const newPad = newStr.padStart(2, '0');

      // Phase headings: ### Phase 18: → ### Phase 17:
      roadmapContent = roadmapContent.replace(
        new RegExp(`(###\\s*Phase\\s+)${oldStr}(\\s*:)`, 'gi'),
        `$1${newStr}$2`
      );

      // Checkbox items: - [ ] **Phase 18:** → - [ ] **Phase 17:**
      roadmapContent = roadmapContent.replace(
        new RegExp(`(Phase\\s+)${oldStr}([:\\s])`, 'g'),
        `$1${newStr}$2`
      );

      // Plan references: 18-01 → 17-01
      roadmapContent = roadmapContent.replace(
        new RegExp(`${oldPad}-(\\d{2})`, 'g'),
        `${newPad}-$1`
      );

      // Table rows: | 18. → | 17.
      roadmapContent = roadmapContent.replace(
        new RegExp(`(\\|\\s*)${oldStr}\\.\\s`, 'g'),
        `$1${newStr}. `
      );

      // Depends on references
      roadmapContent = roadmapContent.replace(
        new RegExp(`(Depends on:\\*\\*\\s*Phase\\s+)${oldStr}\\b`, 'gi'),
        `$1${newStr}`
      );
    }
  }

  fs.writeFileSync(roadmapPath, roadmapContent, 'utf-8');

  // Update STATE.md phase count
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  if (fs.existsSync(statePath)) {
    let stateContent = fs.readFileSync(statePath, 'utf-8');
    // Update "Total Phases" field
    const totalPattern = /(\*\*Total Phases:\*\*\s*)(\d+)/;
    const totalMatch = stateContent.match(totalPattern);
    if (totalMatch) {
      const oldTotal = parseInt(totalMatch[2], 10);
      stateContent = stateContent.replace(totalPattern, `$1${oldTotal - 1}`);
    }
    // Update "Phase: X of Y" pattern
    const ofPattern = /(\bof\s+)(\d+)(\s*(?:\(|phases?))/i;
    const ofMatch = stateContent.match(ofPattern);
    if (ofMatch) {
      const oldTotal = parseInt(ofMatch[2], 10);
      stateContent = stateContent.replace(ofPattern, `$1${oldTotal - 1}$3`);
    }
    fs.writeFileSync(statePath, stateContent, 'utf-8');
  }

  const result = {
    removed: targetPhase,
    directory_deleted: targetDir || null,
    renamed_directories: renamedDirs,
    renamed_files: renamedFiles,
    roadmap_updated: true,
    state_updated: fs.existsSync(statePath),
  };

  output(result, raw);
}

// ─── Phase Complete (Transition) ──────────────────────────────────────────────

function cmdPhaseComplete(cwd, phaseNum, raw) {
  if (!phaseNum) {
    error('phase number required for phase complete');
  }

  const roadmapPath = path.join(cwd, '.planning', 'ROADMAP.md');
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const normalized = normalizePhaseName(phaseNum);
  const today = new Date().toISOString().split('T')[0];

  // Verify phase info
  const phaseInfo = findPhaseInternal(cwd, phaseNum);
  if (!phaseInfo) {
    error(`Phase ${phaseNum} not found`);
  }

  const planCount = phaseInfo.plans.length;
  const summaryCount = phaseInfo.summaries.length;

  // Update ROADMAP.md: mark phase complete
  if (fs.existsSync(roadmapPath)) {
    let roadmapContent = fs.readFileSync(roadmapPath, 'utf-8');

    // Checkbox: - [ ] Phase N: → - [x] Phase N: (...completed DATE)
    const checkboxPattern = new RegExp(
      `(-\\s*\\[)[ ](\\]\\s*.*Phase\\s+${phaseNum.replace('.', '\\.')}[:\\s][^\\n]*)`,
      'i'
    );
    roadmapContent = roadmapContent.replace(checkboxPattern, `$1x$2 (completed ${today})`);

    // Progress table: update Status to Complete, add date
    const phaseEscaped = phaseNum.replace('.', '\\.');
    const tablePattern = new RegExp(
      `(\\|\\s*${phaseEscaped}\\.?\\s[^|]*\\|[^|]*\\|)\\s*[^|]*(\\|)\\s*[^|]*(\\|)`,
      'i'
    );
    roadmapContent = roadmapContent.replace(
      tablePattern,
      `$1 Complete    $2 ${today} $3`
    );

    // Update plan count in phase section
    const planCountPattern = new RegExp(
      `(###\\s*Phase\\s+${phaseEscaped}[\\s\\S]*?\\*\\*Plans:\\*\\*\\s*)[^\\n]+`,
      'i'
    );
    roadmapContent = roadmapContent.replace(
      planCountPattern,
      `$1${summaryCount}/${planCount} plans complete`
    );

    fs.writeFileSync(roadmapPath, roadmapContent, 'utf-8');
  }

  // Find next phase
  let nextPhaseNum = null;
  let nextPhaseName = null;
  let isLastPhase = true;

  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();
    const currentFloat = parseFloat(phaseNum);

    // Find the next phase directory after current
    for (const dir of dirs) {
      const dm = dir.match(/^(\d+(?:\.\d+)?)-?(.*)/);
      if (dm) {
        const dirFloat = parseFloat(dm[1]);
        if (dirFloat > currentFloat) {
          nextPhaseNum = dm[1];
          nextPhaseName = dm[2] || null;
          isLastPhase = false;
          break;
        }
      }
    }
  } catch {}

  // Update STATE.md
  if (fs.existsSync(statePath)) {
    let stateContent = fs.readFileSync(statePath, 'utf-8');

    // Update Current Phase
    stateContent = stateContent.replace(
      /(\*\*Current Phase:\*\*\s*).*/,
      `$1${nextPhaseNum || phaseNum}`
    );

    // Update Current Phase Name
    if (nextPhaseName) {
      stateContent = stateContent.replace(
        /(\*\*Current Phase Name:\*\*\s*).*/,
        `$1${nextPhaseName.replace(/-/g, ' ')}`
      );
    }

    // Update Status
    stateContent = stateContent.replace(
      /(\*\*Status:\*\*\s*).*/,
      `$1${isLastPhase ? 'Milestone complete' : 'Ready to plan'}`
    );

    // Update Current Plan
    stateContent = stateContent.replace(
      /(\*\*Current Plan:\*\*\s*).*/,
      `$1Not started`
    );

    // Update Last Activity
    stateContent = stateContent.replace(
      /(\*\*Last Activity:\*\*\s*).*/,
      `$1${today}`
    );

    // Update Last Activity Description
    stateContent = stateContent.replace(
      /(\*\*Last Activity Description:\*\*\s*).*/,
      `$1Phase ${phaseNum} complete${nextPhaseNum ? `, transitioned to Phase ${nextPhaseNum}` : ''}`
    );

    fs.writeFileSync(statePath, stateContent, 'utf-8');
  }

  const result = {
    completed_phase: phaseNum,
    phase_name: phaseInfo.phase_name,
    plans_executed: `${summaryCount}/${planCount}`,
    next_phase: nextPhaseNum,
    next_phase_name: nextPhaseName,
    is_last_phase: isLastPhase,
    date: today,
    roadmap_updated: fs.existsSync(roadmapPath),
    state_updated: fs.existsSync(statePath),
  };

  output(result, raw);
}

// ─── Milestone Complete ───────────────────────────────────────────────────────

function cmdMilestoneComplete(cwd, version, options, raw) {
  if (!version) {
    error('version required for milestone complete (e.g., v1.0)');
  }

  const roadmapPath = path.join(cwd, '.planning', 'ROADMAP.md');
  const reqPath = path.join(cwd, '.planning', 'REQUIREMENTS.md');
  const statePath = path.join(cwd, '.planning', 'STATE.md');
  const milestonesPath = path.join(cwd, '.planning', 'MILESTONES.md');
  const archiveDir = path.join(cwd, '.planning', 'milestones');
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const today = new Date().toISOString().split('T')[0];
  const milestoneName = options.name || version;

  // Ensure archive directory exists
  fs.mkdirSync(archiveDir, { recursive: true });

  // Gather stats from phases
  let phaseCount = 0;
  let totalPlans = 0;
  let totalTasks = 0;
  const accomplishments = [];

  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();

    for (const dir of dirs) {
      phaseCount++;
      const phaseFiles = fs.readdirSync(path.join(phasesDir, dir));
      const plans = phaseFiles.filter(f => f.endsWith('-PLAN.md') || f === 'PLAN.md');
      const summaries = phaseFiles.filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md');
      totalPlans += plans.length;

      // Extract one-liners from summaries
      for (const s of summaries) {
        try {
          const content = fs.readFileSync(path.join(phasesDir, dir, s), 'utf-8');
          const fm = extractFrontmatter(content);
          if (fm['one-liner']) {
            accomplishments.push(fm['one-liner']);
          }
          // Count tasks
          const taskMatches = content.match(/##\s*Task\s*\d+/gi) || [];
          totalTasks += taskMatches.length;
        } catch {}
      }
    }
  } catch {}

  // Archive ROADMAP.md
  if (fs.existsSync(roadmapPath)) {
    const roadmapContent = fs.readFileSync(roadmapPath, 'utf-8');
    fs.writeFileSync(path.join(archiveDir, `${version}-ROADMAP.md`), roadmapContent, 'utf-8');
  }

  // Archive REQUIREMENTS.md
  if (fs.existsSync(reqPath)) {
    const reqContent = fs.readFileSync(reqPath, 'utf-8');
    const archiveHeader = `# Requirements Archive: ${version} ${milestoneName}\n\n**Archived:** ${today}\n**Status:** SHIPPED\n\nFor current requirements, see \`.planning/REQUIREMENTS.md\`.\n\n---\n\n`;
    fs.writeFileSync(path.join(archiveDir, `${version}-REQUIREMENTS.md`), archiveHeader + reqContent, 'utf-8');
  }

  // Archive audit file if exists
  const auditFile = path.join(cwd, '.planning', `${version}-MILESTONE-AUDIT.md`);
  if (fs.existsSync(auditFile)) {
    fs.renameSync(auditFile, path.join(archiveDir, `${version}-MILESTONE-AUDIT.md`));
  }

  // Create/append MILESTONES.md entry
  const accomplishmentsList = accomplishments.map(a => `- ${a}`).join('\n');
  const milestoneEntry = `## ${version} ${milestoneName} (Shipped: ${today})\n\n**Phases completed:** ${phaseCount} phases, ${totalPlans} plans, ${totalTasks} tasks\n\n**Key accomplishments:**\n${accomplishmentsList || '- (none recorded)'}\n\n---\n\n`;

  if (fs.existsSync(milestonesPath)) {
    const existing = fs.readFileSync(milestonesPath, 'utf-8');
    fs.writeFileSync(milestonesPath, existing + '\n' + milestoneEntry, 'utf-8');
  } else {
    fs.writeFileSync(milestonesPath, `# Milestones\n\n${milestoneEntry}`, 'utf-8');
  }

  // Update STATE.md
  if (fs.existsSync(statePath)) {
    let stateContent = fs.readFileSync(statePath, 'utf-8');
    stateContent = stateContent.replace(
      /(\*\*Status:\*\*\s*).*/,
      `$1${version} milestone complete`
    );
    stateContent = stateContent.replace(
      /(\*\*Last Activity:\*\*\s*).*/,
      `$1${today}`
    );
    stateContent = stateContent.replace(
      /(\*\*Last Activity Description:\*\*\s*).*/,
      `$1${version} milestone completed and archived`
    );
    fs.writeFileSync(statePath, stateContent, 'utf-8');
  }

  const result = {
    version,
    name: milestoneName,
    date: today,
    phases: phaseCount,
    plans: totalPlans,
    tasks: totalTasks,
    accomplishments,
    archived: {
      roadmap: fs.existsSync(path.join(archiveDir, `${version}-ROADMAP.md`)),
      requirements: fs.existsSync(path.join(archiveDir, `${version}-REQUIREMENTS.md`)),
      audit: fs.existsSync(path.join(archiveDir, `${version}-MILESTONE-AUDIT.md`)),
    },
    milestones_updated: true,
    state_updated: fs.existsSync(statePath),
  };

  output(result, raw);
}

// ─── Validate Consistency ─────────────────────────────────────────────────────

function cmdValidateConsistency(cwd, raw) {
  const roadmapPath = path.join(cwd, '.planning', 'ROADMAP.md');
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const errors = [];
  const warnings = [];

  // Check for ROADMAP
  if (!fs.existsSync(roadmapPath)) {
    errors.push('ROADMAP.md not found');
    output({ passed: false, errors, warnings }, raw, 'failed');
    return;
  }

  const roadmapContent = fs.readFileSync(roadmapPath, 'utf-8');

  // Extract phases from ROADMAP
  const roadmapPhases = new Set();
  const phasePattern = /###\s*Phase\s+(\d+(?:\.\d+)?)\s*:/gi;
  let m;
  while ((m = phasePattern.exec(roadmapContent)) !== null) {
    roadmapPhases.add(m[1]);
  }

  // Get phases on disk
  const diskPhases = new Set();
  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name);
    for (const dir of dirs) {
      const dm = dir.match(/^(\d+(?:\.\d+)?)/);
      if (dm) diskPhases.add(dm[1]);
    }
  } catch {}

  // Check: phases in ROADMAP but not on disk
  for (const p of roadmapPhases) {
    if (!diskPhases.has(p) && !diskPhases.has(normalizePhaseName(p))) {
      warnings.push(`Phase ${p} in ROADMAP.md but no directory on disk`);
    }
  }

  // Check: phases on disk but not in ROADMAP
  for (const p of diskPhases) {
    const unpadded = String(parseInt(p, 10));
    if (!roadmapPhases.has(p) && !roadmapPhases.has(unpadded)) {
      warnings.push(`Phase ${p} exists on disk but not in ROADMAP.md`);
    }
  }

  // Check: sequential phase numbers (integers only)
  const integerPhases = [...diskPhases]
    .filter(p => !p.includes('.'))
    .map(p => parseInt(p, 10))
    .sort((a, b) => a - b);

  for (let i = 1; i < integerPhases.length; i++) {
    if (integerPhases[i] !== integerPhases[i - 1] + 1) {
      warnings.push(`Gap in phase numbering: ${integerPhases[i - 1]} → ${integerPhases[i]}`);
    }
  }

  // Check: plan numbering within phases
  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();

    for (const dir of dirs) {
      const phaseFiles = fs.readdirSync(path.join(phasesDir, dir));
      const plans = phaseFiles.filter(f => f.endsWith('-PLAN.md')).sort();

      // Extract plan numbers
      const planNums = plans.map(p => {
        const pm = p.match(/-(\d{2})-PLAN\.md$/);
        return pm ? parseInt(pm[1], 10) : null;
      }).filter(n => n !== null);

      for (let i = 1; i < planNums.length; i++) {
        if (planNums[i] !== planNums[i - 1] + 1) {
          warnings.push(`Gap in plan numbering in ${dir}: plan ${planNums[i - 1]} → ${planNums[i]}`);
        }
      }

      // Check: plans without summaries (completed plans)
      const summaries = phaseFiles.filter(f => f.endsWith('-SUMMARY.md'));
      const planIds = new Set(plans.map(p => p.replace('-PLAN.md', '')));
      const summaryIds = new Set(summaries.map(s => s.replace('-SUMMARY.md', '')));

      // Summary without matching plan is suspicious
      for (const sid of summaryIds) {
        if (!planIds.has(sid)) {
          warnings.push(`Summary ${sid}-SUMMARY.md in ${dir} has no matching PLAN.md`);
        }
      }
    }
  } catch {}

  // Check: frontmatter in plans has required fields
  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name);

    for (const dir of dirs) {
      const phaseFiles = fs.readdirSync(path.join(phasesDir, dir));
      const plans = phaseFiles.filter(f => f.endsWith('-PLAN.md'));

      for (const plan of plans) {
        const content = fs.readFileSync(path.join(phasesDir, dir, plan), 'utf-8');
        const fm = extractFrontmatter(content);

        if (!fm.wave) {
          warnings.push(`${dir}/${plan}: missing 'wave' in frontmatter`);
        }
      }
    }
  } catch {}

  const passed = errors.length === 0;
  output({ passed, errors, warnings, warning_count: warnings.length }, raw, passed ? 'passed' : 'failed');
}

// ─── Progress Render ──────────────────────────────────────────────────────────

function cmdProgressRender(cwd, format, raw) {
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const roadmapPath = path.join(cwd, '.planning', 'ROADMAP.md');
  const milestone = getMilestoneInfo(cwd);

  const phases = [];
  let totalPlans = 0;
  let totalSummaries = 0;

  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort((a, b) => {
      const aNum = parseFloat(a.match(/^(\d+(?:\.\d+)?)/)?.[1] || '0');
      const bNum = parseFloat(b.match(/^(\d+(?:\.\d+)?)/)?.[1] || '0');
      return aNum - bNum;
    });

    for (const dir of dirs) {
      const dm = dir.match(/^(\d+(?:\.\d+)?)-?(.*)/);
      const phaseNum = dm ? dm[1] : dir;
      const phaseName = dm && dm[2] ? dm[2].replace(/-/g, ' ') : '';
      const phaseFiles = fs.readdirSync(path.join(phasesDir, dir));
      const plans = phaseFiles.filter(f => f.endsWith('-PLAN.md') || f === 'PLAN.md').length;
      const summaries = phaseFiles.filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md').length;

      totalPlans += plans;
      totalSummaries += summaries;

      let status;
      if (plans === 0) status = 'Pending';
      else if (summaries >= plans) status = 'Complete';
      else if (summaries > 0) status = 'In Progress';
      else status = 'Planned';

      phases.push({ number: phaseNum, name: phaseName, plans, summaries, status });
    }
  } catch {}

  const percent = totalPlans > 0 ? Math.round((totalSummaries / totalPlans) * 100) : 0;

  if (format === 'table') {
    // Render markdown table
    const barWidth = 10;
    const filled = Math.round((percent / 100) * barWidth);
    const bar = '\u2588'.repeat(filled) + '\u2591'.repeat(barWidth - filled);
    let out = `# ${milestone.version} ${milestone.name}\n\n`;
    out += `**Progress:** [${bar}] ${totalSummaries}/${totalPlans} plans (${percent}%)\n\n`;
    out += `| Phase | Name | Plans | Status |\n`;
    out += `|-------|------|-------|--------|\n`;
    for (const p of phases) {
      out += `| ${p.number} | ${p.name} | ${p.summaries}/${p.plans} | ${p.status} |\n`;
    }
    output({ rendered: out }, raw, out);
  } else if (format === 'bar') {
    const barWidth = 20;
    const filled = Math.round((percent / 100) * barWidth);
    const bar = '\u2588'.repeat(filled) + '\u2591'.repeat(barWidth - filled);
    const text = `[${bar}] ${totalSummaries}/${totalPlans} plans (${percent}%)`;
    output({ bar: text, percent, completed: totalSummaries, total: totalPlans }, raw, text);
  } else {
    // JSON format
    output({
      milestone_version: milestone.version,
      milestone_name: milestone.name,
      phases,
      total_plans: totalPlans,
      total_summaries: totalSummaries,
      percent,
    }, raw);
  }
}

// ─── Progress Tracking Commands ────────────────────────────────────────────────

/**
 * Initialize progress database for a project
 */
function cmdProgressInit(cwd, raw) {
  const { initProgressDatabase } = require('../lib/progress/storage.js');
  const db = initProgressDatabase(cwd);
  const { getDatabasePath } = require('../lib/progress/storage.js');
  output({
    initialized: true,
    database: getDatabasePath()
  }, raw, 'Progress database initialized');
}

/**
 * Start tracking a task
 */
function cmdProgressStart(cwd, phase, plan, taskName, metadataStr, raw) {
  if (!phase || !plan || !taskName) {
    error('Usage: progress start <phase> <plan> <task_name> [--agent-id id] [--checkpoint-id id]');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');
  const { trackTaskStart } = require('../lib/progress/service.js');

  initProgressDatabase(cwd);

  // Parse metadata
  const metadata = {};
  if (metadataStr) {
    metadataStr.split(' ').forEach(pair => {
      const [key, value] = pair.split('=');
      if (key && value) {
        metadata[key.replace(/-/g, '_')] = value;
      }
    });
  }

  const task = trackTaskStart(phase, plan, taskName, metadata);
  closeProgressDatabase();

  output({
    started: true,
    task_id: task.id,
    phase,
    plan,
    task_name: taskName,
    status: task.status,
    started_at: task.started_at
  }, raw, `Task started: ${taskName}`);
}

/**
 * Mark a task as complete
 */
function cmdProgressComplete(cwd, phase, plan, taskName, tokensStr, raw) {
  if (!phase || !plan || !taskName) {
    error('Usage: progress complete <phase> <plan> <task_name> [--tokens N]');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');
  const { trackTaskComplete } = require('../lib/progress/service.js');

  initProgressDatabase(cwd);

  const metadata = {};
  if (tokensStr) {
    const match = tokensStr.match(/(\d+)/);
    if (match) {
      metadata.token_count = parseInt(match[1], 10);
    }
  }

  const task = trackTaskComplete(phase, plan, taskName, metadata);
  closeProgressDatabase();

  output({
    completed: true,
    task_id: task.id,
    phase,
    plan,
    task_name: taskName,
    status: task.status,
    completed_at: task.completed_at,
    token_count: task.token_count
  }, raw, `Task completed: ${taskName}`);
}

/**
 * Mark a task as failed
 */
function cmdProgressFail(cwd, phase, plan, taskName, errorMessage, raw) {
  if (!phase || !plan || !taskName) {
    error('Usage: progress fail <phase> <plan> <task_name> <error_message>');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');
  const { trackTaskFailure } = require('../lib/progress/service.js');

  initProgressDatabase(cwd);
  const task = trackTaskFailure(phase, plan, taskName, errorMessage || 'Unknown error');
  closeProgressDatabase();

  output({
    failed: true,
    task_id: task.id,
    phase,
    plan,
    task_name: taskName,
    status: task.status,
    error_message: task.error_message,
    retry_count: task.retry_count
  }, raw, `Task failed: ${taskName}`);
}

/**
 * Mark a task as blocked
 */
function cmdProgressBlock(cwd, phase, plan, taskName, reason, raw) {
  if (!phase || !plan || !taskName) {
    error('Usage: progress block <phase> <plan> <task_name> <reason>');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');
  const { trackTaskBlocked } = require('../lib/progress/service.js');

  initProgressDatabase(cwd);
  const task = trackTaskBlocked(phase, plan, taskName, reason || 'No reason provided');
  closeProgressDatabase();

  output({
    blocked: true,
    task_id: task.id,
    phase,
    plan,
    task_name: taskName,
    status: task.status,
    block_reason: task.metadata.block_reason
  }, raw, `Task blocked: ${taskName}`);
}

/**
 * Show phase status
 */
function cmdProgressStatus(cwd, phase, raw) {
  if (!phase) {
    error('Usage: progress status <phase>');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');
  const { calculateProgress, getBlockedTasks, getFailedTasks, getPhaseSummary } = require('../lib/progress/service.js');
  const { generateSummaryTable } = require('../lib/progress/reporter.js');

  initProgressDatabase(cwd);

  const summary = getPhaseSummary(phase);
  const progress = calculateProgress(phase);
  const blocked = getBlockedTasks(phase);
  const failed = getFailedTasks(phase);

  // Generate output before closing database
  let outputText = '';
  if (!raw) {
    outputText = generateSummaryTable(phase, summary);

    if (blocked.length > 0) {
      outputText += 'Blocked Tasks:\n';
      blocked.forEach(t => {
        outputText += `  - ${t.task_name} [${t.plan}]: ${t.reason}\n`;
      });
      outputText += '\n';
    }

    if (failed.length > 0) {
      outputText += 'Failed Tasks:\n';
      failed.forEach(t => {
        outputText += `  - ${t.task_name} [${t.plan}]: ${t.error_message}\n`;
      });
      outputText += '\n';
    }
  }

  closeProgressDatabase();

  const result = {
    phase,
    summary,
    blocked_tasks: blocked,
    failed_tasks: failed
  };

  if (raw) {
    output(result, true);
  } else {
    console.log(outputText);
  }
}

/**
 * Generate progress report for a phase
 */
function cmdProgressReport(cwd, phase, raw) {
  if (!phase) {
    error('Usage: progress report <phase>');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');
  const { getPhaseSummary } = require('../lib/progress/service.js');
  const { generateProgressReport } = require('../lib/progress/reporter.js');

  initProgressDatabase(cwd);

  if (raw) {
    const summary = getPhaseSummary(phase);
    output(summary, true);
  } else {
    console.log(generateProgressReport(phase));
  }

  closeProgressDatabase();
}

/**
 * Export progress data as CSV
 */
function cmdProgressCSV(cwd, phase, raw) {
  if (!phase) {
    error('Usage: progress csv <phase>');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');
  const { generateCSV } = require('../lib/progress/reporter.js');

  initProgressDatabase(cwd);
  const csv = generateCSV(phase);
  closeProgressDatabase();

  if (raw) {
    output({ csv, phase }, true);
  } else {
    console.log(csv);
  }
}

/**
 * Generate timeline visualization
 */
function cmdProgressTimeline(cwd, phase, raw) {
  if (!phase) {
    error('Usage: progress timeline <phase>');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');
  const { generateTimeline } = require('../lib/progress/reporter.js');

  initProgressDatabase(cwd);
  const timeline = generateTimeline(phase);
  closeProgressDatabase();

  if (raw) {
    output({ phase, timeline }, true);
  } else {
    console.log(timeline);
  }
}

/**
 * List all tasks for a phase
 */
function cmdProgressList(cwd, phase, statusFilter, raw) {
  if (!phase) {
    error('Usage: progress list <phase> [status]');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');

  initProgressDatabase(cwd);

  const options = { phase };
  if (statusFilter) {
    options.status = statusFilter;
  }

  const tasks = require('../lib/progress/storage.js').queryTaskProgress(options);
  closeProgressDatabase();

  if (raw) {
    output({ phase, tasks, count: tasks.length }, true);
  } else {
    console.log(`\nTasks for phase ${phase}${statusFilter ? ` (${statusFilter})` : ''}:`);
    console.log('='.repeat(60));
    if (tasks.length === 0) {
      console.log('No tasks found.');
    } else {
      tasks.forEach(task => {
        const duration = task.started_at && task.completed_at
          ? `${Math.round((new Date(task.completed_at) - new Date(task.started_at)) / 1000 / 60)}m`
          : '';
        console.log(`  ${task.task_name} [${task.plan}] - ${task.status}${duration ? ` (${duration})` : ''}`);
        if (task.token_count > 0) {
          console.log(`    Tokens: ${task.token_count.toLocaleString()}`);
        }
        if (task.error_message) {
          console.log(`    Error: ${task.error_message}`);
        }
      });
    }
    console.log('');
  }
}

/**
 * Show velocity metrics
 */
function cmdProgressVelocity(cwd, phase, raw) {
  if (!phase) {
    error('Usage: progress velocity <phase>');
  }

  const { initProgressDatabase, closeProgressDatabase } = require('../lib/progress/storage.js');
  const { getPhaseVelocity } = require('../lib/progress/service.js');

  initProgressDatabase(cwd);
  const velocity = getPhaseVelocity(phase);
  closeProgressDatabase();

  output(velocity, raw, `Velocity: ${velocity.tasks_per_minute} tasks/min`);
}

/**
 * Delete progress data for a phase
 */
function cmdProgressDelete(cwd, phase, force, raw) {
  if (!phase) {
    error('Usage: progress delete <phase> [--force]');
  }

  if (!force) {
    error('This will delete all progress data for phase. Use --force to confirm.');
  }

  const { initProgressDatabase, closeProgressDatabase, deleteTaskProgressByPhase } = require('../lib/progress/storage.js');

  initProgressDatabase(cwd);
  const deleted = deleteTaskProgressByPhase(phase);
  closeProgressDatabase();

  output({
    deleted: true,
    phase,
    count: deleted
  }, raw, `Deleted ${deleted} tasks from phase ${phase}`);
}

/**
 * Configure auto-tracking
 */
function cmdProgressAutoTrack(cwd, action, key, value, raw) {
  const autoTracker = require('../lib/progress/auto-tracker.js');

  if (action === 'enable') {
    autoTracker.configure({ enabled: true });
    output({ enabled: true }, raw, 'Auto-tracking enabled');
  } else if (action === 'disable') {
    autoTracker.configure({ enabled: false });
    output({ enabled: false }, raw, 'Auto-tracking disabled');
  } else if (action === 'config') {
    if (!key || !value) {
      error('Usage: progress auto-track config <key> <value>');
    }
    const config = {};
    // Parse value based on key
    if (key === 'stall_threshold_minutes' || key === 'progress_save_interval_minutes') {
      config[key] = parseInt(value, 10);
    } else if (key === 'auto_track_checkpoints') {
      config[key] = value === 'true' || value === '1';
    } else {
      config[key] = value;
    }
    autoTracker.configure(config);
    output({ configured: true, key, value: config[key] }, raw, `Set ${key} = ${config[key]}`);
  } else if (action === 'status') {
    const config = autoTracker.getConfig();
    const sessions = autoTracker.getActiveSessions();
    output({
      config,
      active_sessions: sessions.length,
      sessions
    }, raw, `Auto-tracking: ${config.enabled ? 'enabled' : 'disabled'} (${sessions.length} active)`);
  } else if (action === 'cleanup') {
    const cleaned = autoTracker.cleanupStaleSessions();
    output({ cleaned }, raw, `Cleaned up ${cleaned} stale session(s)`);
  } else if (action === 'shutdown') {
    const closed = autoTracker.shutdown();
    output({ closed }, raw, `Closed ${closed} tracking session(s)`);
  } else {
    error('Usage: progress auto-track <enable|disable|config|status|cleanup|shutdown> [key] [value]');
  }
}

/**
 * Start auto-tracked task
 */
function cmdProgressAutoStart(cwd, phase, plan, taskName, raw) {
  if (!phase || !plan || !taskName) {
    error('Usage: progress auto-start <phase> <plan> <task_name>');
  }

  const autoTracker = require('../lib/progress/auto-tracker.js');
  const sessionId = autoTracker.autoTrackTask(phase, plan, taskName);

  output({
    started: true,
    session_id: sessionId,
    phase,
    plan,
    task_name: taskName
  }, raw, `Auto-tracking started: ${taskName}`);
}

/**
 * Complete auto-tracked task
 */
function cmdProgressAutoComplete(cwd, sessionId, tokenStr, raw) {
  if (!sessionId) {
    error('Usage: progress auto-complete <session_id> [--tokens N]');
  }

  const autoTracker = require('../lib/progress/auto-tracker.js');

  const completion = {};
  if (tokenStr) {
    const match = tokenStr.match(/(\d+)/);
    if (match) {
      completion.token_count = parseInt(match[1], 10);
    }
  }

  const task = autoTracker.completeTask(sessionId, completion);

  if (!task) {
    error('Session not found or auto-tracking disabled');
  }

  output({
    completed: true,
    task_id: task.id,
    task_name: task.task_name,
    status: task.status
  }, raw, `Auto-tracking completed: ${task.task_name}`);
}

// ─── Todo Complete ────────────────────────────────────────────────────────────

function cmdTodoComplete(cwd, filename, raw) {
  if (!filename) {
    error('filename required for todo complete');
  }

  const pendingDir = path.join(cwd, '.planning', 'todos', 'pending');
  const completedDir = path.join(cwd, '.planning', 'todos', 'completed');
  const sourcePath = path.join(pendingDir, filename);

  if (!fs.existsSync(sourcePath)) {
    error(`Todo not found: ${filename}`);
  }

  // Ensure completed directory exists
  fs.mkdirSync(completedDir, { recursive: true });

  // Read, add completion timestamp, move
  let content = fs.readFileSync(sourcePath, 'utf-8');
  const today = new Date().toISOString().split('T')[0];
  content = `completed: ${today}\n` + content;

  fs.writeFileSync(path.join(completedDir, filename), content, 'utf-8');
  fs.unlinkSync(sourcePath);

  output({ completed: true, file: filename, date: today }, raw, 'completed');
}

// ─── Scaffold ─────────────────────────────────────────────────────────────────

function cmdScaffold(cwd, type, options, raw) {
  const { phase, name } = options;
  const padded = phase ? normalizePhaseName(phase) : '00';
  const today = new Date().toISOString().split('T')[0];

  // Find phase directory
  const phaseInfo = phase ? findPhaseInternal(cwd, phase) : null;
  const phaseDir = phaseInfo ? path.join(cwd, phaseInfo.directory) : null;

  if (phase && !phaseDir && type !== 'phase-dir') {
    error(`Phase ${phase} directory not found`);
  }

  let filePath, content;

  switch (type) {
    case 'context': {
      filePath = path.join(phaseDir, `${padded}-CONTEXT.md`);
      content = `---\nphase: "${padded}"\nname: "${name || phaseInfo?.phase_name || 'Unnamed'}"\ncreated: ${today}\n---\n\n# Phase ${phase}: ${name || phaseInfo?.phase_name || 'Unnamed'} — Context\n\n## Decisions\n\n_Decisions will be captured during /gsd:discuss-phase ${phase}_\n\n## Discretion Areas\n\n_Areas where the executor can use judgment_\n\n## Deferred Ideas\n\n_Ideas to consider later_\n`;
      break;
    }
    case 'uat': {
      filePath = path.join(phaseDir, `${padded}-UAT.md`);
      content = `---\nphase: "${padded}"\nname: "${name || phaseInfo?.phase_name || 'Unnamed'}"\ncreated: ${today}\nstatus: pending\n---\n\n# Phase ${phase}: ${name || phaseInfo?.phase_name || 'Unnamed'} — User Acceptance Testing\n\n## Test Results\n\n| # | Test | Status | Notes |\n|---|------|--------|-------|\n\n## Summary\n\n_Pending UAT_\n`;
      break;
    }
    case 'verification': {
      filePath = path.join(phaseDir, `${padded}-VERIFICATION.md`);
      content = `---\nphase: "${padded}"\nname: "${name || phaseInfo?.phase_name || 'Unnamed'}"\ncreated: ${today}\nstatus: pending\n---\n\n# Phase ${phase}: ${name || phaseInfo?.phase_name || 'Unnamed'} — Verification\n\n## Goal-Backward Verification\n\n**Phase Goal:** [From ROADMAP.md]\n\n## Checks\n\n| # | Requirement | Status | Evidence |\n|---|------------|--------|----------|\n\n## Result\n\n_Pending verification_\n`;
      break;
    }
    case 'phase-dir': {
      if (!phase || !name) {
        error('phase and name required for phase-dir scaffold');
      }
      const slug = generateSlugInternal(name);
      const dirName = `${padded}-${slug}`;
      const phasesParent = path.join(cwd, '.planning', 'phases');
      fs.mkdirSync(phasesParent, { recursive: true });
      const dirPath = path.join(phasesParent, dirName);
      fs.mkdirSync(dirPath, { recursive: true });
      output({ created: true, directory: `.planning/phases/${dirName}`, path: dirPath }, raw, dirPath);
      return;
    }
    default:
      error(`Unknown scaffold type: ${type}. Available: context, uat, verification, phase-dir`);
  }

  if (fs.existsSync(filePath)) {
    output({ created: false, reason: 'already_exists', path: filePath }, raw, 'exists');
    return;
  }

  fs.writeFileSync(filePath, content, 'utf-8');
  const relPath = path.relative(cwd, filePath);
  output({ created: true, path: relPath }, raw, relPath);
}

// ─── Compound Commands ────────────────────────────────────────────────────────

function resolveModelInternal(cwd, agentType) {
  const config = loadConfig(cwd);
  const profile = config.model_profile || 'balanced';
  const agentModels = MODEL_PROFILES[agentType];
  if (!agentModels) return 'sonnet';
  return agentModels[profile] || agentModels['balanced'] || 'sonnet';
}

function findPhaseInternal(cwd, phase) {
  if (!phase) return null;

  const phasesDir = path.join(cwd, '.planning', 'phases');
  const normalized = normalizePhaseName(phase);

  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();
    const match = dirs.find(d => d.startsWith(normalized));
    if (!match) return null;

    const dirMatch = match.match(/^(\d+(?:\.\d+)?)-?(.*)/);
    const phaseNumber = dirMatch ? dirMatch[1] : normalized;
    const phaseName = dirMatch && dirMatch[2] ? dirMatch[2] : null;
    const phaseDir = path.join(phasesDir, match);
    const phaseFiles = fs.readdirSync(phaseDir);

    const plans = phaseFiles.filter(f => f.endsWith('-PLAN.md') || f === 'PLAN.md').sort();
    const summaries = phaseFiles.filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md').sort();
    const hasResearch = phaseFiles.some(f => f.endsWith('-RESEARCH.md') || f === 'RESEARCH.md');
    const hasContext = phaseFiles.some(f => f.endsWith('-CONTEXT.md') || f === 'CONTEXT.md');
    const hasVerification = phaseFiles.some(f => f.endsWith('-VERIFICATION.md') || f === 'VERIFICATION.md');

    // Determine incomplete plans (plans without matching summaries)
    const completedPlanIds = new Set(
      summaries.map(s => s.replace('-SUMMARY.md', '').replace('SUMMARY.md', ''))
    );
    const incompletePlans = plans.filter(p => {
      const planId = p.replace('-PLAN.md', '').replace('PLAN.md', '');
      return !completedPlanIds.has(planId);
    });

    return {
      found: true,
      directory: path.join('.planning', 'phases', match),
      phase_number: phaseNumber,
      phase_name: phaseName,
      phase_slug: phaseName ? phaseName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') : null,
      plans,
      summaries,
      incomplete_plans: incompletePlans,
      has_research: hasResearch,
      has_context: hasContext,
      has_verification: hasVerification,
    };
  } catch {
    return null;
  }
}

function pathExistsInternal(cwd, targetPath) {
  const fullPath = path.isAbsolute(targetPath) ? targetPath : path.join(cwd, targetPath);
  try {
    fs.statSync(fullPath);
    return true;
  } catch {
    return false;
  }
}

function generateSlugInternal(text) {
  if (!text) return null;
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function getMilestoneInfo(cwd) {
  try {
    const roadmap = fs.readFileSync(path.join(cwd, '.planning', 'ROADMAP.md'), 'utf-8');
    const versionMatch = roadmap.match(/v(\d+\.\d+)/);
    const nameMatch = roadmap.match(/## .*v\d+\.\d+[:\s]+([^\n(]+)/);
    return {
      version: versionMatch ? versionMatch[0] : 'v1.0',
      name: nameMatch ? nameMatch[1].trim() : 'milestone',
    };
  } catch {
    return { version: 'v1.0', name: 'milestone' };
  }
}

function cmdInitExecutePhase(cwd, phase, includes, raw, resumeCheckpointId) {
  if (!phase) {
    error('phase required for init execute-phase');
  }

  const config = loadConfig(cwd);
  const phaseInfo = findPhaseInternal(cwd, phase);
  const milestone = getMilestoneInfo(cwd);

  const result = {
    // Models
    executor_model: resolveModelInternal(cwd, 'gsd-executor'),
    verifier_model: resolveModelInternal(cwd, 'gsd-verifier'),

    // Config flags
    commit_docs: config.commit_docs,
    parallelization: config.parallelization,
    branching_strategy: config.branching_strategy,
    phase_branch_template: config.phase_branch_template,
    milestone_branch_template: config.milestone_branch_template,
    verifier_enabled: config.verifier,

    // Phase info
    phase_found: !!phaseInfo,
    phase_dir: phaseInfo?.directory || null,
    phase_number: phaseInfo?.phase_number || null,
    phase_name: phaseInfo?.phase_name || null,
    phase_slug: phaseInfo?.phase_slug || null,

    // Plan inventory
    plans: phaseInfo?.plans || [],
    summaries: phaseInfo?.summaries || [],
    incomplete_plans: phaseInfo?.incomplete_plans || [],
    plan_count: phaseInfo?.plans?.length || 0,
    incomplete_count: phaseInfo?.incomplete_plans?.length || 0,

    // Branch name (pre-computed)
    branch_name: config.branching_strategy === 'phase' && phaseInfo
      ? config.phase_branch_template
          .replace('{phase}', phaseInfo.phase_number)
          .replace('{slug}', phaseInfo.phase_slug || 'phase')
      : config.branching_strategy === 'milestone'
        ? config.milestone_branch_template
            .replace('{milestone}', milestone.version)
            .replace('{slug}', generateSlugInternal(milestone.name) || 'milestone')
        : null,

    // Milestone info
    milestone_version: milestone.version,
    milestone_name: milestone.name,
    milestone_slug: generateSlugInternal(milestone.name),

    // File existence
    state_exists: pathExistsInternal(cwd, '.planning/STATE.md'),
    roadmap_exists: pathExistsInternal(cwd, '.planning/ROADMAP.md'),
    config_exists: pathExistsInternal(cwd, '.planning/config.json'),

    // Checkpoint resumption
    resume_checkpoint_id: resumeCheckpointId || null,
    checkpoint_data: null,
  };

  // Load checkpoint data if --resume-checkpoint provided
  if (resumeCheckpointId) {
    const db = initDatabase(cwd);
    const stmt = db.prepare(`
      SELECT * FROM agent_handoffs
      WHERE checkpoint_id = ?
    `);
    const row = stmt.get(resumeCheckpointId);
    db.close();

    if (row) {
      result.checkpoint_data = {
        checkpoint_id: row.checkpoint_id,
        agent_id: row.agent_id,
        agent_type: row.agent_type,
        phase: row.phase,
        plan: row.plan,
        checkpointed_at: row.checkpointed_at,
        work_summary: row.work_summary,
        pending_tasks: row.pending_tasks ? JSON.parse(row.pending_tasks) : [],
        context_for_resume: row.context_for_resume ? JSON.parse(row.context_for_resume) : {},
        decisions_made: row.decisions_made ? JSON.parse(row.decisions_made) : null,
        files_modified: row.files_modified ? JSON.parse(row.files_modified) : null,
        token_count: row.token_count,
        status: row.status,
        resumed_at: row.resumed_at,
        resumed_by_agent_id: row.resumed_by_agent_id,
        last_error: row.last_error,
        failed_step: row.failed_step,
        retry_count: row.retry_count
      };
    }
  }

  // Include file contents if requested via --include
  if (includes.has('state')) {
    result.state_content = safeReadFile(path.join(cwd, '.planning', 'STATE.md'));
  }
  if (includes.has('config')) {
    result.config_content = safeReadFile(path.join(cwd, '.planning', 'config.json'));
  }
  if (includes.has('roadmap')) {
    result.roadmap_content = safeReadFile(path.join(cwd, '.planning', 'ROADMAP.md'));
  }

  output(result, raw);
}

function cmdInitPlanPhase(cwd, phase, includes, raw, resumeCheckpointId) {
  if (!phase) {
    error('phase required for init plan-phase');
  }

  const config = loadConfig(cwd);
  const phaseInfo = findPhaseInternal(cwd, phase);

  const result = {
    // Models
    researcher_model: resolveModelInternal(cwd, 'gsd-phase-researcher'),
    planner_model: resolveModelInternal(cwd, 'gsd-planner'),
    checker_model: resolveModelInternal(cwd, 'gsd-plan-checker'),

    // Workflow flags
    research_enabled: config.research,
    plan_checker_enabled: config.plan_checker,
    commit_docs: config.commit_docs,

    // Phase info
    phase_found: !!phaseInfo,
    phase_dir: phaseInfo?.directory || null,
    phase_number: phaseInfo?.phase_number || null,
    phase_name: phaseInfo?.phase_name || null,
    phase_slug: phaseInfo?.phase_slug || null,
    padded_phase: phaseInfo?.phase_number?.padStart(2, '0') || null,

    // Existing artifacts
    has_research: phaseInfo?.has_research || false,
    has_context: phaseInfo?.has_context || false,
    has_plans: (phaseInfo?.plans?.length || 0) > 0,
    plan_count: phaseInfo?.plans?.length || 0,

    // Environment
    planning_exists: pathExistsInternal(cwd, '.planning'),
    roadmap_exists: pathExistsInternal(cwd, '.planning/ROADMAP.md'),

    // Checkpoint resumption
    resume_checkpoint_id: resumeCheckpointId || null,
    checkpoint_data: null,
  };

  // Load checkpoint data if --resume-checkpoint provided
  if (resumeCheckpointId) {
    const db = initDatabase(cwd);
    const stmt = db.prepare(`
      SELECT * FROM agent_handoffs
      WHERE checkpoint_id = ?
    `);
    const row = stmt.get(resumeCheckpointId);
    db.close();

    if (row) {
      result.checkpoint_data = {
        checkpoint_id: row.checkpoint_id,
        agent_id: row.agent_id,
        agent_type: row.agent_type,
        phase: row.phase,
        plan: row.plan,
        checkpointed_at: row.checkpointed_at,
        work_summary: row.work_summary,
        pending_tasks: row.pending_tasks ? JSON.parse(row.pending_tasks) : [],
        context_for_resume: row.context_for_resume ? JSON.parse(row.context_for_resume) : {},
        decisions_made: row.decisions_made ? JSON.parse(row.decisions_made) : null,
        files_modified: row.files_modified ? JSON.parse(row.files_modified) : null,
        token_count: row.token_count,
        status: row.status,
        resumed_at: row.resumed_at,
        resumed_by_agent_id: row.resumed_by_agent_id,
        last_error: row.last_error,
        failed_step: row.failed_step,
        retry_count: row.retry_count
      };
    }
  }

  // Include file contents if requested via --include
  if (includes.has('state')) {
    result.state_content = safeReadFile(path.join(cwd, '.planning', 'STATE.md'));
  }
  if (includes.has('roadmap')) {
    result.roadmap_content = safeReadFile(path.join(cwd, '.planning', 'ROADMAP.md'));
  }
  if (includes.has('requirements')) {
    result.requirements_content = safeReadFile(path.join(cwd, '.planning', 'REQUIREMENTS.md'));
  }
  if (includes.has('context') && phaseInfo?.directory) {
    // Find *-CONTEXT.md in phase directory
    const phaseDirFull = path.join(cwd, phaseInfo.directory);
    try {
      const files = fs.readdirSync(phaseDirFull);
      const contextFile = files.find(f => f.endsWith('-CONTEXT.md') || f === 'CONTEXT.md');
      if (contextFile) {
        result.context_content = safeReadFile(path.join(phaseDirFull, contextFile));
      }
    } catch {}
  }
  if (includes.has('research') && phaseInfo?.directory) {
    // Find *-RESEARCH.md in phase directory
    const phaseDirFull = path.join(cwd, phaseInfo.directory);
    try {
      const files = fs.readdirSync(phaseDirFull);
      const researchFile = files.find(f => f.endsWith('-RESEARCH.md') || f === 'RESEARCH.md');
      if (researchFile) {
        result.research_content = safeReadFile(path.join(phaseDirFull, researchFile));
      }
    } catch {}
  }
  if (includes.has('verification') && phaseInfo?.directory) {
    // Find *-VERIFICATION.md in phase directory
    const phaseDirFull = path.join(cwd, phaseInfo.directory);
    try {
      const files = fs.readdirSync(phaseDirFull);
      const verificationFile = files.find(f => f.endsWith('-VERIFICATION.md') || f === 'VERIFICATION.md');
      if (verificationFile) {
        result.verification_content = safeReadFile(path.join(phaseDirFull, verificationFile));
      }
    } catch {}
  }
  if (includes.has('uat') && phaseInfo?.directory) {
    // Find *-UAT.md in phase directory
    const phaseDirFull = path.join(cwd, phaseInfo.directory);
    try {
      const files = fs.readdirSync(phaseDirFull);
      const uatFile = files.find(f => f.endsWith('-UAT.md') || f === 'UAT.md');
      if (uatFile) {
        result.uat_content = safeReadFile(path.join(phaseDirFull, uatFile));
      }
    } catch {}
  }

  output(result, raw);
}

function cmdInitNewProject(cwd, raw) {
  const config = loadConfig(cwd);

  // Detect Brave Search API key availability
  const homedir = require('os').homedir();
  const braveKeyFile = path.join(homedir, '.gsd', 'brave_api_key');
  const hasBraveSearch = !!(process.env.BRAVE_API_KEY || fs.existsSync(braveKeyFile));

  // Detect existing code
  let hasCode = false;
  let hasPackageFile = false;
  try {
    const files = execSync('find . -maxdepth 3 \\( -name "*.ts" -o -name "*.js" -o -name "*.py" -o -name "*.go" -o -name "*.rs" -o -name "*.swift" -o -name "*.java" \\) 2>/dev/null | grep -v node_modules | grep -v .git | head -5', {
      cwd,
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    hasCode = files.trim().length > 0;
  } catch {}

  hasPackageFile = pathExistsInternal(cwd, 'package.json') ||
                   pathExistsInternal(cwd, 'requirements.txt') ||
                   pathExistsInternal(cwd, 'Cargo.toml') ||
                   pathExistsInternal(cwd, 'go.mod') ||
                   pathExistsInternal(cwd, 'Package.swift');

  const result = {
    // Models
    researcher_model: resolveModelInternal(cwd, 'gsd-project-researcher'),
    synthesizer_model: resolveModelInternal(cwd, 'gsd-research-synthesizer'),
    roadmapper_model: resolveModelInternal(cwd, 'gsd-roadmapper'),

    // Config
    commit_docs: config.commit_docs,

    // Existing state
    project_exists: pathExistsInternal(cwd, '.planning/PROJECT.md'),
    has_codebase_map: pathExistsInternal(cwd, '.planning/codebase'),
    planning_exists: pathExistsInternal(cwd, '.planning'),

    // Brownfield detection
    has_existing_code: hasCode,
    has_package_file: hasPackageFile,
    is_brownfield: hasCode || hasPackageFile,
    needs_codebase_map: (hasCode || hasPackageFile) && !pathExistsInternal(cwd, '.planning/codebase'),

    // Git state
    has_git: pathExistsInternal(cwd, '.git'),

    // Enhanced search
    brave_search_available: hasBraveSearch,
  };

  output(result, raw);
}

function cmdInitNewMilestone(cwd, raw) {
  const config = loadConfig(cwd);
  const milestone = getMilestoneInfo(cwd);

  const result = {
    // Models
    researcher_model: resolveModelInternal(cwd, 'gsd-project-researcher'),
    synthesizer_model: resolveModelInternal(cwd, 'gsd-research-synthesizer'),
    roadmapper_model: resolveModelInternal(cwd, 'gsd-roadmapper'),

    // Config
    commit_docs: config.commit_docs,
    research_enabled: config.research,

    // Current milestone
    current_milestone: milestone.version,
    current_milestone_name: milestone.name,

    // File existence
    project_exists: pathExistsInternal(cwd, '.planning/PROJECT.md'),
    roadmap_exists: pathExistsInternal(cwd, '.planning/ROADMAP.md'),
    state_exists: pathExistsInternal(cwd, '.planning/STATE.md'),
  };

  output(result, raw);
}

function cmdInitQuick(cwd, description, raw) {
  const config = loadConfig(cwd);
  const now = new Date();
  const slug = description ? generateSlugInternal(description)?.substring(0, 40) : null;

  // Find next quick task number
  const quickDir = path.join(cwd, '.planning', 'quick');
  let nextNum = 1;
  try {
    const existing = fs.readdirSync(quickDir)
      .filter(f => /^\d+-/.test(f))
      .map(f => parseInt(f.split('-')[0], 10))
      .filter(n => !isNaN(n));
    if (existing.length > 0) {
      nextNum = Math.max(...existing) + 1;
    }
  } catch {}

  const result = {
    // Models
    planner_model: resolveModelInternal(cwd, 'gsd-planner'),
    executor_model: resolveModelInternal(cwd, 'gsd-executor'),

    // Config
    commit_docs: config.commit_docs,

    // Quick task info
    next_num: nextNum,
    slug: slug,
    description: description || null,

    // Timestamps
    date: now.toISOString().split('T')[0],
    timestamp: now.toISOString(),

    // Paths
    quick_dir: '.planning/quick',
    task_dir: slug ? `.planning/quick/${nextNum}-${slug}` : null,

    // File existence
    roadmap_exists: pathExistsInternal(cwd, '.planning/ROADMAP.md'),
    planning_exists: pathExistsInternal(cwd, '.planning'),
  };

  output(result, raw);
}

function cmdInitResume(cwd, raw) {
  const config = loadConfig(cwd);

  // Check for interrupted agent
  let interruptedAgentId = null;
  try {
    interruptedAgentId = fs.readFileSync(path.join(cwd, '.planning', 'current-agent-id.txt'), 'utf-8').trim();
  } catch {}

  const result = {
    // File existence
    state_exists: pathExistsInternal(cwd, '.planning/STATE.md'),
    roadmap_exists: pathExistsInternal(cwd, '.planning/ROADMAP.md'),
    project_exists: pathExistsInternal(cwd, '.planning/PROJECT.md'),
    planning_exists: pathExistsInternal(cwd, '.planning'),

    // Agent state
    has_interrupted_agent: !!interruptedAgentId,
    interrupted_agent_id: interruptedAgentId,

    // Config
    commit_docs: config.commit_docs,
  };

  output(result, raw);
}

function cmdInitVerifyWork(cwd, phase, raw) {
  if (!phase) {
    error('phase required for init verify-work');
  }

  const config = loadConfig(cwd);
  const phaseInfo = findPhaseInternal(cwd, phase);

  const result = {
    // Models
    planner_model: resolveModelInternal(cwd, 'gsd-planner'),
    checker_model: resolveModelInternal(cwd, 'gsd-plan-checker'),

    // Config
    commit_docs: config.commit_docs,

    // Phase info
    phase_found: !!phaseInfo,
    phase_dir: phaseInfo?.directory || null,
    phase_number: phaseInfo?.phase_number || null,
    phase_name: phaseInfo?.phase_name || null,

    // Existing artifacts
    has_verification: phaseInfo?.has_verification || false,
  };

  output(result, raw);
}

function cmdInitPhaseOp(cwd, phase, raw) {
  const config = loadConfig(cwd);
  const phaseInfo = findPhaseInternal(cwd, phase);

  const result = {
    // Config
    commit_docs: config.commit_docs,
    brave_search: config.brave_search,

    // Phase info
    phase_found: !!phaseInfo,
    phase_dir: phaseInfo?.directory || null,
    phase_number: phaseInfo?.phase_number || null,
    phase_name: phaseInfo?.phase_name || null,
    phase_slug: phaseInfo?.phase_slug || null,
    padded_phase: phaseInfo?.phase_number?.padStart(2, '0') || null,

    // Existing artifacts
    has_research: phaseInfo?.has_research || false,
    has_context: phaseInfo?.has_context || false,
    has_plans: (phaseInfo?.plans?.length || 0) > 0,
    has_verification: phaseInfo?.has_verification || false,
    plan_count: phaseInfo?.plans?.length || 0,

    // File existence
    roadmap_exists: pathExistsInternal(cwd, '.planning/ROADMAP.md'),
    planning_exists: pathExistsInternal(cwd, '.planning'),
  };

  output(result, raw);
}

function cmdInitTodos(cwd, area, raw) {
  const config = loadConfig(cwd);
  const now = new Date();

  // List todos (reuse existing logic)
  const pendingDir = path.join(cwd, '.planning', 'todos', 'pending');
  let count = 0;
  const todos = [];

  try {
    const files = fs.readdirSync(pendingDir).filter(f => f.endsWith('.md'));
    for (const file of files) {
      try {
        const content = fs.readFileSync(path.join(pendingDir, file), 'utf-8');
        const createdMatch = content.match(/^created:\s*(.+)$/m);
        const titleMatch = content.match(/^title:\s*(.+)$/m);
        const areaMatch = content.match(/^area:\s*(.+)$/m);
        const todoArea = areaMatch ? areaMatch[1].trim() : 'general';

        if (area && todoArea !== area) continue;

        count++;
        todos.push({
          file,
          created: createdMatch ? createdMatch[1].trim() : 'unknown',
          title: titleMatch ? titleMatch[1].trim() : 'Untitled',
          area: todoArea,
          path: path.join('.planning', 'todos', 'pending', file),
        });
      } catch {}
    }
  } catch {}

  const result = {
    // Config
    commit_docs: config.commit_docs,

    // Timestamps
    date: now.toISOString().split('T')[0],
    timestamp: now.toISOString(),

    // Todo inventory
    todo_count: count,
    todos,
    area_filter: area || null,

    // Paths
    pending_dir: '.planning/todos/pending',
    completed_dir: '.planning/todos/completed',

    // File existence
    planning_exists: pathExistsInternal(cwd, '.planning'),
    todos_dir_exists: pathExistsInternal(cwd, '.planning/todos'),
    pending_dir_exists: pathExistsInternal(cwd, '.planning/todos/pending'),
  };

  output(result, raw);
}

function cmdInitMilestoneOp(cwd, raw) {
  const config = loadConfig(cwd);
  const milestone = getMilestoneInfo(cwd);

  // Count phases
  let phaseCount = 0;
  let completedPhases = 0;
  const phasesDir = path.join(cwd, '.planning', 'phases');
  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name);
    phaseCount = dirs.length;

    // Count phases with summaries (completed)
    for (const dir of dirs) {
      try {
        const phaseFiles = fs.readdirSync(path.join(phasesDir, dir));
        const hasSummary = phaseFiles.some(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md');
        if (hasSummary) completedPhases++;
      } catch {}
    }
  } catch {}

  // Check archive
  const archiveDir = path.join(cwd, '.planning', 'archive');
  let archivedMilestones = [];
  try {
    archivedMilestones = fs.readdirSync(archiveDir, { withFileTypes: true })
      .filter(e => e.isDirectory())
      .map(e => e.name);
  } catch {}

  const result = {
    // Config
    commit_docs: config.commit_docs,

    // Current milestone
    milestone_version: milestone.version,
    milestone_name: milestone.name,
    milestone_slug: generateSlugInternal(milestone.name),

    // Phase counts
    phase_count: phaseCount,
    completed_phases: completedPhases,
    all_phases_complete: phaseCount > 0 && phaseCount === completedPhases,

    // Archive
    archived_milestones: archivedMilestones,
    archive_count: archivedMilestones.length,

    // File existence
    project_exists: pathExistsInternal(cwd, '.planning/PROJECT.md'),
    roadmap_exists: pathExistsInternal(cwd, '.planning/ROADMAP.md'),
    state_exists: pathExistsInternal(cwd, '.planning/STATE.md'),
    archive_exists: pathExistsInternal(cwd, '.planning/archive'),
    phases_dir_exists: pathExistsInternal(cwd, '.planning/phases'),
  };

  output(result, raw);
}

function cmdInitMapCodebase(cwd, raw) {
  const config = loadConfig(cwd);

  // Check for existing codebase maps
  const codebaseDir = path.join(cwd, '.planning', 'codebase');
  let existingMaps = [];
  try {
    existingMaps = fs.readdirSync(codebaseDir).filter(f => f.endsWith('.md'));
  } catch {}

  const result = {
    // Models
    mapper_model: resolveModelInternal(cwd, 'gsd-codebase-mapper'),

    // Config
    commit_docs: config.commit_docs,
    search_gitignored: config.search_gitignored,
    parallelization: config.parallelization,

    // Paths
    codebase_dir: '.planning/codebase',

    // Existing maps
    existing_maps: existingMaps,
    has_maps: existingMaps.length > 0,

    // File existence
    planning_exists: pathExistsInternal(cwd, '.planning'),
    codebase_dir_exists: pathExistsInternal(cwd, '.planning/codebase'),
  };

  output(result, raw);
}

function cmdInitProgress(cwd, includes, raw) {
  const config = loadConfig(cwd);
  const milestone = getMilestoneInfo(cwd);

  // Analyze phases
  const phasesDir = path.join(cwd, '.planning', 'phases');
  const phases = [];
  let currentPhase = null;
  let nextPhase = null;

  try {
    const entries = fs.readdirSync(phasesDir, { withFileTypes: true });
    const dirs = entries.filter(e => e.isDirectory()).map(e => e.name).sort();

    for (const dir of dirs) {
      const match = dir.match(/^(\d+(?:\.\d+)?)-?(.*)/);
      const phaseNumber = match ? match[1] : dir;
      const phaseName = match && match[2] ? match[2] : null;

      const phasePath = path.join(phasesDir, dir);
      const phaseFiles = fs.readdirSync(phasePath);

      const plans = phaseFiles.filter(f => f.endsWith('-PLAN.md') || f === 'PLAN.md');
      const summaries = phaseFiles.filter(f => f.endsWith('-SUMMARY.md') || f === 'SUMMARY.md');
      const hasResearch = phaseFiles.some(f => f.endsWith('-RESEARCH.md') || f === 'RESEARCH.md');

      const status = summaries.length >= plans.length && plans.length > 0 ? 'complete' :
                     plans.length > 0 ? 'in_progress' :
                     hasResearch ? 'researched' : 'pending';

      const phaseInfo = {
        number: phaseNumber,
        name: phaseName,
        directory: path.join('.planning', 'phases', dir),
        status,
        plan_count: plans.length,
        summary_count: summaries.length,
        has_research: hasResearch,
      };

      phases.push(phaseInfo);

      // Find current (first incomplete with plans) and next (first pending)
      if (!currentPhase && (status === 'in_progress' || status === 'researched')) {
        currentPhase = phaseInfo;
      }
      if (!nextPhase && status === 'pending') {
        nextPhase = phaseInfo;
      }
    }
  } catch {}

  // Check for paused work
  let pausedAt = null;
  try {
    const state = fs.readFileSync(path.join(cwd, '.planning', 'STATE.md'), 'utf-8');
    const pauseMatch = state.match(/\*\*Paused At:\*\*\s*(.+)/);
    if (pauseMatch) pausedAt = pauseMatch[1].trim();
  } catch {}

  const result = {
    // Models
    executor_model: resolveModelInternal(cwd, 'gsd-executor'),
    planner_model: resolveModelInternal(cwd, 'gsd-planner'),

    // Config
    commit_docs: config.commit_docs,

    // Milestone
    milestone_version: milestone.version,
    milestone_name: milestone.name,

    // Phase overview
    phases,
    phase_count: phases.length,
    completed_count: phases.filter(p => p.status === 'complete').length,
    in_progress_count: phases.filter(p => p.status === 'in_progress').length,

    // Current state
    current_phase: currentPhase,
    next_phase: nextPhase,
    paused_at: pausedAt,
    has_work_in_progress: !!currentPhase,

    // File existence
    project_exists: pathExistsInternal(cwd, '.planning/PROJECT.md'),
    roadmap_exists: pathExistsInternal(cwd, '.planning/ROADMAP.md'),
    state_exists: pathExistsInternal(cwd, '.planning/STATE.md'),
  };

  // Include file contents if requested via --include
  if (includes.has('state')) {
    result.state_content = safeReadFile(path.join(cwd, '.planning', 'STATE.md'));
  }
  if (includes.has('roadmap')) {
    result.roadmap_content = safeReadFile(path.join(cwd, '.planning', 'ROADMAP.md'));
  }
  if (includes.has('project')) {
    result.project_content = safeReadFile(path.join(cwd, '.planning', 'PROJECT.md'));
  }
  if (includes.has('config')) {
    result.config_content = safeReadFile(path.join(cwd, '.planning', 'config.json'));
  }

  output(result, raw);
}

// ─── Checkpoint Commands ────────────────────────────────────────────────────────

function cmdCheckpointInit(cwd, raw) {
  const db = initDatabase(cwd);
  const dbPath = path.join(cwd, '.planning', 'agents.db');

  const result = {
    database: dbPath,
    schema_version: SCHEMA_VERSION,
    created: true
  };

  db.close();
  output(result, raw);
}

async function cmdCheckpointSave(cwd, checkpointData, raw) {
  // Parse checkpointData as JSON if it's a string
  const data = typeof checkpointData === 'string'
    ? JSON.parse(checkpointData)
    : checkpointData;

  // Validate checkpoint data
  validateCheckpoint(data);

  // Count tokens in checkpoint data before saving
  // Calculate checkpoint size by stringify-ing work_summary + pending_tasks + context_for_resume
  const checkpointContent = JSON.stringify({
    work_summary: data.work_summary || '',
    pending_tasks: data.pending_tasks || [],
    context_for_resume: data.context_for_resume || {}
  });

  let tokenCount = data.token_count || null;
  let tokenSource = 'provided';

  if (!tokenCount) {
    // Try SDK-based counting first
    try {
      const countResult = await tokenCounter.countTokens(checkpointContent);
      tokenCount = countResult.input_tokens;
      tokenSource = 'sdk';
    } catch (sdkError) {
      // Fall back to estimation if SDK unavailable
      try {
        tokenCount = tokenCounter.estimateTokens(checkpointContent);
        tokenSource = 'estimated';
      } catch (estError) {
        // If both fail, leave as null
        tokenCount = null;
        tokenSource = 'unknown';
      }
    }
  }

  // Include calculated token_count in the checkpoint object
  if (tokenCount !== null) {
    data.token_count = tokenCount;
  }

  // Log token count information
  const { MAX_CONTEXT_TOKENS, CHECKPOINT_THRESHOLD } = tokenCounter;
  const percent = tokenCount !== null ? ((tokenCount / MAX_CONTEXT_TOKENS) * 100).toFixed(1) : 'N/A';
  console.error(`Checkpoint token count: ${tokenCount || 'N/A'} / ${MAX_CONTEXT_TOKENS} (${percent}%) [source: ${tokenSource}]`);

  // Display warning if approaching threshold
  if (tokenCount !== null && tokenCount > CHECKPOINT_THRESHOLD) {
    console.error(`WARNING: Approaching token limit (${tokenCount} > ${CHECKPOINT_THRESHOLD}) - recommend checkpoint soon`);
  }

  // Generate checkpoint_id if not provided
  const checkpointId = data.checkpoint_id || randomUUID();
  const checkpointedAt = data.checkpointed_at || new Date().toISOString();

  const db = initDatabase(cwd);

  // Transactional insert for checkpoint and session update
  const saveCheckpoint = db.transaction((checkpoint) => {
    // Insert into agent_handoffs
    const insertHandoff = db.prepare(`
      INSERT INTO agent_handoffs (
        checkpoint_id, agent_id, agent_type, phase, plan,
        checkpointed_at, work_summary, pending_tasks, context_for_resume,
        decisions_made, files_modified, token_count, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertHandoff.run(
      checkpointId,
      checkpoint.agent_id,
      checkpoint.agent_type,
      checkpoint.phase || null,
      checkpoint.plan || null,
      checkpointedAt,
      checkpoint.work_summary,
      JSON.stringify(checkpoint.pending_tasks),
      JSON.stringify(checkpoint.context_for_resume),
      checkpoint.decisions_made ? JSON.stringify(checkpoint.decisions_made) : null,
      checkpoint.files_modified ? JSON.stringify(checkpoint.files_modified) : null,
      checkpoint.token_count || null,
      'active'
    );

    // Upsert into agent_sessions
    const upsertSession = db.prepare(`
      INSERT INTO agent_sessions (
        agent_id, agent_type, parent_agent_id, phase, plan, status,
        created_at, updated_at, first_checkpoint_id, last_checkpoint_id,
        checkpoint_count, total_tokens_used
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(agent_id) DO UPDATE SET
        updated_at = excluded.updated_at,
        last_checkpoint_id = excluded.last_checkpoint_id,
        checkpoint_count = agent_sessions.checkpoint_count + 1,
        total_tokens_used = agent_sessions.total_tokens_used + COALESCE(excluded.total_tokens_used, 0)
    `);

    const now = new Date().toISOString();

    upsertSession.run(
      checkpoint.agent_id,
      checkpoint.agent_type,
      null, // parent_agent_id
      checkpoint.phase || null,
      checkpoint.plan || null,
      'active',
      now, // created_at
      now, // updated_at
      checkpointId, // first_checkpoint_id
      checkpointId, // last_checkpoint_id
      1, // checkpoint_count (will be incremented on conflict)
      checkpoint.token_count || 0
    );

    return checkpointId;
  });

  const savedId = saveCheckpoint(data);
  db.close();

  const result = {
    checkpoint_id: savedId,
    saved: true,
    token_count: tokenCount,
    token_source: tokenSource
  };

  output(result, raw);
}

/**
 * Checkpoint write-for-agent command.
 *
 * Agent-friendly checkpoint write command that generates agent_id
 * automatically and calls checkpointWriter.writeCheckpoint() with
 * v2 schema validation and token counting.
 *
 * Usage: node pathfinder-tools.js checkpoint write-for-agent <agent-type> <data-json>
 *
 * Required fields in data-json:
 *   - work_summary: string
 *   - pending_tasks: array of strings
 *   - context_for_resume: object
 *
 * Optional fields:
 *   - decisions_made: array of strings
 *   - files_modified: array of strings
 *   - phase: string
 *   - plan: string
 *   - checkpoint_id: string (auto-generated if omitted)
 *   - token_count: number (calculated if omitted)
 *   - last_error: string (for error checkpoints)
 *   - failed_step: string (for error checkpoints)
 *   - retry_count: number (for error checkpoints)
 *
 * @param {string} cwd - Current working directory
 * @param {string} agentType - Agent type (e.g., "gsd-executor")
 * @param {Object} data - Checkpoint data object
 * @param {boolean} raw - Output raw JSON
 * @returns {{checkpoint_id: string, agent_id: string, token_count: number|null, should_handoff: boolean}}
 */
async function cmdCheckpointWriteForAgent(cwd, agentType, data, raw) {
  if (!agentType) {
    error('agent-type required');
  }

  if (!data) {
    error('checkpoint data required as JSON string');
  }

  // Generate agent_id automatically
  const agentId = randomUUID();

  // Build checkpoint data with agent_type and agent_id
  const checkpointData = {
    ...data,
    agent_id: data.agent_id || agentId,
    agent_type: agentType
  };

  // Write checkpoint using checkpoint-writer module
  const result = await checkpointWriter.writeCheckpoint(cwd, checkpointData);

  // Return structured result with agent_id
  const outputData = {
    checkpoint_id: result.checkpoint_id,
    agent_id: agentId,
    token_count: result.token_count,
    should_handoff: result.should_handoff
  };

  output(outputData, raw);
}

function cmdCheckpointLoad(cwd, agentId, raw) {
  if (!agentId) {
    error('--agent <id> required');
  }

  const db = initDatabase(cwd);

  const stmt = db.prepare(`
    SELECT * FROM agent_handoffs
    WHERE agent_id = ?
    ORDER BY checkpointed_at DESC
    LIMIT 1
  `);

  const row = stmt.get(agentId);
  db.close();

  if (!row) {
    output(null, raw, '');
    return;
  }

  // Parse JSON fields
  const result = {
    checkpoint_id: row.checkpoint_id,
    agent_id: row.agent_id,
    agent_type: row.agent_type,
    phase: row.phase,
    plan: row.plan,
    checkpointed_at: row.checkpointed_at,
    work_summary: row.work_summary,
    pending_tasks: JSON.parse(row.pending_tasks),
    context_for_resume: JSON.parse(row.context_for_resume),
    decisions_made: row.decisions_made ? JSON.parse(row.decisions_made) : null,
    files_modified: row.files_modified ? JSON.parse(row.files_modified) : null,
    token_count: row.token_count,
    status: row.status,
    resumed_at: row.resumed_at,
    resumed_by_agent_id: row.resumed_by_agent_id,
    // Error context fields (v2 schema)
    last_error: row.last_error,
    failed_step: row.failed_step,
    retry_count: row.retry_count
  };

  output(result, raw);
}

function cmdCheckpointList(cwd, filters, raw) {
  const db = initDatabase(cwd);

  let sql = 'SELECT checkpoint_id, agent_id, agent_type, phase, plan, checkpointed_at, work_summary, status, token_count FROM agent_handoffs WHERE 1=1';
  const params = [];

  if (filters.agent_id) {
    sql += ' AND agent_id = ?';
    params.push(filters.agent_id);
  }

  if (filters.status) {
    sql += ' AND status = ?';
    params.push(filters.status);
  }

  // Handle sorting
  if (filters.sort === 'tokens') {
    sql += ' ORDER BY token_count DESC';
  } else {
    sql += ' ORDER BY checkpointed_at DESC';
  }

  if (filters.limit) {
    sql += ' LIMIT ?';
    params.push(filters.limit);
  }

  const stmt = db.prepare(sql);
  const rows = stmt.all(...params);
  db.close();

  // Format token_count for display (show "N/A" for null)
  const formattedRows = rows.map(row => ({
    ...row,
    token_count: row.token_count !== null ? row.token_count : 'N/A'
  }));

  output(formattedRows, raw);
}

async function cmdCheckpointCount(cwd, content, options, raw) {
  const { file } = options;

  let inputContent = content;

  // Read from file if --file flag provided
  if (file) {
    const filePath = path.resolve(cwd, file);
    try {
      inputContent = fs.readFileSync(filePath, 'utf-8');
    } catch (err) {
      error(`Failed to read file: ${err.message}`);
    }
  }

  if (!inputContent) {
    error('Content or --file path required');
  }

  let tokenCount;
  let source;

  // Try SDK-based counting first
  try {
    const countResult = await tokenCounter.countTokens(inputContent);
    tokenCount = countResult.input_tokens;
    source = 'sdk';
  } catch (sdkError) {
    // Fall back to estimation
    try {
      tokenCount = tokenCounter.estimateTokens(inputContent);
      source = 'estimated';
    } catch (estError) {
      error(`Token counting failed: ${estError.message}`);
    }
  }

  const { MAX_CONTEXT_TOKENS, CHECKPOINT_THRESHOLD } = tokenCounter;
  const percent = ((tokenCount / MAX_CONTEXT_TOKENS) * 100).toFixed(1);
  const remaining = MAX_CONTEXT_TOKENS - tokenCount;

  const result = {
    input_tokens: tokenCount,
    percent_used: `${percent}%`,
    remaining_tokens: remaining,
    max_tokens: MAX_CONTEXT_TOKENS,
    source
  };

  // Add warning if approaching threshold
  if (tokenCount > CHECKPOINT_THRESHOLD) {
    result.warning = 'Approaching token limit - recommend checkpoint soon';
  }

  // For non-raw output, format nicely
  if (!raw) {
    console.error(`${tokenCount} tokens (~${percent}% of ${MAX_CONTEXT_TOKENS})`);
    if (tokenCount > CHECKPOINT_THRESHOLD) {
      console.error(`WARNING: Approaching token limit`);
    }
  }

  output(result, raw);
}

async function cmdCheckpointStatus(cwd, raw) {
  // Query most recent checkpoint from database
  const db = initDatabase(cwd);

  const stmt = db.prepare(`
    SELECT checkpoint_id, agent_id, token_count, checkpointed_at
    FROM agent_handoffs
    ORDER BY checkpointed_at DESC
    LIMIT 1
  `);

  const row = stmt.get();
  db.close();

  if (!row) {
    const result = {
      status: 'no_checkpoints',
      message: 'No checkpoints found'
    };

    if (!raw) {
      console.error('No checkpoints found. Save a checkpoint first.');
    }

    output(result, raw);
    return;
  }

  const { MAX_CONTEXT_TOKENS, CHECKPOINT_THRESHOLD } = tokenCounter;
  const tokenCount = row.token_count || 0;
  const percent = tokenCount > 0 ? ((tokenCount / MAX_CONTEXT_TOKENS) * 100).toFixed(1) : '0.0';
  const remaining = MAX_CONTEXT_TOKENS - tokenCount;

  // Determine status level
  let status = 'OK';
  if (tokenCount > CHECKPOINT_THRESHOLD) {
    status = 'CRITICAL';
  } else if (tokenCount > (MAX_CONTEXT_TOKENS * 0.5)) {
    status = 'WARNING';
  }

  const result = {
    checkpoint_id: row.checkpoint_id,
    token_count: tokenCount,
    max_tokens: MAX_CONTEXT_TOKENS,
    percent_used: `${percent}%`,
    remaining_tokens: remaining,
    status
  };

  if (!raw) {
    console.error('Token Budget Status');
    console.error('===================');
    console.error(`Last checkpoint: ${row.checkpoint_id}`);
    console.error(`Token count: ${tokenCount} / ${MAX_CONTEXT_TOKENS}`);
    console.error(`Used: ${percent}%`);
    console.error(`Remaining: ${remaining} tokens`);
    console.error(`Status: ${status}`);
  }

  output(result, raw);
}

// ─── Checkpoint Verification Commands ─────────────────────────────────────────────

async function cmdCheckpointVerify(cwd, checkpointId, raw) {
  if (!checkpointId) {
    error('checkpoint-id required for verify command');
  }

  try {
    const checkpoint = await loadCheckpoint(cwd, checkpointId, { verify: true });

    const result = {
      checkpoint_id: checkpoint.checkpoint_id,
      agent_id: checkpoint.agent_id,
      agent_type: checkpoint.agent_type,
      verified: true,
      verified_at: checkpoint.self_check?.verified_at || null,
      files_verified: checkpoint.self_check?.files?.length || 0,
      git_verified: !!checkpoint.self_check?.git
    };

    if (!raw) {
      console.error('Checkpoint Verified');
      console.error('==================');
      console.error(`Checkpoint ID: ${checkpoint.checkpoint_id}`);
      console.error(`Agent: ${checkpoint.agent_type} (${checkpoint.agent_id})`);
      console.error(`Status: Verified`);
      if (checkpoint.self_check) {
        console.error(`Verified at: ${checkpoint.self_check.verified_at}`);
        console.error(`Files: ${checkpoint.self_check.files?.length || 0}`);
        console.error(`Git: ${checkpoint.self_check.git?.commit_hash?.slice(0, 8) || 'N/A'}`);
      }
    }

    output(result, raw);
  } catch (err) {
    if (err.name === 'CheckpointVerificationError') {
      const result = {
        checkpoint_id: checkpointId,
        verified: false,
        mismatches: err.mismatches,
        repair_suggestions: err.repairSuggestions
      };

      if (!raw) {
        console.error('Checkpoint Verification Failed');
        console.error('============================');
        console.error(`Checkpoint ID: ${checkpointId}`);
        console.error(`Mismatches: ${err.mismatches.length}`);
        err.mismatches.forEach((m, i) => {
          console.error(`  ${i + 1}. [${m.type}] ${m.path}`);
          if (m.expected !== undefined) {
            console.error(`     Expected: ${JSON.stringify(m.expected)}`);
          }
          if (m.actual !== undefined) {
            console.error(`     Actual: ${JSON.stringify(m.actual)}`);
          }
        });
        if (err.repairSuggestions.length > 0) {
          console.error('\nRepair suggestions:');
          err.repairSuggestions.forEach((s, i) => {
            console.error(`  ${i + 1}. ${s}`);
          });
        }
      }

      output(result, raw);
      return;
    }
    throw err;
  }
}

async function cmdCheckpointListWithStatus(cwd, filters, raw) {
  const checkpoints = await listCheckpoints(cwd, filters);

  if (raw) {
    output(checkpoints, raw);
    return;
  }

  if (checkpoints.length === 0) {
    console.error('No checkpoints found.');
    return;
  }

  console.error('Checkpoints');
  console.error('===========');
  console.error('');

  checkpoints.forEach((cp, i) => {
    const verificationStatus = cp.verification_status === 'verified' ? 'OK' : 'UNVERIFIED';
    console.error(`${i + 1}. ${cp.checkpoint_id}`);
    console.error(`   Agent: ${cp.agent_type}`);
    console.error(`   Phase/Plan: ${cp.phase || 'N/A'}/${cp.plan || 'N/A'}`);
    console.error(`   Status: ${cp.status} | Verification: ${verificationStatus}`);
    console.error(`   At: ${cp.checkpointed_at}`);
    if (cp.work_summary) {
      const summary = cp.work_summary.length > 60 ? cp.work_summary.slice(0, 60) + '...' : cp.work_summary;
      console.error(`   Summary: ${summary}`);
    }
    console.error('');
  });

  output({ count: checkpoints.length, checkpoints }, raw);
}

async function cmdCheckpointRepair(cwd, checkpointId, raw) {
  if (!checkpointId) {
    error('checkpoint-id required for repair command');
  }

  // First, try to verify to show what's wrong
  let verificationResult;
  try {
    await loadCheckpoint(cwd, checkpointId, { verify: true });
    verificationResult = { verified: true };
  } catch (err) {
    if (err.name === 'CheckpointVerificationError') {
      verificationResult = {
        verified: false,
        mismatches: err.mismatches,
        repair_suggestions: err.repairSuggestions
      };
    } else {
      throw err;
    }
  }

  // Check if auto-repair is enabled
  const autoRepair = process.env.GSD_AUTO_REPAIR === '1' || process.env.GSD_AUTO_REPAIR === 'true';

  if (!autoRepair) {
    const result = {
      checkpoint_id: checkpointId,
      auto_repair: false,
      verification_result: verificationResult,
      repair_suggestion: 'Set GSD_AUTO_REPAIR=1 environment variable to enable automatic repair'
    };

    if (!raw) {
      console.error('Checkpoint Repair Analysis');
      console.error('=========================');
      console.error(`Checkpoint ID: ${checkpointId}`);

      if (verificationResult.verified) {
        console.error('Status: Checkpoint is already verified (no repair needed)');
      } else {
        console.error('Status: Verification failed');
        console.error(`Mismatches: ${verificationResult.mismatches.length}`);
        console.error('');
        console.error('To repair this checkpoint, run:');
        console.error(`  GSD_AUTO_REPAIR=1 node pathfinder-tools.js checkpoint repair ${checkpointId}`);
      }
    }

    output(result, raw);
    return;
  }

  // Perform repair
  try {
    const updated = await repairCheckpoint(cwd, checkpointId);

    const result = {
      checkpoint_id: checkpointId,
      repaired: true,
      new_verified_at: updated.self_check?.verified_at || null,
      files_verified: updated.self_check?.files?.length || 0,
      git_state: updated.self_check?.git || null
    };

    if (!raw) {
      console.error('Checkpoint Repaired');
      console.error('===================');
      console.error(`Checkpoint ID: ${checkpointId}`);
      console.error(`Repaired at: ${updated.self_check?.verified_at || 'N/A'}`);
      console.error(`Files verified: ${updated.self_check?.files?.length || 0}`);
      if (updated.self_check?.git) {
        console.error(`Git commit: ${updated.self_check.git.commit_hash.slice(0, 8)}`);
      }
    }

    output(result, raw);
  } catch (err) {
    error(`Failed to repair checkpoint: ${err.message}`);
  }
}

// ─── Time Travel Commands ───────────────────────────────────────────────────────

async function cmdCheckpointRollback(cwd, checkpointId, options, raw) {
  const result = await timeTravel.rollbackToCheckpoint(cwd, checkpointId, options);

  if (!raw) {
    if (result.dry_run) {
      console.error('Checkpoint Rollback (Dry Run)');
      console.error('=============================');
      console.error(`Checkpoint ID: ${result.checkpoint_id}`);
      console.error(`Previous commit: ${result.previous_commit.slice(0, 8)}`);
      console.error(`Previous branch: ${result.previous_branch}`);
      console.error(`Target commit: ${result.target_commit !== 'unknown' ? result.target_commit.slice(0, 8) : 'N/A'}`);
      console.error(`Has uncommitted changes: ${result.has_uncommitted_changes}`);
      console.error(`Would create branch: ${result.would_create_branch}`);
      console.error(`Rollback branch: ${result.rollback_branch || 'N/A'}`);
      console.error('');
      console.error('To perform the actual rollback, run without --dry-run flag:');
      console.error(`  node pathfinder-tools.js checkpoint rollback ${checkpointId}`);
    } else {
      console.error('Checkpoint Rollback Complete');
      console.error('============================');
      console.error(`Checkpoint ID: ${result.checkpoint_id}`);
      console.error(`Previous commit: ${result.previous_commit.slice(0, 8)}`);
      console.error(`Current commit: ${result.current_commit.slice(0, 8)}`);
      console.error(`Rollback branch: ${result.rollback_branch || 'N/A'}`);
      if (result.rollback_checkpoint_id) {
        console.error(`Rollback checkpoint: ${result.rollback_checkpoint_id}`);
      }
      console.error(`Files restored: ${result.files_restored}`);
      console.error('');
      console.error('To return to original state, run:');
      console.error(`  node pathfinder-tools.js checkpoint return --delete-branch`);
    }
  }

  output(result, raw);
}

async function cmdCheckpointReturn(cwd, options, raw) {
  const currentState = timeTravel.getCurrentGitState(cwd);
  let rollbackBranch = currentState.branch;

  if (!rollbackBranch.startsWith(timeTravel.ROLLBACK_BRANCH_PREFIX)) {
    const { execSync } = require('child_process');
    try {
      const branchesResult = execSync('git branch --format \'%(refname:short)\'', {
        cwd,
        stdio: 'pipe',
        encoding: 'utf-8'
      });
      const rollbackBranches = branchesResult.trim().split('\n')
        .filter(b => b.startsWith(timeTravel.ROLLBACK_BRANCH_PREFIX));

      if (rollbackBranches.length > 0) {
        rollbackBranch = rollbackBranches[0];
      } else {
        error('No rollback branch found. Current branch is not a rollback branch.');
      }
    } catch (err) {
      error(`Failed to find rollback branch: ${err.message}`);
    }
  }

  const result = timeTravel.returnFromRollback(cwd, rollbackBranch, options);

  if (!raw) {
    console.error('Returned from Rollback');
    console.error('======================');
    console.error(`Previous branch: ${result.previous_branch}`);
    console.error(`Current branch: ${result.current_branch}`);
    console.error(`Branch deleted: ${result.branch_deleted}`);
  }

  output(result, raw);
}

async function cmdCheckpointHistory(cwd, checkpointId, raw) {
  const history = await timeTravel.getCheckpointHistory(cwd, checkpointId);

  if (!raw) {
    console.error('Checkpoint History');
    console.error('==================');
    console.error(`Checkpoint ID: ${checkpointId}`);
    console.error(`Total entries: ${history.length}`);
    console.error('');

    history.forEach((entry, i) => {
      const relationship = entry.relationship.padEnd(12);
      const shortId = entry.checkpoint_id.slice(0, 8);
      const timestamp = entry.checkpointed_at.slice(0, 19).replace('T', ' ');
      const commit = entry.commit_hash ? entry.commit_hash.slice(0, 8) : 'N/A';
      console.error(`${i + 1}. [${relationship}] ${shortId} at ${timestamp}`);
      console.error(`   Commit: ${commit}`);
      console.error(`   ${entry.work_summary.substring(0, 80)}`);
      console.error('');
    });
  }

  output({ checkpoint_id: checkpointId, history }, raw);
}

async function cmdCheckpointTimeline(cwd, threadId, raw) {
  const timeline = await getCheckpointTimeline(cwd, threadId);

  if (!raw) {
    console.error('Thread Timeline');
    console.error('===============');
    console.error(`Thread ID: ${threadId}`);
    console.error(`Checkpoints: ${timeline.length}`);
    console.error('');

    timeline.forEach((entry, i) => {
      const shortId = entry.checkpoint_id.slice(0, 8);
      const timestamp = entry.checkpointed_at.slice(0, 19).replace('T', ' ');
      const commit = entry.commit_hash ? entry.commit_hash.slice(0, 8) : 'N/A';
      console.error(`${i + 1}. ${shortId} at ${timestamp}`);
      console.error(`   Agent: ${entry.agent_type} (${entry.agent_id.slice(0, 8)})`);
      console.error(`   Commit: ${commit}`);
      if (entry.phase && entry.plan) {
        console.error(`   Phase: ${entry.phase}-${entry.plan}`);
      }
      console.error(`   ${entry.work_summary.substring(0, 80)}`);
      console.error('');
    });
  }

  output({ thread_id: threadId, timeline }, raw);
}

// ─── Checkpoint Compaction Commands ─────────────────────────────────────────────

async function cmdCheckpointCompactThread(cwd, threadId, options, raw) {
  const result = await compactor.compactThread(cwd, threadId, options);

  if (!raw) {
    console.error('Checkpoint Compaction');
    console.error('=====================');
    console.error(`Thread ID: ${threadId}`);
    console.error(`Compacted: ${result.compressed} checkpoint(s)`);
    if (result.summary_checkpoint_id) {
      console.error(`Summary checkpoint: ${result.summary_checkpoint_id}`);
    }
    if (result.archived_ids && result.archived_ids.length > 0) {
      console.error(`Archived checkpoint(s): ${result.archived_ids.length}`);
      result.archived_ids.forEach(id => console.error(`  - ${id}`));
    }
    if (result.message) {
      console.error(`Message: ${result.message}`);
    }
  }

  output(result, raw);
}

async function cmdCheckpointCompactBefore(cwd, dateStr, options, raw) {
  const result = await compactor.compactCheckpointsBefore(cwd, dateStr, options);

  if (!raw) {
    if (result.dry_run) {
      console.error('Compaction Preview (Dry Run)');
      console.error('=============================');
      console.error(`Cutoff date: ${result.cutoff_date}`);
      console.error(`Threads compactable: ${result.threads_compactable}`);
      if (result.threads && result.threads.length > 0) {
        console.error('');
        console.error('Threads:');
        result.threads.forEach(t => {
          console.error(`  ${t.thread_id}: ${t.compactable_count} checkpoint(s)`);
        });
      }
      console.error('');
      console.error('Run without --dry-run to execute compaction.');
    } else {
      console.error('Checkpoint Compaction Complete');
      console.error('==============================');
      console.error(`Cutoff date: ${result.cutoff_date}`);
      console.error(`Total compacted: ${result.compressed_total} checkpoint(s)`);
      console.error(`Threads compacted: ${result.threads_compacted}`);
      if (result.summary_ids && result.summary_ids.length > 0) {
        console.error(`Summary checkpoint(s):`);
        result.summary_ids.forEach(id => console.error(`  - ${id}`));
      }
    }
  }

  output(result, raw);
}

async function cmdCheckpointCompactStatus(cwd, threadId, threshold, raw) {
  const result = compactor.shouldCompactThread(cwd, threadId, threshold);

  const recommendation = result.shouldCompact
    ? `Thread has ${result.count} checkpoint(s), exceeding threshold of ${result.threshold}. Compaction recommended.`
    : `Thread has ${result.count} checkpoint(s), below threshold of ${result.threshold}. No compaction needed.`;

  const outputData = {
    thread_id: threadId,
    should_compact: result.shouldCompact,
    count: result.count,
    threshold: result.threshold,
    recommendation
  };

  if (!raw) {
    console.error('Compaction Status');
    console.error('=================');
    console.error(`Thread ID: ${threadId}`);
    console.error(`Checkpoint count: ${result.count}`);
    console.error(`Threshold: ${result.threshold}`);
    console.error(`Should compact: ${result.shouldCompact ? 'Yes' : 'No'}`);
    console.error('');
    console.error(`Recommendation: ${recommendation}`);
  }

  output(outputData, raw);
}

async function cmdCheckpointListSummaries(cwd, raw) {
  const db = initDatabase(cwd);

  try {
    const stmt = db.prepare(`
      SELECT checkpoint_id, thread_id, compacted_at,
             CASE WHEN compacted_from IS NULL THEN '[]'
                  ELSE compacted_from END as compacted_from,
             token_count, checkpointed_at
      FROM agent_handoffs
      WHERE is_summary = 1
      ORDER BY compacted_at DESC
    `);

    const rows = stmt.all();

    const summaries = rows.map(row => ({
      checkpoint_id: row.checkpoint_id,
      thread_id: row.thread_id,
      compacted_at: row.compacted_at,
      checkpointed_at: row.checkpointed_at,
      source_count: row.compacted_from ? JSON.parse(row.compacted_from).length : 0,
      token_count: row.token_count
    }));

    if (!raw) {
      console.error('Summary Checkpoints');
      console.error('===================');
      console.error(`Found: ${summaries.length} summary checkpoint(s)`);
      console.error('');

      if (summaries.length === 0) {
        console.error('No summary checkpoints found.');
      } else {
        summaries.forEach((s, i) => {
          console.error(`${i + 1}. ${s.checkpoint_id}`);
          console.error(`   Thread: ${s.thread_id}`);
          console.error(`   Compacted at: ${s.compacted_at}`);
          console.error(`   Source checkpoints: ${s.source_count}`);
          console.error(`   Token count: ${s.token_count || 'N/A'}`);
          console.error('');
        });
      }
    }

    output({ summaries, count: summaries.length }, raw);
  } finally {
    db.close();
  }
}

async function checkAndTriggerCheckpoint(checkpointData, options = {}) {
  /**
   * Checkpoint trigger detection helper
   *
   * Counts tokens in checkpointData and returns recommendation.
   * If options.autoSave is true and shouldCheckpoint is true, auto-saves.
   *
   * @param {Object} checkpointData - Checkpoint data object
   * @param {Object} options - Options
   * @param {boolean} options.autoSave - Auto-save checkpoint if threshold exceeded
   * @param {string} options.agentId - Agent ID for auto-save
   * @returns {Promise<{shouldCheckpoint: boolean, tokenCount: number, remaining: number}>}
   */
  const { MAX_CONTEXT_TOKENS, CHECKPOINT_THRESHOLD } = tokenCounter;

  // Count tokens in checkpoint data
  const checkpointContent = JSON.stringify(checkpointData);
  let tokenCount;

  try {
    const countResult = await tokenCounter.countTokens(checkpointContent);
    tokenCount = countResult.input_tokens;
  } catch (sdkError) {
    try {
      tokenCount = tokenCounter.estimateTokens(checkpointContent);
    } catch (estError) {
      tokenCount = 0;
    }
  }

  const shouldCheckpoint = tokenCount > CHECKPOINT_THRESHOLD;
  const remaining = MAX_CONTEXT_TOKENS - tokenCount;

  // Auto-save if requested
  if (shouldCheckpoint && options.autoSave) {
    const saveData = {
      ...checkpointData,
      token_count: tokenCount
    };

    if (!saveData.agent_id && options.agentId) {
      saveData.agent_id = options.agentId;
    }

    await cmdCheckpointSave(process.cwd(), saveData, true);
  }

  return {
    shouldCheckpoint,
    tokenCount,
    remaining
  };
}

// ─── Handoff Commands ───────────────────────────────────────────────────────────

async function cmdHandoffGenerate(cwd, checkpointId, agentType, options = {}) {
  /**
   * Generate HANDOFF signal from checkpoint data
   *
   * Loads checkpoint from database and generates standardized HANDOFF signal.
   * Additional data can be provided via --json flag (reads from stdin).
   *
   * Usage: pathfinder-tools handoff generate <checkpoint-id> <agent-type> [options]
   * Options:
   *   --reason <text>     Handoff reason (default: "Token budget approaching limit")
   *   --next-agent <type> Next agent type (default: same as current)
   *   --work-summary <text> Work summary (default: loaded from checkpoint)
   *   --json              Read additional data from stdin (completedTasks, pendingTasks, etc.)
   */

  const db = initDatabase(cwd);

  // Load checkpoint data from database
  const stmt = db.prepare(`
    SELECT checkpoint_id, agent_id, agent_type, phase, plan,
           work_summary, pending_tasks, context_for_resume,
           decisions_made, files_modified
    FROM agent_handoffs
    WHERE checkpoint_id = ?
  `);

  const row = stmt.get(checkpointId);
  db.close();

  if (!row) {
    error(`Checkpoint ${checkpointId} not found in database`);
  }

  // Parse JSON fields from database
  const pendingTasks = row.pending_tasks ? JSON.parse(row.pending_tasks) : [];
  const contextForResume = row.context_for_resume ? JSON.parse(row.context_for_resume) : {};
  const decisionsMade = row.decisions_made ? JSON.parse(row.decisions_made) : [];
  const filesModified = row.files_modified ? JSON.parse(row.files_modified) : [];

  // Build handoff data with defaults from database
  const handoffData = {
    agentType: agentType,
    checkpointId: checkpointId,
    workSummary: options.workSummary || row.work_summary || 'Work checkpoint',
    completedTasks: options.completedTasks || [],
    currentTask: options.currentTask || {
      plan: row.phase || 'N/A',
      task: row.plan || 'N/A',
      status: 'in_progress'
    },
    pendingTasks: options.pendingTasks || pendingTasks,
    contextForResume: contextForResume,
    decisionsMade: decisionsMade,
    filesModified: filesModified,
    reason: options.reason || 'Token budget approaching limit',
    nextAgent: options.nextAgent || agentType
  };

  // Generate the HANDOFF signal
  const signal = generateHandoffSignal(handoffData);

  // Output the signal
  process.stdout.write(signal);
}

// ─── Thread Commands ─────────────────────────────────────────────────────────────

/**
 * Create a new checkpoint thread
 *
 * Usage: pathfinder-tools thread create --phase <N> --name <phase-name>
 */
function cmdThreadCreate(cwd, phaseNumber, phaseName, raw) {
  const threadId = threadManager.createThread(cwd, phaseNumber, phaseName);

  const result = {
    thread_id: threadId,
    phase: phaseNumber,
    phase_name: phaseName,
    status: 'created',
    created_at: new Date().toISOString()
  };

  output(result, raw);
}

/**
 * List checkpoint threads
 *
 * Usage: pathfinder-tools thread list [--phase <N>]
 */
function cmdThreadList(cwd, phaseNumber, raw) {
  const db = initDatabase(cwd);

  try {
    let query = 'SELECT * FROM checkpoint_threads';
    const params = [];

    if (phaseNumber) {
      query += ' WHERE phase_number = ?';
      params.push(phaseNumber);
    }

    query += ' ORDER BY created_at DESC';

    const stmt = db.prepare(query);
    const rows = stmt.all(...params);

    const threads = rows.map(row => ({
      thread_id: row.thread_id,
      phase: row.phase_number,
      phase_name: row.phase_name,
      status: row.status,
      total_checkpoints: row.total_checkpoints,
      token_usage: row.token_usage,
      created_at: row.created_at,
      updated_at: row.updated_at,
      last_activity: row.last_activity
    }));

    output(threads, raw);
  } finally {
    db.close();
  }
}

/**
 * Get detailed thread status with checkpoints
 *
 * Usage: pathfinder-tools thread status <thread-id> [--raw]
 */
function cmdThreadStatus(cwd, threadId, raw) {
  const thread = threadManager.getThread(cwd, threadId);

  if (!thread) {
    error(`Thread ${threadId} not found`);
  }

  const checkpoints = threadManager.getThreadCheckpoints(cwd, threadId);
  const narrative = threadManager.getThreadNarrative(cwd, threadId);

  const result = {
    thread: thread,
    checkpoints: checkpoints,
    narrative: narrative
  };

  output(result, raw);
}

/**
 * List checkpoints in a thread
 *
 * Usage: pathfinder-tools thread checkpoints <thread-id> [--limit N] [--include-archived]
 */
function cmdThreadCheckpoints(cwd, threadId, options, raw) {
  const checkpoints = threadManager.getThreadCheckpoints(cwd, threadId, options);

  output(checkpoints, raw);
}

/**
 * Get thread narrative summary
 *
 * Usage: pathfinder-tools thread narrative <thread-id>
 */
function cmdThreadNarrative(cwd, threadId, raw) {
  const narrative = threadManager.getThreadNarrative(cwd, threadId);

  if (!narrative) {
    output({ error: 'No narrative found', thread_id: threadId, reason: 'Thread has no checkpoints yet' }, raw);
    return;
  }

  output(narrative, raw);
}

// ─── Approval Operations ───────────────────────────────────────────────────────

/**
 * List approvals for a thread
 *
 * Usage: pathfinder-tools approval list <thread-id> [--status <status>]
 */
function cmdApprovalList(cwd, threadId, options, raw) {
  if (!threadId) {
    error('thread-id required');
  }

  const approvals = threadManager.listApprovals(cwd, threadId, options);
  output(approvals, raw);
}

/**
 * Get approval details
 *
 * Usage: pathfinder-tools approval status <approval-id>
 */
function cmdApprovalStatus(cwd, approvalId, raw) {
  if (!approvalId) {
    error('approval-id required');
  }

  const db = initDatabase(cwd);

  try {
    const selectApproval = db.prepare(`
      SELECT * FROM thread_approvals WHERE approval_id = ?
    `);

    const row = selectApproval.get(approvalId);

    if (!row) {
      output({ error: 'Approval not found', approval_id: approvalId }, raw);
      return;
    }

    // Parse context_data
    let contextData = {};
    try {
      contextData = JSON.parse(row.context_data || '{}');
    } catch {
      contextData = {};
    }

    // Get related thread info
    const thread = threadManager.getThread(cwd, row.thread_id);

    const result = {
      approval_id: row.approval_id,
      thread_id: row.thread_id,
      checkpoint_id: row.checkpoint_id,
      approval_type: row.approval_type,
      context: contextData,
      created_at: row.created_at,
      status: row.status,
      user_response: row.user_response,
      approved_at: row.approved_at,
      thread: thread ? {
        thread_id: thread.thread_id,
        phase: thread.phase_number,
        phase_name: thread.phase_name,
        status: thread.status
      } : null
    };

    output(result, raw);
  } finally {
    db.close();
  }
}

/**
 * Approve an approval request and resume thread
 *
 * Usage: pathfinder-tools approval approve <approval-id> [--response <response>]
 */
function cmdApprovalApprove(cwd, approvalId, userResponse, raw) {
  if (!approvalId) {
    error('approval-id required');
  }

  const db = initDatabase(cwd);

  try {
    // Get approval to extract thread_id
    const selectApproval = db.prepare(`
      SELECT * FROM thread_approvals WHERE approval_id = ?
    `);

    const row = selectApproval.get(approvalId);

    if (!row) {
      output({ error: 'Approval not found', approval_id: approvalId }, raw);
      return;
    }

    if (row.status !== 'pending') {
      output({ error: 'Approval not pending', approval_id: approvalId, current_status: row.status }, raw);
      return;
    }

    // Default response if not provided
    const response = userResponse || 'approved';

    // Process approval using thread manager
    const result = threadManager.resumeFromApproval(cwd, row.thread_id, approvalId, response);

    output({
      message: 'Approval processed',
      approval_id: result.approval_id,
      thread_id: result.thread_id,
      user_response: result.user_response,
      approved_at: result.approved_at
    }, raw);
  } finally {
    db.close();
  }
}

/**
 * List pending approvals
 *
 * Usage: pathfinder-tools approval pending [--thread <thread-id>]
 */
function cmdApprovalPending(cwd, threadId, raw) {
  const db = initDatabase(cwd);

  try {
    let query = 'SELECT * FROM thread_approvals WHERE status = ?';
    const params = [threadManager.ApprovalStatus.PENDING];

    if (threadId) {
      query += ' AND thread_id = ?';
      params.push(threadId);
    }

    query += ' ORDER BY created_at DESC';

    const selectApprovals = db.prepare(query);
    const rows = selectApprovals.all(...params);

    // Parse context_data for each row
    const approvals = rows.map(row => {
      let contextData = {};
      try {
        contextData = JSON.parse(row.context_data || '{}');
      } catch {
        contextData = {};
      }

      return {
        approval_id: row.approval_id,
        thread_id: row.thread_id,
        checkpoint_id: row.checkpoint_id,
        approval_type: row.approval_type,
        context: contextData,
        created_at: row.created_at,
        status: row.status
      };
    });

    output(approvals, raw);
  } finally {
    db.close();
  }
}

// ─── Maintenance Commands ───────────────────────────────────────────────────────

/**
 * Show thread token budget status
 *
 * Usage: pathfinder-tools token budget <thread-id>
 */
function cmdTokenBudget(cwd, threadId, raw) {
  if (!threadId) {
    error('thread-id required');
  }

  try {
    const budget = tokenBudget.getThreadTokenBudget(cwd, threadId);
    output(budget, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Show system-wide token statistics
 *
 * Usage: pathfinder-tools token stats
 */
function cmdTokenStats(cwd, raw) {
  try {
    const stats = tokenBudget.getSystemTokenStats(cwd);
    output(stats, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Trigger auto-compaction for a thread
 *
 * Usage: pathfinder-tools token auto-compact <thread-id> [--force] [--dry-run]
 */
function cmdTokenAutoCompact(cwd, threadId, options, raw) {
  if (!threadId) {
    error('thread-id required');
  }

  try {
    const result = tokenBudget.triggerAutoCompact(cwd, threadId, options);
    output(result, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Detect orphaned checkpoints
 *
 * Usage: pathfinder-tools orphan detect [--type <type>] [--thread <id>] [--older-than N]
 */
function cmdOrphanDetect(cwd, options, raw) {
  try {
    const orphans = orphanDetector.detectOrphans(cwd, options);
    output({
      total: orphans.length,
      orphans: orphans
    }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Show orphan statistics
 *
 * Usage: pathfinder-tools orphan stats
 */
function cmdOrphanStats(cwd, raw) {
  try {
    const stats = orphanDetector.getOrphanStats(cwd);
    output(stats, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Clean up orphan checkpoints
 *
 * Usage: pathfinder-tools orphan cleanup [--older-than N] [--mark-only] [--dry-run]
 */
function cmdOrphanCleanup(cwd, options, raw) {
  try {
    const result = orphanDetector.cleanupOrphans(cwd, options);
    output(result, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Adopt orphan checkpoint into new thread
 *
 * Usage: pathfinder-tools orphan adopt <checkpoint-id> <thread-id>
 */
function cmdOrphanAdopt(cwd, checkpointId, newThreadId, raw) {
  if (!checkpointId) {
    error('checkpoint-id required');
  }
  if (!newThreadId) {
    error('new thread-id required');
  }

  try {
    const result = orphanDetector.adoptOrphan(cwd, checkpointId, newThreadId);
    output(result, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Find legacy agent-history.json files
 *
 * Usage: pathfinder-tools migration find
 */
function cmdMigrationFind(cwd, raw) {
  try {
    const files = migration.findLegacyFiles(cwd);
    output({
      total: files.length,
      files: files
    }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Validate legacy file structure
 *
 * Usage: pathfinder-tools migration validate <filepath>
 */
function cmdMigrationValidate(cwd, filepath, raw) {
  if (!filepath) {
    error('filepath required');
  }

  try {
    const result = migration.validateLegacyFile(cwd, filepath);
    output(result, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Estimate migration token cost
 *
 * Usage: pathfinder-tools migration estimate <filepath>
 */
function cmdMigrationEstimate(cwd, filepath, raw) {
  if (!filepath) {
    error('filepath required');
  }

  try {
    const estimate = migration.estimateMigrationTokens(cwd, filepath);
    output(estimate, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Migrate legacy file to database
 *
 * Usage: pathfinder-tools migration migrate <filepath> [--thread <id>] [--batch N] [--dry-run]
 */
async function cmdMigrationMigrate(cwd, filepath, options, raw) {
  if (!filepath) {
    error('filepath required');
  }

  try {
    const result = await migration.migrateFromLegacy(cwd, filepath, options);
    output(result, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

/**
 * Auto-migrate all found legacy files
 *
 * Usage: pathfinder-tools migration auto [--confirm]
 */
async function cmdMigrationAuto(cwd, options, raw) {
  try {
    const result = await migration.autoMigrate(cwd, options);
    output(result, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

// ─── Graph Commands (ForgeKit Integration) ─────────────────────────────────────

function cmdGraphStatus(cwd, raw) {
  try {
    const availability = graphHelper.checkForgeKitAvailability(cwd);
    output({
      available: availability.available,
      database_exists: availability.databaseExists,
      cli_available: availability.cliAvailable,
      reason: availability.reason || null
    }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdGraphCaptureSeeds(cwd, workContext, raw) {
  try {
    const seeds = await graphHelper.captureQuerySeeds(cwd, workContext);
    output(seeds, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdGraphBoundary(cwd, checkpointId, raw) {
  try {
    const checkpoint = await loadCheckpoint(cwd, checkpointId, { verify: false });

    if (!checkpoint) {
      output({ error: 'Checkpoint not found' }, raw);
      return;
    }

    const seeds = checkpoint.context_for_resume?.graph_query_seeds;

    if (!seeds) {
      output({ error: 'No graph query seeds found in checkpoint', hint: 'Checkpoints must include graph_query_seeds in context_for_resume' }, raw);
      return;
    }

    const boundary = await graphHelper.queryContextBoundary(cwd, seeds);

    if (raw) {
      output(boundary, raw);
    } else {
      console.log(graphHelper.formatContextBoundarySummary(boundary));
    }
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdGraphDrift(cwd, checkpointId, raw) {
  try {
    const checkpoint = await loadCheckpoint(cwd, checkpointId, { verify: false });

    if (!checkpoint) {
      output({ error: 'Checkpoint not found' }, raw);
      return;
    }

    const seeds = checkpoint.context_for_resume?.graph_query_seeds;

    if (!seeds) {
      output({ error: 'No graph query seeds found in checkpoint' }, raw);
      return;
    }

    const drift = await graphHelper.detectDrift(cwd, seeds);
    output(drift, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdGraphFindDependents(cwd, files, raw) {
  try {
    const dependents = await graphHelper.findDependentsOfModified(cwd, files);
    output({ files, dependents, count: dependents.length }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdGraphReachable(cwd, symbol, depth, raw) {
  try {
    const reachable = await graphHelper.findReachableFromEntryPoints(cwd, [symbol], depth);
    output({ symbol, depth, files: reachable.files, symbols: reachable.all_symbols }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdGraphSymbols(cwd, filepath, raw) {
  try {
    const symbols = await graphHelper.findExportedSymbols(cwd, filepath);
    output({ file: filepath, symbols, count: symbols.length }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdGraphUsages(cwd, symbolName, filepath, raw) {
  try {
    const usages = await graphHelper.findSymbolUsages(cwd, symbolName, filepath || '');
    output({ symbol: symbolName, file: filepath || 'any', usages, count: usages.length }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

// ─── Smart Context Commands (Forge-based) ─────────────────────────────────────

async function cmdSmartStatus(cwd, raw) {
  if (!forgeService) {
    output({ available: false, error: 'Smart context modules not available' }, raw);
    return;
  }
  try {
    const service = new forgeService.ForgeService();
    const status = await service.checkAvailability();
    output(status, raw);
  } catch (err) {
    output({ available: false, error: err.message }, raw);
  }
}

async function cmdSmartIndex(cwd, dbName, raw) {
  if (!forgeService) {
    output({ error: 'Smart context modules not available' }, raw);
    return;
  }
  try {
    const service = new forgeService.ForgeService();
    const result = await service.indexWorkspace(cwd, dbName || 'default');
    output(result, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdSmartFind(cwd, query, dbName, raw) {
  if (!forgeService) {
    output({ error: 'Smart context modules not available' }, raw);
    return;
  }
  try {
    const service = new forgeService.ForgeService();
    const symbols = await service.findSymbols(query, dbName || 'default', { limit: 50 });
    output({ query, symbols, count: symbols.length }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdSmartRefs(cwd, symbol, dbName, raw) {
  if (!forgeService) {
    output({ error: 'Smart context modules not available' }, raw);
    return;
  }
  try {
    const service = new forgeService.ForgeService();
    const refs = await service.findReferences(symbol, dbName || 'default', 'both');
    output({ symbol, ...refs }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdSmartImpact(cwd, symbol, dbName, depth, raw) {
  if (!forgeService) {
    output({ error: 'Smart context modules not available' }, raw);
    return;
  }
  try {
    const service = new forgeService.ForgeService();
    const impact = await service.impactAnalysis(symbol, dbName || 'default', depth || 2);
    output({ symbol, ...impact }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdSmartResume(cwd, checkpointId, dbName, raw) {
  if (!checkpointLoaderSmart) {
    output({ error: 'Smart context modules not available' }, raw);
    return;
  }
  try {
    // Load checkpoint from database
    const { initDatabase } = require('../lib/database');
    const db = initDatabase(cwd);
    const row = db.prepare('SELECT * FROM agent_handoffs WHERE checkpoint_id = ?').get(checkpointId);
    db.close();
    
    if (!row) {
      output({ error: `Checkpoint not found: ${checkpointId}` }, raw);
      return;
    }
    
    // Parse checkpoint
    const checkpoint = {
      checkpoint_id: row.checkpoint_id,
      files_modified: row.files_modified ? JSON.parse(row.files_modified) : [],
      context_for_resume: row.context_for_resume ? JSON.parse(row.context_for_resume) : {},
      entry_points: row.entry_points ? JSON.parse(row.entry_points) : []
    };
    
    // Load with smart context
    const enhanced = await checkpointLoaderSmart.loadCheckpointWithSmartContext(
      cwd, checkpoint, dbName || 'default'
    );
    
    output({
      checkpoint_id: checkpointId,
      context_source: enhanced.context_source,
      files: checkpointLoaderSmart.getResumeFiles(enhanced),
      symbols: checkpointLoaderSmart.getResumeSymbols(enhanced),
      smart_context: enhanced.smart_context
    }, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

async function cmdSmartContext(cwd, checkpointId, dbName, raw) {
  if (!smartContext || !forgeService) {
    output({ error: 'Smart context modules not available' }, raw);
    return;
  }
  try {
    // Load checkpoint
    const { initDatabase } = require('../lib/database');
    const db = initDatabase(cwd);
    const row = db.prepare('SELECT * FROM agent_handoffs WHERE checkpoint_id = ?').get(checkpointId);
    db.close();
    
    if (!row) {
      output({ error: `Checkpoint not found: ${checkpointId}` }, raw);
      return;
    }
    
    // Build seeds
    const seeds = {
      files_modified: row.files_modified ? JSON.parse(row.files_modified) : [],
      entry_points: row.entry_points ? JSON.parse(row.entry_points) : [],
      query_depth: 3
    };
    
    // Create manager and load context
    const service = new forgeService.ForgeService();
    const manager = new smartContext.SmartContextManager(service, cwd, seeds);
    const context = await manager.loadResumeContext(dbName || 'default');
    
    output(context, raw);
  } catch (err) {
    output({ error: err.message }, raw);
  }
}

// ─── CLI Router ───────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2);
  const rawIndex = args.indexOf('--raw');
  const raw = rawIndex !== -1;
  if (rawIndex !== -1) args.splice(rawIndex, 1);

  const command = args[0];
  const cwd = process.cwd();

  if (!command) {
    error('Usage: pathfinder-tools <command> [args] [--raw]\nCommands: state, checkpoint, handoff, resolve-model, find-phase, commit, verify-summary, verify, frontmatter, template, generate-slug, current-timestamp, list-todos, verify-path-exists, config-ensure-section, init, thread, approval, token, orphan, migration, graph, smart');
  }

  switch (command) {
    case 'state': {
      const subcommand = args[1];
      if (subcommand === 'update') {
        cmdStateUpdate(cwd, args[2], args[3]);
      } else if (subcommand === 'get') {
        cmdStateGet(cwd, args[2], raw);
      } else if (subcommand === 'patch') {
        const patches = {};
        for (let i = 2; i < args.length; i += 2) {
          const key = args[i].replace(/^--/, '');
          const value = args[i + 1];
          if (key && value !== undefined) {
            patches[key] = value;
          }
        }
        cmdStatePatch(cwd, patches, raw);
      } else if (subcommand === 'advance-plan') {
        cmdStateAdvancePlan(cwd, raw);
      } else if (subcommand === 'record-metric') {
        const phaseIdx = args.indexOf('--phase');
        const planIdx = args.indexOf('--plan');
        const durationIdx = args.indexOf('--duration');
        const tasksIdx = args.indexOf('--tasks');
        const filesIdx = args.indexOf('--files');
        cmdStateRecordMetric(cwd, {
          phase: phaseIdx !== -1 ? args[phaseIdx + 1] : null,
          plan: planIdx !== -1 ? args[planIdx + 1] : null,
          duration: durationIdx !== -1 ? args[durationIdx + 1] : null,
          tasks: tasksIdx !== -1 ? args[tasksIdx + 1] : null,
          files: filesIdx !== -1 ? args[filesIdx + 1] : null,
        }, raw);
      } else if (subcommand === 'update-progress') {
        cmdStateUpdateProgress(cwd, raw);
      } else if (subcommand === 'add-decision') {
        const phaseIdx = args.indexOf('--phase');
        const summaryIdx = args.indexOf('--summary');
        const rationaleIdx = args.indexOf('--rationale');
        cmdStateAddDecision(cwd, {
          phase: phaseIdx !== -1 ? args[phaseIdx + 1] : null,
          summary: summaryIdx !== -1 ? args[summaryIdx + 1] : null,
          rationale: rationaleIdx !== -1 ? args[rationaleIdx + 1] : '',
        }, raw);
      } else if (subcommand === 'add-blocker') {
        const textIdx = args.indexOf('--text');
        cmdStateAddBlocker(cwd, textIdx !== -1 ? args[textIdx + 1] : null, raw);
      } else if (subcommand === 'resolve-blocker') {
        const textIdx = args.indexOf('--text');
        cmdStateResolveBlocker(cwd, textIdx !== -1 ? args[textIdx + 1] : null, raw);
      } else if (subcommand === 'record-session') {
        const stoppedIdx = args.indexOf('--stopped-at');
        const resumeIdx = args.indexOf('--resume-file');
        cmdStateRecordSession(cwd, {
          stopped_at: stoppedIdx !== -1 ? args[stoppedIdx + 1] : null,
          resume_file: resumeIdx !== -1 ? args[resumeIdx + 1] : 'None',
        }, raw);
      } else {
        cmdStateLoad(cwd, raw);
      }
      break;
    }

    case 'resolve-model': {
      cmdResolveModel(cwd, args[1], raw);
      break;
    }

    case 'find-phase': {
      cmdFindPhase(cwd, args[1], raw);
      break;
    }

    case 'commit': {
      const amend = args.includes('--amend');
      const message = args[1];
      // Parse --files flag (collect args after --files, stopping at other flags)
      const filesIndex = args.indexOf('--files');
      const files = filesIndex !== -1 ? args.slice(filesIndex + 1).filter(a => !a.startsWith('--')) : [];
      cmdCommit(cwd, message, files, raw, amend);
      break;
    }

    case 'verify-summary': {
      const summaryPath = args[1];
      const countIndex = args.indexOf('--check-count');
      const checkCount = countIndex !== -1 ? parseInt(args[countIndex + 1], 10) : 2;
      cmdVerifySummary(cwd, summaryPath, checkCount, raw);
      break;
    }

    case 'template': {
      const subcommand = args[1];
      if (subcommand === 'select') {
        cmdTemplateSelect(cwd, args[2], raw);
      } else if (subcommand === 'fill') {
        const templateType = args[2];
        const phaseIdx = args.indexOf('--phase');
        const planIdx = args.indexOf('--plan');
        const nameIdx = args.indexOf('--name');
        const typeIdx = args.indexOf('--type');
        const waveIdx = args.indexOf('--wave');
        const fieldsIdx = args.indexOf('--fields');
        cmdTemplateFill(cwd, templateType, {
          phase: phaseIdx !== -1 ? args[phaseIdx + 1] : null,
          plan: planIdx !== -1 ? args[planIdx + 1] : null,
          name: nameIdx !== -1 ? args[nameIdx + 1] : null,
          type: typeIdx !== -1 ? args[typeIdx + 1] : 'execute',
          wave: waveIdx !== -1 ? args[waveIdx + 1] : '1',
          fields: fieldsIdx !== -1 ? JSON.parse(args[fieldsIdx + 1]) : {},
        }, raw);
      } else {
        error('Unknown template subcommand. Available: select, fill');
      }
      break;
    }

    case 'frontmatter': {
      const subcommand = args[1];
      const file = args[2];
      if (subcommand === 'get') {
        const fieldIdx = args.indexOf('--field');
        cmdFrontmatterGet(cwd, file, fieldIdx !== -1 ? args[fieldIdx + 1] : null, raw);
      } else if (subcommand === 'set') {
        const fieldIdx = args.indexOf('--field');
        const valueIdx = args.indexOf('--value');
        cmdFrontmatterSet(cwd, file, fieldIdx !== -1 ? args[fieldIdx + 1] : null, valueIdx !== -1 ? args[valueIdx + 1] : undefined, raw);
      } else if (subcommand === 'merge') {
        const dataIdx = args.indexOf('--data');
        cmdFrontmatterMerge(cwd, file, dataIdx !== -1 ? args[dataIdx + 1] : null, raw);
      } else if (subcommand === 'validate') {
        const schemaIdx = args.indexOf('--schema');
        cmdFrontmatterValidate(cwd, file, schemaIdx !== -1 ? args[schemaIdx + 1] : null, raw);
      } else {
        error('Unknown frontmatter subcommand. Available: get, set, merge, validate');
      }
      break;
    }

    case 'verify': {
      const subcommand = args[1];
      if (subcommand === 'plan-structure') {
        cmdVerifyPlanStructure(cwd, args[2], raw);
      } else if (subcommand === 'phase-completeness') {
        cmdVerifyPhaseCompleteness(cwd, args[2], raw);
      } else if (subcommand === 'references') {
        cmdVerifyReferences(cwd, args[2], raw);
      } else if (subcommand === 'commits') {
        cmdVerifyCommits(cwd, args.slice(2), raw);
      } else if (subcommand === 'artifacts') {
        cmdVerifyArtifacts(cwd, args[2], raw);
      } else if (subcommand === 'key-links') {
        cmdVerifyKeyLinks(cwd, args[2], raw);
      } else {
        error('Unknown verify subcommand. Available: plan-structure, phase-completeness, references, commits, artifacts, key-links');
      }
      break;
    }

    case 'generate-slug': {
      cmdGenerateSlug(args[1], raw);
      break;
    }

    case 'current-timestamp': {
      cmdCurrentTimestamp(args[1] || 'full', raw);
      break;
    }

    case 'list-todos': {
      cmdListTodos(cwd, args[1], raw);
      break;
    }

    case 'verify-path-exists': {
      cmdVerifyPathExists(cwd, args[1], raw);
      break;
    }

    case 'config-ensure-section': {
      cmdConfigEnsureSection(cwd, raw);
      break;
    }

    case 'config-set': {
      cmdConfigSet(cwd, args[1], args[2], raw);
      break;
    }

    case 'history-digest': {
      cmdHistoryDigest(cwd, raw);
      break;
    }

    case 'phases': {
      const subcommand = args[1];
      if (subcommand === 'list') {
        const typeIndex = args.indexOf('--type');
        const phaseIndex = args.indexOf('--phase');
        const options = {
          type: typeIndex !== -1 ? args[typeIndex + 1] : null,
          phase: phaseIndex !== -1 ? args[phaseIndex + 1] : null,
        };
        cmdPhasesList(cwd, options, raw);
      } else {
        error('Unknown phases subcommand. Available: list');
      }
      break;
    }

    case 'roadmap': {
      const subcommand = args[1];
      if (subcommand === 'get-phase') {
        cmdRoadmapGetPhase(cwd, args[2], raw);
      } else if (subcommand === 'analyze') {
        cmdRoadmapAnalyze(cwd, raw);
      } else {
        error('Unknown roadmap subcommand. Available: get-phase, analyze');
      }
      break;
    }

    case 'phase': {
      const subcommand = args[1];
      if (subcommand === 'next-decimal') {
        cmdPhaseNextDecimal(cwd, args[2], raw);
      } else if (subcommand === 'add') {
        cmdPhaseAdd(cwd, args.slice(2).join(' '), raw);
      } else if (subcommand === 'insert') {
        cmdPhaseInsert(cwd, args[2], args.slice(3).join(' '), raw);
      } else if (subcommand === 'remove') {
        const forceFlag = args.includes('--force');
        cmdPhaseRemove(cwd, args[2], { force: forceFlag }, raw);
      } else if (subcommand === 'complete') {
        cmdPhaseComplete(cwd, args[2], raw);
      } else {
        error('Unknown phase subcommand. Available: next-decimal, add, insert, remove, complete');
      }
      break;
    }

    case 'milestone': {
      const subcommand = args[1];
      if (subcommand === 'complete') {
        const nameIndex = args.indexOf('--name');
        const milestoneName = nameIndex !== -1 ? args.slice(nameIndex + 1).join(' ') : null;
        cmdMilestoneComplete(cwd, args[2], { name: milestoneName }, raw);
      } else {
        error('Unknown milestone subcommand. Available: complete');
      }
      break;
    }

    case 'validate': {
      const subcommand = args[1];
      if (subcommand === 'consistency') {
        cmdValidateConsistency(cwd, raw);
      } else {
        error('Unknown validate subcommand. Available: consistency');
      }
      break;
    }

    case 'progress': {
      const subcommand = args[1] || 'help';
      const remainingArgs = args.slice(2);

      switch (subcommand) {
        case 'start':
          cmdProgressStart(cwd, remainingArgs[0], remainingArgs[1], remainingArgs[2], remainingArgs.slice(3).join(' '), raw);
          break;
        case 'complete':
          cmdProgressComplete(cwd, remainingArgs[0], remainingArgs[1], remainingArgs[2], remainingArgs[3], raw);
          break;
        case 'fail':
          cmdProgressFail(cwd, remainingArgs[0], remainingArgs[1], remainingArgs[2], remainingArgs.slice(3).join(' '), raw);
          break;
        case 'block':
          cmdProgressBlock(cwd, remainingArgs[0], remainingArgs[1], remainingArgs[2], remainingArgs.slice(3).join(' '), raw);
          break;
        case 'status':
          cmdProgressStatus(cwd, remainingArgs[0], raw);
          break;
        case 'report':
          cmdProgressReport(cwd, remainingArgs[0], raw);
          break;
        case 'csv':
          cmdProgressCSV(cwd, remainingArgs[0], raw);
          break;
        case 'timeline':
          cmdProgressTimeline(cwd, remainingArgs[0], raw);
          break;
        case 'list':
          cmdProgressList(cwd, remainingArgs[0], remainingArgs[1], raw);
          break;
        case 'velocity':
          cmdProgressVelocity(cwd, remainingArgs[0], raw);
          break;
        case 'delete':
          cmdProgressDelete(cwd, remainingArgs[0], args.includes('--force'), raw);
          break;
        case 'auto-track':
          cmdProgressAutoTrack(cwd, remainingArgs[0], remainingArgs[1], remainingArgs[2], raw);
          break;
        case 'auto-start':
          cmdProgressAutoStart(cwd, remainingArgs[0], remainingArgs[1], remainingArgs[2], raw);
          break;
        case 'auto-complete':
          cmdProgressAutoComplete(cwd, remainingArgs[0], remainingArgs[1], raw);
          break;
        case 'json':
        case 'table':
        case 'bar':
          // Legacy progress render commands
          cmdProgressRender(cwd, subcommand, raw);
          break;
        case 'init':
          cmdProgressInit(cwd, raw);
          break;
        default:
          console.error(`Progress tracking commands:
  progress init                                    Initialize progress database
  progress start <phase> <plan> <task> [opts]      Start tracking a task
  progress complete <phase> <plan> <task> [opts]   Mark task complete
  progress fail <phase> <plan> <task> <error>      Mark task failed
  progress block <phase> <plan> <task> <reason>    Mark task blocked
  progress status <phase>                          Show phase status
  progress report <phase>                          Generate detailed report
  progress csv <phase>                             Export to CSV
  progress timeline <phase>                        Show timeline visualization
  progress list <phase> [status]                   List tasks
  progress velocity <phase>                        Show velocity metrics
  progress delete <phase> --force                  Delete phase data
  progress auto-track <enable|disable|config>      Configure auto-tracking
  progress auto-track status                        Show auto-tracking status
  progress auto-track cleanup                      Clean up stale sessions
  progress auto-start <phase> <plan> <task>        Start auto-tracked task
  progress auto-complete <session_id> [opts]       Complete auto-tracked task
  progress [json|table|bar]                        Legacy progress render

Options for start/complete:
  --agent-id <id>     Agent ID executing the task
  --checkpoint-id id  Checkpoint ID if resuming
  --tokens <n>        Token count for completed task`);
          process.exit(1);
      }
      break;
    }

    case 'todo': {
      const subcommand = args[1];
      if (subcommand === 'complete') {
        cmdTodoComplete(cwd, args[2], raw);
      } else {
        error('Unknown todo subcommand. Available: complete');
      }
      break;
    }

    case 'scaffold': {
      const scaffoldType = args[1];
      const phaseIndex = args.indexOf('--phase');
      const nameIndex = args.indexOf('--name');
      const scaffoldOptions = {
        phase: phaseIndex !== -1 ? args[phaseIndex + 1] : null,
        name: nameIndex !== -1 ? args.slice(nameIndex + 1).join(' ') : null,
      };
      cmdScaffold(cwd, scaffoldType, scaffoldOptions, raw);
      break;
    }

    case 'init': {
      const workflow = args[1];
      const includes = parseIncludeFlag(args);
      const resumeCheckpointId = parseResumeCheckpointFlag(args);
      switch (workflow) {
        case 'execute-phase':
          cmdInitExecutePhase(cwd, args[2], includes, raw, resumeCheckpointId);
          break;
        case 'plan-phase':
          cmdInitPlanPhase(cwd, args[2], includes, raw, resumeCheckpointId);
          break;
        case 'new-project':
          cmdInitNewProject(cwd, raw);
          break;
        case 'new-milestone':
          cmdInitNewMilestone(cwd, raw);
          break;
        case 'quick':
          cmdInitQuick(cwd, args.slice(2).join(' '), raw);
          break;
        case 'resume':
          cmdInitResume(cwd, raw);
          break;
        case 'verify-work':
          cmdInitVerifyWork(cwd, args[2], raw);
          break;
        case 'phase-op':
          cmdInitPhaseOp(cwd, args[2], raw);
          break;
        case 'todos':
          cmdInitTodos(cwd, args[2], raw);
          break;
        case 'milestone-op':
          cmdInitMilestoneOp(cwd, raw);
          break;
        case 'map-codebase':
          cmdInitMapCodebase(cwd, raw);
          break;
        case 'progress':
          cmdInitProgress(cwd, includes, raw);
          break;
        default:
          error(`Unknown init workflow: ${workflow}\nAvailable: execute-phase, plan-phase, new-project, new-milestone, quick, resume, verify-work, phase-op, todos, milestone-op, map-codebase, progress`);
      }
      break;
    }

    case 'phase-plan-index': {
      cmdPhasePlanIndex(cwd, args[1], raw);
      break;
    }

    case 'state-snapshot': {
      cmdStateSnapshot(cwd, raw);
      break;
    }

    case 'summary-extract': {
      const summaryPath = args[1];
      const fieldsIndex = args.indexOf('--fields');
      const fields = fieldsIndex !== -1 ? args[fieldsIndex + 1].split(',') : null;
      cmdSummaryExtract(cwd, summaryPath, fields, raw);
      break;
    }

    case 'checkpoint': {
      const subcommand = args[1];
      if (subcommand === 'init') {
        cmdCheckpointInit(cwd, raw);
      } else if (subcommand === 'save') {
        const data = args[2] ? JSON.parse(args[2]) : null;
        if (!data) error('checkpoint data required as JSON string');
        await cmdCheckpointSave(cwd, data, raw);
      } else if (subcommand === 'write-for-agent') {
        const agentType = args[2];
        const data = args[3] ? JSON.parse(args[3]) : null;
        if (!data) error('checkpoint data required as JSON string');
        await cmdCheckpointWriteForAgent(cwd, agentType, data, raw);
      } else if (subcommand === 'load') {
        const agentIdx = args.indexOf('--agent');
        if (agentIdx === -1) error('--agent <id> required');
        cmdCheckpointLoad(cwd, args[agentIdx + 1], raw);
      } else if (subcommand === 'list') {
        const filters = {};
        const agentIdx = args.indexOf('--agent');
        const statusIdx = args.indexOf('--status');
        const limitIdx = args.indexOf('--limit');
        const sortIdx = args.indexOf('--sort');
        if (agentIdx !== -1) filters.agent_id = args[agentIdx + 1];
        if (statusIdx !== -1) filters.status = args[statusIdx + 1];
        if (limitIdx !== -1) filters.limit = parseInt(args[limitIdx + 1], 10);
        if (sortIdx !== -1) filters.sort = args[sortIdx + 1];
        cmdCheckpointList(cwd, filters, raw);
      } else if (subcommand === 'count') {
        const content = args[2] || '';
        const fileIdx = args.indexOf('--file');
        const options = {};
        if (fileIdx !== -1) options.file = args[fileIdx + 1];
        await cmdCheckpointCount(cwd, content, options, raw);
      } else if (subcommand === 'status') {
        await cmdCheckpointStatus(cwd, raw);
      } else if (subcommand === 'verify') {
        const checkpointId = args[2];
        if (!checkpointId) error('checkpoint-id required for verify command');
        await cmdCheckpointVerify(cwd, checkpointId, raw);
      } else if (subcommand === 'list-status') {
        const filters = {};
        const agentIdx = args.indexOf('--agent-id');
        const threadIdx = args.indexOf('--thread-id');
        const statusIdx = args.indexOf('--status');
        if (agentIdx !== -1) filters.agent_id = args[agentIdx + 1];
        if (threadIdx !== -1) filters.thread_id = args[threadIdx + 1];
        if (statusIdx !== -1) filters.status = args[statusIdx + 1];
        await cmdCheckpointListWithStatus(cwd, filters, raw);
      } else if (subcommand === 'repair') {
        const checkpointId = args[2];
        if (!checkpointId) error('checkpoint-id required for repair command');
        await cmdCheckpointRepair(cwd, checkpointId, raw);
      } else if (subcommand === 'compact') {
        const compactSubcommand = args[2];
        if (compactSubcommand === 'thread') {
          const threadId = args[3];
          if (!threadId) error('thread-id required for compact thread command');
          const thresholdIdx = args.indexOf('--threshold');
          const keepIdx = args.indexOf('--keep');
          const options = {};
          if (thresholdIdx !== -1) options.threshold = parseInt(args[thresholdIdx + 1], 10);
          if (keepIdx !== -1) options.keepRecent = parseInt(args[keepIdx + 1], 10);
          await cmdCheckpointCompactThread(cwd, threadId, options, raw);
        } else if (compactSubcommand === 'before') {
          const dateStr = args[3];
          if (!dateStr) error('date required for compact before command');
          const threadIdx = args.indexOf('--thread');
          const dryRunIdx = args.indexOf('--dry-run');
          const options = {};
          if (threadIdx !== -1) options.threadId = args[threadIdx + 1];
          if (dryRunIdx !== -1) options.dryRun = true;
          await cmdCheckpointCompactBefore(cwd, dateStr, options, raw);
        } else if (compactSubcommand === 'status') {
          const threadId = args[3];
          if (!threadId) error('thread-id required for compact status command');
          const thresholdIdx = args.indexOf('--threshold');
          const threshold = thresholdIdx !== -1 ? parseInt(args[thresholdIdx + 1], 10) : 10;
          await cmdCheckpointCompactStatus(cwd, threadId, threshold, raw);
        } else if (compactSubcommand === 'list-summaries') {
          await cmdCheckpointListSummaries(cwd, raw);
        } else {
          error('Unknown compact subcommand. Available: thread, before, status, list-summaries');
        }
      } else if (subcommand === 'rollback') {
        const checkpointId = args[2];
        if (!checkpointId) error('checkpoint-id required for rollback command');
        const dryRunIdx = args.indexOf('--dry-run');
        const forceIdx = args.indexOf('--force');
        const noBranchIdx = args.indexOf('--no-branch');
        await cmdCheckpointRollback(cwd, checkpointId, {
          dryRun: dryRunIdx !== -1,
          force: forceIdx !== -1,
          createBranch: noBranchIdx === -1
        }, raw);
      } else if (subcommand === 'return') {
        const deleteBranchIdx = args.indexOf('--delete-branch');
        await cmdCheckpointReturn(cwd, {
          deleteBranch: deleteBranchIdx !== -1
        }, raw);
      } else if (subcommand === 'history') {
        const checkpointId = args[2];
        if (!checkpointId) error('checkpoint-id required for history command');
        await cmdCheckpointHistory(cwd, checkpointId, raw);
      } else if (subcommand === 'timeline') {
        const threadId = args[2];
        if (!threadId) error('thread-id required for timeline command');
        await cmdCheckpointTimeline(cwd, threadId, raw);
      } else {
        error('Unknown checkpoint subcommand. Available: init, save, write-for-agent, load, list, list-status, count, status, verify, repair, compact, rollback, return, history, timeline');
      }
      break;
    }

    case 'websearch': {
      const query = args[1];
      const limitIdx = args.indexOf('--limit');
      const freshnessIdx = args.indexOf('--freshness');
      await cmdWebsearch(query, {
        limit: limitIdx !== -1 ? parseInt(args[limitIdx + 1], 10) : 10,
        freshness: freshnessIdx !== -1 ? args[freshnessIdx + 1] : null,
      }, raw);
      break;
    }

    case 'handoff': {
      const subcommand = args[1];
      if (subcommand === 'generate') {
        const checkpointId = args[2];
        const agentType = args[3];
        if (!checkpointId) error('checkpoint-id required');
        if (!agentType) error('agent-type required');

        // Parse optional flags
        const reasonIdx = args.indexOf('--reason');
        const nextAgentIdx = args.indexOf('--next-agent');
        const workSummaryIdx = args.indexOf('--work-summary');

        const options = {};
        if (reasonIdx !== -1) options.reason = args[reasonIdx + 1];
        if (nextAgentIdx !== -1) options.nextAgent = args[nextAgentIdx + 1];
        if (workSummaryIdx !== -1) options.workSummary = args[workSummaryIdx + 1];

        await cmdHandoffGenerate(cwd, checkpointId, agentType, options);
      } else {
        error('Unknown handoff subcommand. Available: generate');
      }
      break;
    }

    case 'thread': {
      const subcommand = args[1];
      if (subcommand === 'create') {
        const phaseIdx = args.indexOf('--phase');
        const nameIdx = args.indexOf('--name');
        if (phaseIdx === -1) error('--phase <number> required');
        if (nameIdx === -1) error('--name <phase-name> required');
        const phaseNumber = args[phaseIdx + 1];
        const phaseName = args[nameIdx + 1];
        cmdThreadCreate(cwd, phaseNumber, phaseName, raw);
      } else if (subcommand === 'list') {
        const phaseIdx = args.indexOf('--phase');
        const phaseNumber = phaseIdx !== -1 ? args[phaseIdx + 1] : null;
        cmdThreadList(cwd, phaseNumber, raw);
      } else if (subcommand === 'status') {
        const threadId = args[2];
        if (!threadId) error('thread-id required');
        cmdThreadStatus(cwd, threadId, raw);
      } else if (subcommand === 'checkpoints') {
        const threadId = args[2];
        if (!threadId) error('thread-id required');
        const limitIdx = args.indexOf('--limit');
        const archivedIdx = args.indexOf('--include-archived');
        const options = {
          limit: limitIdx !== -1 ? parseInt(args[limitIdx + 1], 10) : undefined,
          includeArchived: archivedIdx !== -1
        };
        cmdThreadCheckpoints(cwd, threadId, options, raw);
      } else if (subcommand === 'narrative') {
        const threadId = args[2];
        if (!threadId) error('thread-id required');
        cmdThreadNarrative(cwd, threadId, raw);
      } else {
        error('Unknown thread subcommand. Available: create, list, status, checkpoints, narrative');
      }
      break;
    }

    case 'approval': {
      const subcommand = args[1];
      if (subcommand === 'list') {
        const threadId = args[2];
        const statusIdx = args.indexOf('--status');
        const options = {
          status: statusIdx !== -1 ? args[statusIdx + 1] : undefined
        };
        cmdApprovalList(cwd, threadId, options, raw);
      } else if (subcommand === 'status') {
        const approvalId = args[2];
        if (!approvalId) error('approval-id required');
        cmdApprovalStatus(cwd, approvalId, raw);
      } else if (subcommand === 'approve') {
        const approvalId = args[2];
        if (!approvalId) error('approval-id required');
        const responseIdx = args.indexOf('--response');
        const userResponse = responseIdx !== -1 ? args[responseIdx + 1] : 'approved';
        cmdApprovalApprove(cwd, approvalId, userResponse, raw);
      } else if (subcommand === 'pending') {
        const threadIdx = args.indexOf('--thread');
        const threadId = threadIdx !== -1 ? args[threadIdx + 1] : null;
        cmdApprovalPending(cwd, threadId, raw);
      } else {
        error('Unknown approval subcommand. Available: list, status, approve, pending');
      }
      break;
    }

    case 'token': {
      const subcommand = args[1];
      if (subcommand === 'budget') {
        const threadId = args[2];
        if (!threadId) error('thread-id required');
        cmdTokenBudget(cwd, threadId, raw);
      } else if (subcommand === 'stats') {
        cmdTokenStats(cwd, raw);
      } else if (subcommand === 'auto-compact') {
        const threadId = args[2];
        if (!threadId) error('thread-id required');
        const forceIdx = args.indexOf('--force');
        const dryRunIdx = args.indexOf('--dry-run');
        const options = {
          force: forceIdx !== -1,
          dryRun: dryRunIdx !== -1
        };
        cmdTokenAutoCompact(cwd, threadId, options, raw);
      } else {
        error('Unknown token subcommand. Available: budget, stats, auto-compact');
      }
      break;
    }

    case 'orphan': {
      const subcommand = args[1];
      if (subcommand === 'detect') {
        const typeIdx = args.indexOf('--type');
        const threadIdx = args.indexOf('--thread');
        const olderThanIdx = args.indexOf('--older-than');
        const options = {};
        if (typeIdx !== -1) options.type = args[typeIdx + 1];
        if (threadIdx !== -1) options.threadId = args[threadIdx + 1];
        if (olderThanIdx !== -1) options.olderThan = parseInt(args[olderThanIdx + 1], 10);
        cmdOrphanDetect(cwd, options, raw);
      } else if (subcommand === 'stats') {
        cmdOrphanStats(cwd, raw);
      } else if (subcommand === 'cleanup') {
        const olderThanIdx = args.indexOf('--older-than');
        const markOnlyIdx = args.indexOf('--mark-only');
        const dryRunIdx = args.indexOf('--dry-run');
        const options = {};
        if (olderThanIdx !== -1) options.olderThan = parseInt(args[olderThanIdx + 1], 10);
        if (markOnlyIdx !== -1) options.markOnly = true;
        if (dryRunIdx !== -1) options.dryRun = true;
        cmdOrphanCleanup(cwd, options, raw);
      } else if (subcommand === 'adopt') {
        const checkpointId = args[2];
        const newThreadId = args[3];
        if (!checkpointId) error('checkpoint-id required');
        if (!newThreadId) error('new thread-id required');
        cmdOrphanAdopt(cwd, checkpointId, newThreadId, raw);
      } else {
        error('Unknown orphan subcommand. Available: detect, stats, cleanup, adopt');
      }
      break;
    }

    case 'migration': {
      const subcommand = args[1];
      if (subcommand === 'find') {
        cmdMigrationFind(cwd, raw);
      } else if (subcommand === 'validate') {
        const filepath = args[2];
        if (!filepath) error('filepath required');
        cmdMigrationValidate(cwd, filepath, raw);
      } else if (subcommand === 'estimate') {
        const filepath = args[2];
        if (!filepath) error('filepath required');
        cmdMigrationEstimate(cwd, filepath, raw);
      } else if (subcommand === 'migrate') {
        const filepath = args[2];
        if (!filepath) error('filepath required');
        const threadIdx = args.indexOf('--thread');
        const batchIdx = args.indexOf('--batch');
        const dryRunIdx = args.indexOf('--dry-run');
        const options = {};
        if (threadIdx !== -1) options.threadId = args[threadIdx + 1];
        if (batchIdx !== -1) options.batchSize = parseInt(args[batchIdx + 1], 10);
        if (dryRunIdx !== -1) options.dryRun = true;
        await cmdMigrationMigrate(cwd, filepath, options, raw);
      } else if (subcommand === 'auto') {
        const confirmIdx = args.indexOf('--confirm');
        const dryRunIdx = args.indexOf('--dry-run');
        const options = {};
        if (confirmIdx !== -1) options.confirm = true;
        if (dryRunIdx !== -1) options.dryRun = true;
        await cmdMigrationAuto(cwd, options, raw);
      } else {
        error('Unknown migration subcommand. Available: find, validate, estimate, migrate, auto');
      }
      break;
    }

    case 'graph': {
      const subcommand = args[1];
      if (subcommand === 'status') {
        cmdGraphStatus(cwd, raw);
      } else if (subcommand === 'seeds') {
        const filesIdx = args.indexOf('--files');
        if (filesIdx === -1) error('--files required');
        const filesStr = args[filesIdx + 1];
        if (!filesStr) error('file paths required after --files');
        const entryPointsIdx = args.indexOf('--entry-points');
        const phaseIdx = args.indexOf('--phase');
        const planIdx = args.indexOf('--plan');
        const workContext = {
          files_modified: filesStr.split(',').map(f => f.trim()),
          entry_points: entryPointsIdx !== -1 ? args[entryPointsIdx + 1].split(',').map(s => s.trim()) : [],
          phase: phaseIdx !== -1 ? args[phaseIdx + 1] : null,
          plan: planIdx !== -1 ? args[planIdx + 1] : null
        };
        await cmdGraphCaptureSeeds(cwd, workContext, raw);
      } else if (subcommand === 'boundary') {
        const checkpointId = args[2];
        if (!checkpointId) error('checkpoint_id required');
        await cmdGraphBoundary(cwd, checkpointId, raw);
      } else if (subcommand === 'drift') {
        const checkpointId = args[2];
        if (!checkpointId) error('checkpoint_id required');
        await cmdGraphDrift(cwd, checkpointId, raw);
      } else if (subcommand === 'find-dependents') {
        const filesStr = args[2];
        if (!filesStr) error('file paths required');
        const files = filesStr.split(',').map(f => f.trim());
        await cmdGraphFindDependents(cwd, files, raw);
      } else if (subcommand === 'reachable') {
        const symbol = args[2];
        if (!symbol) error('symbol name required');
        const depthIdx = args.indexOf('--depth');
        const depth = depthIdx !== -1 ? parseInt(args[depthIdx + 1], 10) : 3;
        await cmdGraphReachable(cwd, symbol, depth, raw);
      } else if (subcommand === 'symbols') {
        const filepath = args[2];
        if (!filepath) error('file path required');
        await cmdGraphSymbols(cwd, filepath, raw);
      } else if (subcommand === 'usages') {
        const symbol = args[2];
        if (!symbol) error('symbol name required');
        const fileIdx = args.indexOf('--file');
        const filepath = fileIdx !== -1 ? args[fileIdx + 1] : null;
        await cmdGraphUsages(cwd, symbol, filepath, raw);
      } else {
        error('Unknown graph subcommand. Available: status, seeds, boundary, drift, find-dependents, reachable, symbols, usages');
      }
      break;
    }

    case 'smart': {
      const subcommand = args[1];
      const dbIdx = args.indexOf('--db');
      const dbName = dbIdx !== -1 ? args[dbIdx + 1] : null;
      
      if (subcommand === 'status') {
        await cmdSmartStatus(cwd, raw);
      } else if (subcommand === 'index') {
        await cmdSmartIndex(cwd, dbName, raw);
      } else if (subcommand === 'find') {
        const query = args[2];
        if (!query) error('query required');
        await cmdSmartFind(cwd, query, dbName, raw);
      } else if (subcommand === 'refs') {
        const symbol = args[2];
        if (!symbol) error('symbol name required');
        await cmdSmartRefs(cwd, symbol, dbName, raw);
      } else if (subcommand === 'impact') {
        const symbol = args[2];
        if (!symbol) error('symbol name required');
        const depthIdx = args.indexOf('--depth');
        const depth = depthIdx !== -1 ? parseInt(args[depthIdx + 1], 10) : 2;
        await cmdSmartImpact(cwd, symbol, dbName, depth, raw);
      } else if (subcommand === 'resume') {
        const checkpointId = args[2];
        if (!checkpointId) error('checkpoint_id required');
        await cmdSmartResume(cwd, checkpointId, dbName, raw);
      } else if (subcommand === 'context') {
        const checkpointId = args[2];
        if (!checkpointId) error('checkpoint_id required');
        await cmdSmartContext(cwd, checkpointId, dbName, raw);
      } else {
        error('Unknown smart subcommand. Available: status, index, find, refs, impact, resume, context');
      }
      break;
    }

    default:
      error(`Unknown command: ${command}`);
  }
}

main();
