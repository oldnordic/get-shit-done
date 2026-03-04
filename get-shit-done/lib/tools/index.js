/**
 * Tool integration index for GSD agent.
 *
 * Provides unified access to magellan, llmgrep, splice, and mirage.
 *
 * @module get-shit-done/lib/tools
 */

const magellan = require('./magellan');
const llmgrep = require('./llmgrep');
const splice = require('./splice');
const mirage = require('./mirage');

/**
 * Tool usage statistics tracker
 */
class ToolStats {
  constructor() {
    this.usage = {
      magellan: { calls: 0, tokens: 0 },
      llmgrep: { calls: 0, tokens: 0 },
      splice: { calls: 0, tokens: 0 },
      mirage: { calls: 0, tokens: 0 }
    };
  }

  record(tool, tokens) {
    if (this.usage[tool]) {
      this.usage[tool].calls++;
      this.usage[tool].tokens += tokens;
    }
  }

  getTotalTokens() {
    return Object.values(this.usage).reduce((sum, u) => sum + u.tokens, 0);
  }

  getEstimatedSavings() {
    // Estimated savings vs traditional approach
    const savings = {
      magellan: this.usage.magellan.tokens * 9,  // 10x savings
      llmgrep: this.usage.llmgrep.tokens * 4,     // 5x savings
      splice: this.usage.splice.tokens * 2,       // 3x savings
      mirage: this.usage.mirage.tokens * 19       // 20x savings
    };
    return Object.values(savings).reduce((sum, s) => sum + s, 0);
  }

  toJSON() {
    return {
      usage: this.usage,
      totalTokens: this.getTotalTokens(),
      estimatedSavings: this.getEstimatedSavings()
    };
  }
}

module.exports = {
  magellan,
  llmgrep,
  splice,
  mirage,
  ToolStats
};
