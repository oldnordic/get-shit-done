/**
 * Checkpoint Loader Smart Context Integration Tests
 * 
 * Tests integration of SmartContextManager with checkpoint-loader.
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

const TEST_DB_NAME = 'gsd_test_checkpoint_smart';
const TEST_WORKSPACE = path.join(__dirname, '../../test-module/checkpoint-smart-test');

/**
 * Setup test workspace
 */
function setupTestWorkspace() {
  if (fs.existsSync(TEST_WORKSPACE)) {
    fs.rmSync(TEST_WORKSPACE, { recursive: true });
  }
  
  fs.mkdirSync(TEST_WORKSPACE, { recursive: true });
  fs.mkdirSync(path.join(TEST_WORKSPACE, '.planning'), { recursive: true });
  
  // Create Rust code
  fs.writeFileSync(path.join(TEST_WORKSPACE, 'lib.rs'), `
pub struct Calculator;

impl Calculator {
    pub fn add(&self, a: i32, b: i32) -> i32 {
        a + b
    }
}

pub fn create_calculator() -> Calculator {
    Calculator
}
`);

  fs.writeFileSync(path.join(TEST_WORKSPACE, 'main.rs'), `
use crate::lib::{Calculator, create_calculator};

fn main() {
    let calc = create_calculator();
    let result = calc.add(5, 3);
    println!("{}", result);
}
`);

  // Init git and database
  try {
    execSync('git init', { cwd: TEST_WORKSPACE, stdio: 'ignore' });
    execSync('git add .', { cwd: TEST_WORKSPACE, stdio: 'ignore' });
    execSync('git commit -m "init"', { cwd: TEST_WORKSPACE, stdio: 'ignore' });
  } catch (e) {}
}

/**
 * Cleanup
 */
function cleanup() {
  if (fs.existsSync(TEST_WORKSPACE)) {
    fs.rmSync(TEST_WORKSPACE, { recursive: true });
  }
  const cacheDir = path.join(require('os').homedir(), '.cache', 'forge');
  const dbPath = path.join(cacheDir, `${TEST_DB_NAME}.db`);
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
}

/**
 * Test 1: loadCheckpointWithSmartContext returns enhanced checkpoint
 */
async function testLoadCheckpointWithSmartContext() {
  console.log('Test 1: loadCheckpointWithSmartContext returns enhanced checkpoint...');
  
  const { ForgeService } = require('./forge-service');
  const service = new ForgeService();
  
  const check = await service.checkAvailability();
  if (!check.forgePyAvailable) {
    console.log('  ⚠ SKIP: forge_py not available');
    return;
  }
  
  setupTestWorkspace();
  
  try {
    // Index workspace
    await service.indexWorkspace(TEST_WORKSPACE, TEST_DB_NAME);
    
    // Import the enhanced loader
    const { loadCheckpointWithSmartContext } = require('./checkpoint-loader-smart');
    
    // Create a mock checkpoint
    const mockCheckpoint = {
      checkpoint_id: 'test-checkpoint-123',
      agent_id: 'test-agent',
      files_modified: ['lib.rs'],
      context_for_resume: {
        entry_points: ['main'],
        completed_tasks: [1],
        current_task: 2
      }
    };
    
    // Load with smart context
    const enhanced = await loadCheckpointWithSmartContext(
      TEST_WORKSPACE,
      mockCheckpoint,
      TEST_DB_NAME
    );
    
    assert(typeof enhanced === 'object', 'Should return object');
    assert(enhanced.checkpoint_id === 'test-checkpoint-123', 'Should preserve checkpoint_id');
    assert(typeof enhanced.smart_context === 'object', 'Should have smart_context');
    assert(Array.isArray(enhanced.smart_context.files), 'smart_context should have files array');
    assert(Array.isArray(enhanced.smart_context.symbols), 'smart_context should have symbols array');
    
    console.log('  ✓ PASS: loadCheckpointWithSmartContext returned enhanced checkpoint');
    console.log(`    - Files in context: ${enhanced.smart_context.files.length}`);
    console.log(`    - Symbols found: ${enhanced.smart_context.symbols.length}`);
    
  } finally {
    cleanup();
  }
}

/**
 * Test 2: Falls back gracefully when forge_py unavailable
 */
async function testFallbackWhenForgeUnavailable() {
  console.log('Test 2: Falls back gracefully when forge_py unavailable...');
  
  const { loadCheckpointWithSmartContext } = require('./checkpoint-loader-smart');
  
  setupTestWorkspace();
  
  try {
    const mockCheckpoint = {
      checkpoint_id: 'test-checkpoint-456',
      files_modified: ['lib.rs'],
      context_for_resume: {}
    };
    
    // Use a fake db name that doesn't exist - should trigger fallback
    const enhanced = await loadCheckpointWithSmartContext(
      TEST_WORKSPACE,
      mockCheckpoint,
      'nonexistent_db_xyz'
    );
    
    assert(typeof enhanced === 'object', 'Should return object');
    assert(enhanced.checkpoint_id === 'test-checkpoint-456', 'Should preserve checkpoint_id');
    // Should still have files_modified as fallback
    assert(Array.isArray(enhanced.files_modified), 'Should have files_modified');
    
    console.log('  ✓ PASS: Graceful fallback when forge unavailable');
    console.log(`    - Fallback files: ${enhanced.files_modified.length}`);
    
  } finally {
    cleanup();
  }
}

/**
 * Run all tests
 */
async function runTests() {
  console.log('\n=== Checkpoint Loader Smart Integration Tests ===\n');
  
  try {
    await testLoadCheckpointWithSmartContext();
    await testFallbackWhenForgeUnavailable();
    
    console.log('\n=== All Tests Passed ===\n');
    process.exit(0);
  } catch (err) {
    console.error('\n=== Test Failed ===');
    console.error(err.message);
    console.error(err.stack);
    cleanup();
    process.exit(1);
  }
}

if (require.main === module) {
  runTests();
}

module.exports = { runTests, setupTestWorkspace, cleanup };
