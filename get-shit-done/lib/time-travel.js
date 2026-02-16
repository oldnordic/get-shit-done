/**
 * Time Travel Module for GSD Agent Checkpoint System
 *
 * Provides checkpoint rollback and time travel functionality for debugging
 * and exploration. Enables users to rollback to any historical checkpoint state,
 * restoring git commits and files as they existed when the checkpoint was written.
 *
 * Key features:
 * - getCurrentGitState(): Get current branch and commit
 * - createRollbackBranch(): Create backup branch before rollback
 * - restoreGitState(): Reset HEAD to target commit
 * - restoreCheckpointState(): Restore full checkpoint state
 * - rollbackToCheckpoint(): Perform complete rollback workflow
 * - getCheckpointHistory(): Get timeline with ancestors and descendants
 * - returnFromRollback(): Restore original branch after exploration
 *
 * @module get-shit-done/lib/time-travel
 */

const { execSync } = require('child_process');
const { randomUUID } = require('crypto');
const { loadCheckpoint } = require('./checkpoint-loader');
const stateVerifier = require('./state-verifier');
const { writeCheckpoint } = require('./checkpoint-writer');

/**
 * Rollback branch prefix for time travel exploration
 */
const ROLLBACK_BRANCH_PREFIX = 'gsd/rollback/';

/**
 * Original branch backup name for safe rollback
 */
const ORIGINAL_BRANCH_BACKUP = 'gsd/rollback/original-backup';

/**
 * Execute a git command using execSync pattern from state-verifier
 *
 * @param {string} cwd - Working directory for git command
 * @param {Array<string>} args - Git command arguments
 * @returns {{exitCode: number, stdout: string, stderr: string}} Command result
 * @internal
 */
function execGit(cwd, args) {
  try {
    const escaped = args.map((a) => {
      if (/^[a-zA-Z0-9._\-/=:@]+$/.test(a)) return a;
      return "'" + a.replace(/'/g, "'\\''") + "'";
    });
    const stdout = execSync('git ' + escaped.join(' '), {
      cwd,
      stdio: 'pipe',
      encoding: 'utf-8'
    });
    return { exitCode: 0, stdout: stdout.trim(), stderr: '' };
  } catch (err) {
    return {
      exitCode: err.status ?? 1,
      stdout: (err.stdout ?? '').toString().trim(),
      stderr: (err.stderr ?? '').toString().trim()
    };
  }
}

/**
 * Get current git repository state
 *
 * Returns current commit hash, branch name, and whether there are uncommitted changes.
 * Throws if not in a git repository.
 *
 * @param {string} cwd - Current working directory
 * @returns {{commit_hash: string, branch: string, has_changes: boolean}} Git state
 * @throws {Error} If not in a git repository
 *
 * @example
 * const state = getCurrentGitState(process.cwd());
 * console.log(`Branch: ${state.branch}, Commit: ${state.commit_hash.slice(0, 8)}`);
 */
function getCurrentGitState(cwd) {
  // Get current commit hash
  const commitResult = execGit(cwd, ['rev-parse', 'HEAD']);
  if (commitResult.exitCode !== 0) {
    throw new Error(`Failed to get git commit hash: ${commitResult.stderr}`);
  }

  // Get current branch name
  const branchResult = execGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (branchResult.exitCode !== 0) {
    throw new Error(`Failed to get git branch: ${branchResult.stderr}`);
  }

  // Check for uncommitted changes
  const statusResult = execGit(cwd, ['status', '--porcelain']);
  const hasChanges = statusResult.stdout !== '';

  return {
    commit_hash: commitResult.stdout,
    branch: branchResult.stdout,
    has_changes: hasChanges
  };
}

/**
 * Create a rollback branch for safe exploration
 *
 * Creates a new branch from current HEAD with a name based on the checkpoint ID.
 * This preserves the current state before making any changes.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID for branch naming
 * @returns {{branch_name: string, previous_branch: string, commit_hash: string}} Branch info
 * @throws {Error} If git branch creation fails
 *
 * @example
 * const { branch_name, previous_branch } = createRollbackBranch(process.cwd(), checkpointId);
 * console.log(`Created branch: ${branch_name}`);
 */
function createRollbackBranch(cwd, checkpointId) {
  const currentState = getCurrentGitState(cwd);
  const branchName = ROLLBACK_BRANCH_PREFIX + checkpointId.slice(0, 8);

  // Check if branch already exists
  const checkResult = execGit(cwd, ['rev-parse', '--verify', branchName]);
  if (checkResult.exitCode === 0) {
    // Branch exists, delete it first
    const deleteResult = execGit(cwd, ['branch', '-D', branchName]);
    if (deleteResult.exitCode !== 0) {
      throw new Error(`Failed to delete existing rollback branch: ${deleteResult.stderr}`);
    }
  }

  // Create new branch from current HEAD
  const createResult = execGit(cwd, ['checkout', '-b', branchName]);
  if (createResult.exitCode !== 0) {
    throw new Error(`Failed to create rollback branch: ${createResult.stderr}`);
  }

  return {
    branch_name: branchName,
    previous_branch: currentState.branch,
    commit_hash: currentState.commit_hash
  };
}

/**
 * Restore git state to a target commit
 *
 * Resets HEAD to the target commit using git reset --hard.
 * Optionally creates a backup branch before reset.
 *
 * @param {string} cwd - Current working directory
 * @param {string} targetCommitHash - Full SHA-256 commit hash to restore
 * @param {Object} options - Restore options
 * @param {boolean} [options.createBranch=true] - Whether to create backup branch
 * @param {boolean} [options.force=false] - Force reset even with uncommitted changes
 * @returns {{previous_commit: string, current_commit: string, branch_created: boolean}} Restore result
 * @throws {Error} If git operations fail
 *
 * @example
 * const result = restoreGitState(process.cwd(), 'abc123...', { createBranch: true });
 * console.log(`Restored from ${result.previous_commit.slice(0, 8)} to ${result.current_commit.slice(0, 8)}`);
 */
function restoreGitState(cwd, targetCommitHash, options = {}) {
  const createBranch = options.createBranch !== false;
  const force = options.force === true;

  const currentState = getCurrentGitState(cwd);
  let branchCreated = false;

  // Verify target commit exists
  const verifyResult = execGit(cwd, ['rev-parse', '--verify', targetCommitHash]);
  if (verifyResult.exitCode !== 0) {
    throw new Error(`Target commit does not exist: ${targetCommitHash}`);
  }

  // Warn if there are uncommitted changes
  if (currentState.has_changes && !force) {
    throw new Error(
      'Working tree has uncommitted changes. Commit or stash changes first, ' +
      'or use --force option to proceed (changes will be lost)'
    );
  }

  // Create backup branch if requested
  if (createBranch) {
    try {
      const backupBranch = ORIGINAL_BRANCH_BACKUP + '-' + Date.now();
      const backupResult = execGit(cwd, ['checkout', '-b', backupBranch]);
      if (backupResult.exitCode === 0) {
        branchCreated = true;
      }
    } catch (err) {
      // Backup branch creation is not critical, continue
    }
  }

  // Reset to target commit
  const resetResult = execGit(cwd, ['reset', '--hard', targetCommitHash]);
  if (resetResult.exitCode !== 0) {
    throw new Error(`Failed to reset to target commit: ${resetResult.stderr}`);
  }

  // Verify HEAD matches target
  const newHeadResult = execGit(cwd, ['rev-parse', 'HEAD']);
  if (newHeadResult.exitCode !== 0 || newHeadResult.stdout !== targetCommitHash) {
    throw new Error(
      `Git reset verification failed: expected ${targetCommitHash.slice(0, 8)}, ` +
      `got ${newHeadResult.stdout?.slice(0, 8) || 'unknown'}`
    );
  }

  return {
    previous_commit: currentState.commit_hash,
    current_commit: targetCommitHash,
    branch_created: branchCreated
  };
}

/**
 * Restore checkpoint state from checkpoint data
 *
 * Loads a checkpoint and restores git state to the checkpoint's commit hash.
 * Optionally verifies file state and restores files if needed.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID to restore
 * @param {Object} options - Restore options
 * @param {boolean} [options.skipGit=false] - Skip git state restoration
 * @param {boolean} [options.createBranch=true] - Create backup branch before restore
 * @param {boolean} [options.verify=true] - Verify checkpoint state
 * @returns {Promise<{restored: boolean, checkpoint_id: string, commit_hash: string|null, files_verified: number}>} Restore result
 * @throws {Error} If checkpoint not found or restore fails
 *
 * @example
 * const result = await restoreCheckpointState(process.cwd(), checkpointId);
 * console.log(`Restored to commit ${result.commit_hash?.slice(0, 8)}`);
 */
async function restoreCheckpointState(cwd, checkpointId, options = {}) {
  const skipGit = options.skipGit === true;
  const createBranch = options.createBranch !== false;
  const verify = options.verify !== false;

  // Load checkpoint with verification
  const checkpoint = await loadCheckpoint(cwd, checkpointId, { verify });

  let commitHash = null;
  let filesVerified = 0;

  // Restore git state if checkpoint has self_check.git
  if (checkpoint.self_check && checkpoint.self_check.git && !skipGit) {
    const targetCommit = checkpoint.self_check.git.commit_hash;

    if (targetCommit) {
      await restoreGitState(cwd, targetCommit, { createBranch });
      commitHash = targetCommit;
    }
  }

  // Verify file state if checkpoint has self_check.files
  if (checkpoint.self_check && checkpoint.self_check.files) {
    const fileClaims = checkpoint.self_check.files;

    if (options.force) {
      // In force mode, attempt to restore files from git if possible
      for (const claim of fileClaims) {
        if (!claim.exists) continue;

        try {
          // Verify file claim
          await stateVerifier.verifyFileClaim(cwd, claim);
          filesVerified++;
        } catch (err) {
          // File doesn't match, try to restore from git
          try {
            const relativePath = claim.path.replace(cwd + '/', '').replace(/^\/+/, '');
            execGit(cwd, ['checkout', commitHash || 'HEAD', '--', relativePath]);
            filesVerified++;
          } catch (gitErr) {
            // File couldn't be restored
          }
        }
      }
    } else {
      // In normal mode, just verify
      for (const claim of fileClaims) {
        try {
          await stateVerifier.verifyFileClaim(cwd, claim);
          filesVerified++;
        } catch (err) {
          // Verification failed for this file
        }
      }
    }
  }

  return {
    restored: true,
    checkpoint_id: checkpointId,
    commit_hash: commitHash,
    files_verified: filesVerified
  };
}

/**
 * Rollback to a checkpoint with full state restoration
 *
 * Creates a rollback branch, restores git state to the checkpoint's commit,
 * verifies restoration, and optionally creates a rollback checkpoint.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID to rollback to
 * @param {Object} options - Rollback options
 * @param {boolean} [options.dryRun=false] - Preview changes without applying
 * @param {boolean} [options.force=false] - Force restore even with uncommitted changes
 * @param {boolean} [options.createBranch=true] - Create rollback branch
 * @param {boolean} [options.createCheckpoint=true] - Create rollback checkpoint
 * @returns {Promise<Object>} Rollback result with details
 * @throws {Error} If rollback fails
 *
 * @example
 * const result = await rollbackToCheckpoint(process.cwd(), checkpointId);
 * console.log(`Rolled back to ${result.checkpoint_id}`);
 * console.log(`Rollback branch: ${result.rollback_branch}`);
 */
async function rollbackToCheckpoint(cwd, checkpointId, options = {}) {
  const dryRun = options.dryRun === true;
  const force = options.force === true;
  const createBranch = options.createBranch !== false;
  const createCheckpoint = options.createCheckpoint !== false;

  // Get current state for preview/reporting
  const previousState = getCurrentGitState(cwd);

  // Load target checkpoint for preview
  const targetCheckpoint = await loadCheckpoint(cwd, checkpointId, { verify: false });

  if (dryRun) {
    // Preview mode - return what would happen
    const targetCommit = targetCheckpoint.self_check?.git?.commit_hash || 'unknown';

    return {
      dry_run: true,
      checkpoint_id: checkpointId,
      previous_commit: previousState.commit_hash,
      previous_branch: previousState.branch,
      target_commit: targetCommit,
      has_uncommitted_changes: previousState.has_changes,
      would_create_branch: createBranch,
      would_create_checkpoint: createCheckpoint,
      rollback_branch: createBranch ? ROLLBACK_BRANCH_PREFIX + checkpointId.slice(0, 8) : null
    };
  }

  // Create rollback branch
  let rollbackBranch = null;
  if (createBranch) {
    const branchInfo = createRollbackBranch(cwd, checkpointId);
    rollbackBranch = branchInfo.branch_name;
  }

  // Restore checkpoint state
  const restoreResult = await restoreCheckpointState(cwd, checkpointId, {
    skipGit: false,
    createBranch: false, // Already created rollback branch
    verify: true,
    force
  });

  // Verify restoration using state-verifier
  const currentState = getCurrentGitState(cwd);

  // Create rollback checkpoint if requested
  let rollbackCheckpointId = null;
  if (createCheckpoint) {
    try {
      const agentId = randomUUID();
      const rollbackCheckpoint = await writeCheckpoint(cwd, {
        agent_id: agentId,
        agent_type: 'gsd-executor',
        phase: targetCheckpoint.phase || null,
        plan: targetCheckpoint.plan || null,
        work_summary: `Rollback to checkpoint ${checkpointId.slice(0, 8)}`,
        pending_tasks: targetCheckpoint.pending_tasks || [],
        context_for_resume: {
          rolled_back_to: checkpointId,
          previous_commit: previousState.commit_hash,
          previous_branch: previousState.branch,
          original_context: targetCheckpoint.context_for_resume || {}
        },
        decisions_made: targetCheckpoint.decisions_made || null,
        files_modified: targetCheckpoint.files_modified || null,
        thread_id: targetCheckpoint.thread_id || null,
        parent_checkpoint_id: checkpointId,
        // Time travel metadata
        rolled_back_from: checkpointId,
        rollback_branch: rollbackBranch,
        restored_at: new Date().toISOString()
      });

      rollbackCheckpointId = rollbackCheckpoint.checkpoint_id;
    } catch (err) {
      // Checkpoint creation is not critical for rollback success
      console.error(`[time-travel] Failed to create rollback checkpoint: ${err.message}`);
    }
  }

  return {
    checkpoint_id: checkpointId,
    previous_commit: previousState.commit_hash,
    previous_branch: previousState.branch,
    current_commit: currentState.commit_hash,
    current_branch: currentState.branch,
    rollback_branch: rollbackBranch,
    rollback_checkpoint_id: rollbackCheckpointId,
    files_restored: restoreResult.files_verified
  };
}

/**
 * Get checkpoint history with ancestors and descendants
 *
 * Builds a full timeline showing the checkpoint's relationship to other
 * checkpoints in its thread.
 *
 * @param {string} cwd - Current working directory
 * @param {string} checkpointId - Checkpoint UUID
 * @returns {Promise<Array<Object>>} Timeline array with relationship field
 * @throws {Error} If checkpoint not found
 *
 * @example
 * const history = await getCheckpointHistory(process.cwd(), checkpointId);
 * history.forEach(item => {
 *   console.log(`[${item.relationship}] ${item.checkpoint_id.slice(0, 8)}: ${item.work_summary}`);
 * });
 */
async function getCheckpointHistory(cwd, checkpointId) {
  const { getCheckpointWithContext } = require('./checkpoint-loader');
  const context = await getCheckpointWithContext(cwd, checkpointId);

  const timeline = [];

  // Add ancestors (oldest to newest)
  for (const ancestor of context.ancestors) {
    timeline.push({
      checkpoint_id: ancestor.checkpoint_id,
      checkpointed_at: ancestor.checkpointed_at,
      work_summary: ancestor.work_summary,
      commit_hash: ancestor.commit_hash || null,
      relationship: 'ancestor'
    });
  }

  // Add target checkpoint
  timeline.push({
    checkpoint_id: context.checkpoint.checkpoint_id,
    checkpointed_at: context.checkpoint.checkpointed_at,
    work_summary: context.checkpoint.work_summary,
    commit_hash: context.checkpoint.commit_hash || null,
    relationship: 'target'
  });

  // Add descendants (oldest to newest)
  for (const descendant of context.descendants) {
    timeline.push({
      checkpoint_id: descendant.checkpoint_id,
      checkpointed_at: descendant.checkpointed_at,
      work_summary: descendant.work_summary,
      commit_hash: descendant.commit_hash || null,
      relationship: 'descendant'
    });
  }

  return timeline;
}

/**
 * Return from rollback to original state
 *
 * Switches back to the original branch and optionally deletes the rollback branch.
 *
 * @param {string} cwd - Current working directory
 * @param {string} rollbackBranch - Name of the rollback branch to return from
 * @param {Object} options - Return options
 * @param {boolean} [options.deleteBranch=false] - Delete rollback branch after returning
 * @returns {{previous_branch: string, current_branch: string, branch_deleted: boolean}} Return result
 * @throws {Error} If git operations fail
 *
 * @example
 * const result = returnFromRollback(process.cwd(), 'gsd/rollback/abc123de', { deleteBranch: true });
 * console.log(`Returned to ${result.current_branch}`);
 */
function returnFromRollback(cwd, rollbackBranch, options = {}) {
  const deleteBranch = options.deleteBranch === true;

  const currentState = getCurrentGitState(cwd);

  // Find original branch by removing rollback prefix
  let targetBranch = null;

  if (rollbackBranch.startsWith(ROLLBACK_BRANCH_PREFIX)) {
    // Try to find a branch that doesn't start with gsd/
    const branchesResult = execGit(cwd, ['branch', '--format', '%(refname:short)']);
    if (branchesResult.exitCode === 0) {
      const branches = branchesResult.stdout.split('\n').filter(b => b && !b.startsWith('gsd/'));
      if (branches.length > 0) {
        targetBranch = branches[0]; // Use the first non-gsd branch
      }
    }
  }

  // Default to 'main' if no branch found
  if (!targetBranch) {
    targetBranch = 'main';
  }

  // Switch to original branch
  const checkoutResult = execGit(cwd, ['checkout', targetBranch]);
  if (checkoutResult.exitCode !== 0) {
    throw new Error(`Failed to return to branch ${targetBranch}: ${checkoutResult.stderr}`);
  }

  let branchDeleted = false;

  // Delete rollback branch if requested
  if (deleteBranch) {
    const deleteResult = execGit(cwd, ['branch', '-D', rollbackBranch]);
    if (deleteResult.exitCode === 0) {
      branchDeleted = true;
    }
  }

  return {
    previous_branch: currentState.branch,
    current_branch: targetBranch,
    branch_deleted: branchDeleted
  };
}

module.exports = {
  // Constants
  ROLLBACK_BRANCH_PREFIX,
  ORIGINAL_BRANCH_BACKUP,

  // State functions
  getCurrentGitState,
  createRollbackBranch,
  restoreGitState,
  restoreCheckpointState,

  // Rollback functions
  rollbackToCheckpoint,
  getCheckpointHistory,
  returnFromRollback
};
