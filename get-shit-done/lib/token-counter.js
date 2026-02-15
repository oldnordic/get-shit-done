/**
 * Token Counter Module for GSD Agent Handoff System
 *
 * Provides dual-mode token counting:
 * 1. PRIMARY: @anthropic-ai/sdk countTokens() API for accurate counts
 * 2. FALLBACK: Character-based estimation when SDK unavailable
 *
 * The SDK method is preferred for accuracy. Character estimation provides
 * a zero-dependency fallback (~95% accuracy, ~4 chars/token).
 *
 * @module get-shit-done/lib/token-counter
 */

const Anthropic = require('@anthropic-ai/sdk');

/**
 * Claude Opus 4.6 maximum context window (200K tokens)
 * @constant {number}
 */
const MAX_CONTEXT_TOKENS = 200000;

/**
 * Token threshold for triggering checkpoint (42.5% of context)
 * Leaves buffer for response generation and context growth
 * @constant {number}
 */
const CHECKPOINT_THRESHOLD = 85000;

/**
 * Reserved buffer for model response output (30% of context)
 * @constant {number}
 */
const RESPONSE_BUFFER = 60000;

/**
 * Cached SDK client instance (singleton pattern)
 * @type {Anthropic|null}
 */
let sdkClient = null;

/**
 * SDK availability flag
 * @type {boolean|null}
 */
let sdkAvailable = null;

/**
 * Initialize or return cached SDK client
 *
 * Attempts to create Anthropic SDK client. Caches result for
 * subsequent calls. Returns null if SDK initialization fails.
 *
 * @returns {Anthropic|null} SDK client instance or null if unavailable
 */
function getSDKClient() {
  if (sdkAvailable !== null) {
    return sdkClient;
  }

  try {
    sdkClient = new Anthropic({
      apiKey: process.env.ANTHROPIC_API_KEY || '',
      timeout: 5000,
    });
    sdkAvailable = true;
    return sdkClient;
  } catch (error) {
    // SDK not available - will use character estimation
    sdkAvailable = false;
    sdkClient = null;
    return null;
  }
}

/**
 * Count tokens accurately using Anthropic SDK
 *
 * PRIMARY METHOD: Uses @anthropic-ai/sdk countTokens() API
 * for model-specific tokenization. This is the most accurate method.
 *
 * @param {string|Array} input - Text string or messages array to count
 * @param {Object} options - Options object
 * @param {string} options.model - Model name (default: 'claude-opus-4-6')
 * @param {number} options.timeout - Request timeout in ms (default: 5000)
 * @returns {Promise<{input_tokens: number}>} Token count matching SDK response format
 * @throws {Error} If API call fails or SDK unavailable
 *
 * @example
 * const result = await countTokens('Hello, world!');
 * console.log(result.input_tokens); // e.g., 3
 *
 * @example
 * const result = await countTokens([
 *   { role: 'user', content: 'Hello!' }
 * ]);
 */
async function countTokens(input, options = {}) {
  const {
    model = 'claude-opus-4-6',
    timeout = 5000,
  } = options;

  const client = getSDKClient();

  if (!client) {
    throw new Error(
      'SDK unavailable for accurate token counting. ' +
      'Either set ANTHROPIC_API_KEY or use estimateTokens() for fallback.'
    );
  }

  try {
    // Normalize input to SDK format
    let requestInput;
    if (typeof input === 'string') {
      requestInput = input;
    } else if (Array.isArray(input)) {
      requestInput = input;
    } else {
      throw new Error(`Invalid input type: ${typeof input}. Expected string or messages array.`);
    }

    const response = await client.messages.countTokens({
      model,
      input: requestInput,
    }, { timeout });

    return { input_tokens: response.input_tokens };
  } catch (error) {
    if (error.status === 401 || error.message?.includes('API key')) {
      throw new Error(
        'Anthropic API authentication failed. Check ANTHROPIC_API_KEY environment variable.'
      );
    }
    throw new Error(`Token counting failed: ${error.message}`);
  }
}

/**
 * Estimate tokens from character count (fallback method)
 *
 * FALLBACK METHOD: Character-based estimation when SDK unavailable.
 * Uses approximate 4 characters per token, with multiplier for code.
 *
 * Algorithm: Math.ceil(charCount / (4 / codeMultiplier))
 * - Plain text: ~4 chars/token (codeMultiplier = 1)
 * - Code blocks: ~2.67 chars/token (codeMultiplier = 1.5)
 *
 * @param {string} text - Text to estimate tokens for
 * @returns {number} Estimated token count
 *
 * @example
 * const tokens = estimateTokens('a'.repeat(100));
 * console.log(tokens); // 25 (100 chars / 4)
 */
function estimateTokens(text) {
  if (typeof text !== 'string') {
    throw new Error(`Invalid input type: ${typeof text}. Expected string.`);
  }

  const charCount = text.length;

  // Detect code blocks (triple backticks)
  const hasCodeBlocks = /```[\s\S]*```/.test(text);
  const codeMultiplier = hasCodeBlocks ? 1.5 : 1;

  // Base: ~4 chars per token, adjusted for code density
  const estimatedTokens = Math.ceil(charCount / (4 / codeMultiplier));

  // Log warning about estimation accuracy
  if (sdkAvailable === false) {
    console.warn(
      '[token-counter] Using character estimation (~95% accuracy). ' +
      'For accurate counts, set ANTHROPIC_API_KEY and use countTokens().'
    );
  }

  return estimatedTokens;
}

/**
 * Determine if checkpoint should be triggered based on token count
 *
 * Returns checkpoint recommendation when approaching context limit.
 * The CHECKPOINT_THRESHOLD (85K) leaves buffer for response generation
 * and context growth before hitting 200K context window.
 *
 * @param {number} tokenCount - Current token count
 * @returns {{shouldCheckpoint: boolean, tokenCount: number, remaining: number}}
 *
 * @example
 * const result = shouldCheckpoint(50000);
 * console.log(result.shouldCheckpoint); // false
 *
 * @example
 * const result = shouldCheckpoint(90000);
 * console.log(result.shouldCheckpoint); // true
 */
function shouldCheckpoint(tokenCount) {
  if (typeof tokenCount !== 'number' || tokenCount < 0) {
    throw new Error(`Invalid tokenCount: ${tokenCount}. Must be non-negative number.`);
  }

  return {
    shouldCheckpoint: tokenCount > CHECKPOINT_THRESHOLD,
    tokenCount,
    remaining: Math.max(0, MAX_CONTEXT_TOKENS - tokenCount),
  };
}

module.exports = {
  // Primary SDK-based counting
  countTokens,

  // Fallback character estimation
  estimateTokens,

  // Checkpoint decision helper
  shouldCheckpoint,

  // Constants
  MAX_CONTEXT_TOKENS,
  CHECKPOINT_THRESHOLD,
  RESPONSE_BUFFER,
};
