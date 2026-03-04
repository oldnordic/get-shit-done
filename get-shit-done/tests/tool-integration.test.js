/**
 * TDD Tests for tool integration (magellan, llmgrep, splice, mirage)
 *
 * Run: npm test -- tool-integration
 */

const assert = require('assert');
const path = require('path');

describe('Tool Integration', () => {
  const dbPath = path.join(process.cwd(), '.codemcp', 'codegraph.db');

  describe('magellan', () => {
    const magellan = require('../lib/tools/magellan');

    it('exports find, refs, query, status', () => {
      assert.ok(magellan.find);
      assert.ok(magellan.refs);
      assert.ok(magellan.query);
      assert.ok(magellan.status);
    });

    it('find requires db parameter', () => {
      assert.throws(
        () => magellan.find({}),
        /db is required/
      );
    });

    it('find requires name or symbolId', () => {
      assert.throws(
        () => magellan.find({ db: 'test.db' }),
        /name or symbolId is required/
      );
    });

    it('status returns database info when db exists', function() {
      const fs = require('fs');
      if (!fs.existsSync(dbPath)) {
        this.skip();
      }

      const result = magellan.status(dbPath);
      assert.ok(result);
      assert.ok(result.files !== undefined);
      assert.ok(result.symbols !== undefined);
    });
  });

  describe('llmgrep', () => {
    const llmgrep = require('../lib/tools/llmgrep');

    it('exports search, searchAst, status', () => {
      assert.ok(llmgrep.search);
      assert.ok(llmgrep.searchAst);
      assert.ok(llmgrep.status);
    });

    it('search requires db parameter', () => {
      assert.throws(
        () => llmgrep.search({}),
        /db is required/
      );
    });

    it('search requires query parameter', () => {
      assert.throws(
        () => llmgrep.search({ db: 'test.db' }),
        /query is required/
      );
    });
  });

  describe('splice', () => {
    const splice = require('../lib/tools/splice');

    it('exports patch, delete, status', () => {
      assert.ok(splice.patch);
      assert.ok(splice.delete);
      assert.ok(splice.status);
    });

    it('patch requires db, file, symbol, and with', () => {
      assert.throws(
        () => splice.patch({}),
        /db, file, symbol, and with are required/
      );
    });

    it('delete requires db, file, and symbol', () => {
      assert.throws(
        () => splice.delete({}),
        /db, file, and symbol are required/
      );
    });
  });

  describe('mirage', () => {
    const mirage = require('../lib/tools/mirage');

    it('exports paths, cfg, unreachable, blastZone, status', () => {
      assert.ok(mirage.paths);
      assert.ok(mirage.cfg);
      assert.ok(mirage.unreachable);
      assert.ok(mirage.blastZone);
      assert.ok(mirage.status);
    });

    it('paths requires db and function', () => {
      assert.throws(
        () => mirage.paths({}),
        /db and function are required/
      );
    });

    it('cfg requires db and function', () => {
      assert.throws(
        () => mirage.cfg({}),
        /db and function are required/
      );
    });
  });

  describe('ToolStats', () => {
    const { ToolStats } = require('../lib/tools');

    it('tracks tool usage', () => {
      const stats = new ToolStats();
      stats.record('magellan', 50);
      stats.record('magellan', 30);
      stats.record('llmgrep', 100);

      assert.strictEqual(stats.usage.magellan.calls, 2);
      assert.strictEqual(stats.usage.magellan.tokens, 80);
      assert.strictEqual(stats.usage.llmgrep.calls, 1);
      assert.strictEqual(stats.usage.llmgrep.tokens, 100);
    });

    it('calculates total tokens', () => {
      const stats = new ToolStats();
      stats.record('magellan', 50);
      stats.record('llmgrep', 100);

      assert.strictEqual(stats.getTotalTokens(), 150);
    });

    it('estimates token savings', () => {
      const stats = new ToolStats();
      stats.record('magellan', 50);
      stats.record('llmgrep', 100);

      const savings = stats.getEstimatedSavings();
      assert.ok(savings > 0);
    });
  });
});
