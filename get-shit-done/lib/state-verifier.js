/**
 * State Verification Module for GSD Agent Checkpoint System
 *
 * Provides file and git state verification to ensure checkpoint claims
 * accurately reflect filesystem and repository reality. Prevents state drift
 * corruption by verifying claims before database write and on load.
 *
 * Key features:
 * - hashFile(): Streaming SHA-256 hash calculation
 * - hashFilePartial(): Optimized hashing for large files (>10MB)
 * - captureFileMetadata(): Capture file state (hash, size, mtime, mode)
 * - verifyFileClaim(): Verify single file claim against reality
 * - verifyFileClaims(): Parallel verification of multiple files
 * - captureGitState(): Capture git repository state
 * - verifyGitState(): Verify git claims against repository
 *
 * @module get-shit-done/lib/state-verifier
 */

const { createHash } = require('crypto');
const { createReadStream, promises: fs } = require('fs');
const { execSync } = require('child_process');

/**
 * Large file threshold for partial hashing (10MB)
 * Files larger than this use partial hashing (first/last 1MB)
 */
const LARGE_FILE_THRESHOLD = 10 * 1024 * 1024;

/**
 * Chunk size for partial hashing (1MB)
 */
const CHUNK_SIZE = 1024 * 1024;

/**
 * Millisecond tolerance for mtime comparisons
 * Accounts for cross-platform filesystem precision differences
 */
const MTIME_TOLERANCE = 1;

/**
 * Custom error class for verification failures
 * Includes expected vs actual values for diagnostic messages
 */
class VerificationError extends Error {
  /**
   * Create a verification error
   * @param {string} message - Error message
   * @param {Object} details - Verification details
   * @param {*} details.expected - Expected value
   * @param {*} details.actual - Actual value
   * @param {string} details.path - File or git path being verified
   */
  constructor(message, details = {}) {
    super(message);
    this.name = 'VerificationError';
    this.expected = details.expected;
    this.actual = details.actual;
    this.path = details.path;
  }

  /**
   * Format error as diagnostic string
   * @returns {string} Formatted error with expected/actual values
   */
  toString() {
    let msg = this.message;
    if (this.path) {
      msg += `\n  Path: ${this.path}`;
    }
    if (this.expected !== undefined) {
      msg += `\n  Expected: ${JSON.stringify(this.expected)}`;
    }
    if (this.actual !== undefined) {
      msg += `\n  Actual: ${JSON.stringify(this.actual)}`;
    }
    return msg;
  }
}

/**
 * Calculate SHA-256 hash of a file using streaming
 *
 * Uses fs.createReadStream with crypto.createHash for memory-efficient
 * hashing of files of any size.
 *
 * @param {string} filepath - Absolute path to file
 * @returns {Promise<string>} Hex digest of SHA-256 hash
 * @throws {Error} If file cannot be read
 *
 * @example
 * const hash = await hashFile('/path/to/file.txt');
 * console.log(hash); // 'a1b2c3d4...'
 */
async function hashFile(filepath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filepath, { highWaterMark: CHUNK_SIZE });

    stream.on('data', (chunk) => {
      hash.update(chunk);
    });

    stream.on('end', () => {
      resolve(hash.digest('hex'));
    });

    stream.on('error', (err) => {
      reject(new Error(`Failed to hash file ${filepath}: ${err.message}`));
    });
  });
}

/**
 * Calculate partial hash for large files
 *
 * For files smaller than LARGE_FILE_THRESHOLD, returns full hash.
 * For larger files, hashes first CHUNK_SIZE and last CHUNK_SIZE bytes
 * for efficiency while maintaining strong verification.
 *
 * @param {string} filepath - Absolute path to file
 * @param {import('fs').Stats} stats - File stats from fs.stat
 * @returns {Promise<string>} Hex digest of SHA-256 hash (full or partial)
 * @throws {Error} If file cannot be read
 *
 * @example
 * const stats = await fs.stat('/path/to/large.dat');
 * const hash = await hashFilePartial('/path/to/large.dat', stats);
 */
async function hashFilePartial(filepath, stats) {
  if (stats.size <= LARGE_FILE_THRESHOLD) {
    return hashFile(filepath);
  }

  // For large files, hash first and last CHUNK_SIZE bytes
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filepath, { highWaterMark: CHUNK_SIZE });
    let bytesHashed = 0;
    const fileSize = stats.size;

    stream.on('data', (chunk) => {
      if (bytesHashed < CHUNK_SIZE) {
        // Hash first MB
        const bytesToHash = Math.min(CHUNK_SIZE - bytesHashed, chunk.length);
        hash.update(chunk.slice(0, bytesToHash));
        bytesHashed += bytesToHash;
      } else if (stream.bytesRead > fileSize - CHUNK_SIZE) {
        // Hash last MB (everything from here to end)
        hash.update(chunk);
      }
    });

    stream.on('end', () => {
      resolve(hash.digest('hex'));
    });

    stream.on('error', (err) => {
      reject(new Error(`Failed to hash file ${filepath}: ${err.message}`));
    });
  });
}

/**
 * Capture file metadata for verification
 *
 * Resolves filepath relative to cwd if needed, captures size, mtime,
 * mode, and calculates hash. Returns null for non-existent files.
 *
 * @param {string} cwd - Current working directory
 * @param {string} filepath - File path (absolute or relative to cwd)
 * @returns {Promise<Object|null>} File metadata or null if not exists
 * @throws {Error} If stat operation fails (except ENOENT)
 *
 * @example
 * const metadata = await captureFileMetadata(process.cwd(), './src/file.js');
 * console.log(metadata);
 * // { path: '/absolute/path/src/file.js', exists: true, hash: '...', size: 1234, mtime: 1705420800000, mode: 33188 }
 */
async function captureFileMetadata(cwd, filepath) {
  // Resolve to absolute path
  const absolutePath = require('path').resolve(cwd, filepath);

  try {
    const stats = await fs.stat(absolutePath);
    const hash = await hashFilePartial(absolutePath, stats);

    return {
      path: absolutePath,
      exists: true,
      hash,
      size: stats.size,
      mtime: stats.mtimeMs,
      mode: stats.mode
    };
  } catch (err) {
    if (err.code === 'ENOENT') {
      return {
        path: absolutePath,
        exists: false,
        hash: null,
        size: null,
        mtime: null,
        mode: null
      };
    }
    throw new Error(`Failed to stat file ${absolutePath}: ${err.message}`);
  }
}

/**
 * Verify a single file claim against filesystem reality
 *
 * Compares expected hash, size, and mtime against actual file state.
 * Throws VerificationError with details on mismatch.
 *
 * @param {string} cwd - Current working directory
 * @param {Object} claim - File claim to verify
 * @param {string} claim.path - File path (absolute or relative)
 * @param {string} [claim.hash] - Expected SHA-256 hash
 * @param {number} [claim.size] - Expected file size
 * @param {number} [claim.mtime] - Expected modification time (ms)
 * @returns {Promise<Object>} Actual file metadata on match
 * @throws {VerificationError} If claim doesn't match reality
 *
 * @example
 * const actual = await verifyFileClaim(process.cwd(), {
 *   path: './src/file.js',
 *   hash: 'abc123...',
 *   size: 1234,
 *   mtime: 1705420800000
 * });
 */
async function verifyFileClaim(cwd, claim) {
  const actual = await captureFileMetadata(cwd, claim.path);

  // Check existence
  if (!actual.exists) {
    throw new VerificationError(`File does not exist: ${claim.path}`, {
      path: claim.path,
      expected: { exists: true },
      actual: { exists: false }
    });
  }

  // Check hash if provided
  if (claim.hash && actual.hash !== claim.hash) {
    throw new VerificationError(`Hash mismatch for ${claim.path}`, {
      path: claim.path,
      expected: { hash: claim.hash },
      actual: { hash: actual.hash }
    });
  }

  // Check size if provided
  if (claim.size !== undefined && actual.size !== claim.size) {
    throw new VerificationError(`Size mismatch for ${claim.path}`, {
      path: claim.path,
      expected: { size: claim.size },
      actual: { size: actual.size }
    });
  }

  // Check mtime with tolerance if provided
  if (claim.mtime !== undefined) {
    const mtimeDiff = Math.abs(actual.mtime - claim.mtime);
    if (mtimeDiff > MTIME_TOLERANCE) {
      throw new VerificationError(`mtime mismatch for ${claim.path}`, {
        path: claim.path,
        expected: { mtime: claim.mtime },
        actual: { mtime: actual.mtime }
      });
    }
  }

  return actual;
}

/**
 * Verify multiple file claims in parallel
 *
 * Uses Promise.allSettled for parallel verification, allowing all
 * files to be checked even if some fail. Throws aggregate error
 * if any verifications fail.
 *
 * @param {string} cwd - Current working directory
 * @param {Array<Object>} filePaths - Array of file claim objects
 * @returns {Promise<Array<Object>>} Array of verified file metadata
 * @throws {VerificationError} If any claims fail verification
 *
 * @example
 * const verified = await verifyFileClaims(process.cwd(), [
 *   { path: './src/file1.js', hash: 'abc123...', size: 1234 },
 *   { path: './src/file2.js', hash: 'def456...', size: 5678 }
 * ]);
 */
async function verifyFileClaims(cwd, filePaths) {
  if (!filePaths || filePaths.length === 0) {
    return [];
  }

  const results = await Promise.allSettled(
    filePaths.map((claim) => verifyFileClaim(cwd, claim))
  );

  const failures = results.filter((r) => r.status === 'rejected');
  const successes = results.filter((r) => r.status === 'fulfilled');

  if (failures.length > 0) {
    const errorMessages = failures.map((f) => f.reason.toString());
    throw new VerificationError(
      `File verification failed: ${failures.length} of ${filePaths.length} file(s) failed\n` +
        errorMessages.join('\n')
    );
  }

  return successes.map((s) => s.value);
}

/**
 * Execute a git command using execSync pattern from gsd-tools.js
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
 * Capture current git repository state
 *
 * Captures commit hash, branch, HEAD position, working tree status,
 * and staged files for verification snapshot.
 *
 * @param {string} cwd - Current working directory (git repository root)
 * @returns {Promise<Object>} Git state object
 * @throws {Error} If not in a git repository or git commands fail
 *
 * @example
 * const gitState = await captureGitState(process.cwd());
 * console.log(gitState);
 * // { commit_hash: 'abc123...', branch: 'main', HEAD_at_write: 'abc123...', working_tree_clean: true, staged_files: [] }
 */
async function captureGitState(cwd) {
  // Get current commit hash
  const commitResult = execGit(cwd, ['rev-parse', 'HEAD']);
  if (commitResult.exitCode !== 0) {
    throw new Error(`Failed to get git commit hash: ${commitResult.stderr}`);
  }
  const commitHash = commitResult.stdout;

  // Get current branch name
  const branchResult = execGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']);
  if (branchResult.exitCode !== 0) {
    throw new Error(`Failed to get git branch: ${branchResult.stderr}`);
  }
  const branch = branchResult.stdout;

  // Check working tree status
  const statusResult = execGit(cwd, ['status', '--porcelain']);
  const workingTreeClean = statusResult.stdout === '';

  // Get staged files
  const stagedResult = execGit(cwd, ['diff', '--cached', '--name-only']);
  const stagedFiles = stagedResult.exitCode === 0
    ? stagedResult.stdout.split('\n').filter(Boolean)
    : [];

  return {
    commit_hash: commitHash,
    branch,
    HEAD_at_write: commitHash,
    working_tree_clean: workingTreeClean,
    staged_files: stagedFiles
  };
}

/**
 * Verify git state claim against repository reality
 *
 * Verifies that the claimed commit exists, branch contains the commit,
 * HEAD position matches, and working tree status is as claimed.
 *
 * @param {string} cwd - Current working directory
 * @param {Object} claim - Git state claim to verify
 * @param {string} claim.commit_hash - Expected commit hash
 * @param {string} [claim.branch] - Expected branch name
 * @param {string} [claim.HEAD_at_write] - Expected HEAD position
 * @param {boolean} [claim.working_tree_clean] - Expected clean working tree
 * @returns {Promise<{valid: true}>} If verification passes
 * @throws {VerificationError} If git state doesn't match claim
 *
 * @example
 * await verifyGitState(process.cwd(), {
 *   commit_hash: 'abc123...',
 *   branch: 'main',
 *   HEAD_at_write: 'abc123...',
 *   working_tree_clean: true
 * });
 */
async function verifyGitState(cwd, claim) {
  const errors = [];

  // Verify commit exists
  const commitVerifyResult = execGit(cwd, ['rev-parse', '--verify', claim.commit_hash]);
  if (commitVerifyResult.exitCode !== 0) {
    errors.push(`Commit ${claim.commit_hash} does not exist in repository`);
  }

  // Verify branch contains commit if branch specified
  if (claim.branch) {
    // First check if branch exists
    const branchExistsResult = execGit(cwd, ['rev-parse', '--verify', claim.branch]);
    if (branchExistsResult.exitCode !== 0) {
      errors.push(`Branch ${claim.branch} does not exist`);
    } else {
      // Check if commit is in branch history
      const mergeBaseResult = execGit(cwd, [
        'merge-base',
        '--is-ancestor',
        claim.commit_hash,
        claim.branch
      ]);
      if (mergeBaseResult.exitCode !== 0) {
        errors.push(`Commit ${claim.commit_hash} not found in branch ${claim.branch}`);
      }
    }
  }

  // Verify HEAD position if specified
  if (claim.HEAD_at_write) {
    const headResult = execGit(cwd, ['rev-parse', 'HEAD']);
    if (headResult.exitCode === 0 && headResult.stdout !== claim.HEAD_at_write) {
      errors.push(
        `HEAD moved: was ${claim.HEAD_at_write.slice(0, 8)}, now ${headResult.stdout.slice(0, 8)}`
      );
    }
  }

  // Verify working tree status if specified
  if (claim.working_tree_clean !== undefined) {
    const statusResult = execGit(cwd, ['status', '--porcelain']);
    const isClean = statusResult.stdout === '';
    if (claim.working_tree_clean && !isClean) {
      const changedFiles = statusResult.stdout.split('\n').filter(Boolean).slice(0, 5);
      errors.push(
        `Working tree has uncommitted changes` +
          (changedFiles.length > 0 ? `: ${changedFiles.join(', ')}` : '')
      );
    }
  }

  if (errors.length > 0) {
    throw new VerificationError(`Git state verification failed:\n${errors.join('\n')}`, {
      expected: claim,
      actual: { errors }
    });
  }

  return { valid: true };
}

module.exports = {
  // Constants
  LARGE_FILE_THRESHOLD,
  CHUNK_SIZE,
  MTIME_TOLERANCE,

  // Error class
  VerificationError,

  // File verification functions
  hashFile,
  hashFilePartial,
  captureFileMetadata,
  verifyFileClaim,
  verifyFileClaims,

  // Git verification functions
  captureGitState,
  verifyGitState
};
