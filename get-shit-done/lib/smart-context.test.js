/**
 * Smart Context Manager Tests
 * 
 * TDD for graph-driven context loading.
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

const TEST_DB_NAME = 'gsd_test_smart_context';
const TEST_WORKSPACE = path.join(__dirname, '../../test-module/smart-context-test');

/**
 * Setup test workspace with Rust code (better CFG support)
 */
function setupTestWorkspace() {
  if (fs.existsSync(TEST_WORKSPACE)) {
    fs.rmSync(TEST_WORKSPACE, { recursive: true });
  }
  
  fs.mkdirSync(TEST_WORKSPACE, { recursive: true });
  
  // Create a Rust module with clear relationships
  fs.writeFileSync(path.join(TEST_WORKSPACE, 'lib.rs'), `
pub struct Calculator;

impl Calculator {
    pub fn add(&self, a: i32, b: i32) -> i32 {
        a + b
    }
    
    pub fn multiply(&self, a: i32, b: i32) -> i32 {
        a * b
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
    println!("Result: {}", result);
}

fn process_data(calc: &Calculator, data: Vec<i32>) -> i32 {
    data.iter().map(|&x| calc.multiply(x, 2)).sum()
}
`);

  // Init git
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
 * Test 1: SmartContextManager can be instantiated
 */
function testInstantiation() {
  console.log('Test 1: SmartContextManager can be instantiated...');
  
  const { SmartContextManager } = require('./smart-context');
  const { ForgeService } = require('./forge-service');
  
  const service = new ForgeService();
  const manager = new SmartContextManager(service, TEST_WORKSPACE, {
    entry_points: ['main'],
    files_modified: ['lib.rs']
  });
  
  assert(manager instanceof SmartContextManager, 'Should create instance');
  assert(manager.forgeService === service, 'Should store forge service');
  assert(manager.workspace === TEST_WORKSPACE, 'Should store workspace');
  
  console.log('  ✓ PASS: SmartContextManager instantiated');
}

/**
 * Test 2: loadResumeContext returns structured context
 */
async function testLoadResumeContext() {
  console.log('Test 2: loadResumeContext returns structured context...');
  
  const { SmartContextManager } = require('./smart-context');
  const { ForgeService } = require('./forge-service');
  
  const service = new ForgeService();
  const check = await service.checkAvailability();
  if (!check.forgePyAvailable) {
    console.log('  ⚠ SKIP: forge_py not available');
    return;
  }
  
  setupTestWorkspace();
  
  try {
    // Index first
    await service.indexWorkspace(TEST_WORKSPACE, TEST_DB_NAME);
    
    const manager = new SmartContextManager(service, TEST_WORKSPACE, {
      entry_points: ['main'],
      files_modified: ['lib.rs'],
      query_depth: 2
    });
    
    const context = await manager.loadResumeContext(TEST_DB_NAME);
    
    assert(typeof context === 'object', 'Should return object');
    assert(Array.isArray(context.symbols), 'Should have symbols array');
    assert(Array.isArray(context.files), 'Should have files array');
    assert(typeof context.metadata === 'object', 'Should have metadata');
    
    console.log('  ✓ PASS: loadResumeContext returned structure');
    console.log(`    - Symbols: ${context.symbols.length}`);
    console.log(`    - Files: ${context.files.length}`);
    console.log(`    - Method: ${context.metadata.method || 'unknown'}`);
  } finally {
    cleanup();
  }
}

/**
 * Test 3: getSymbolContext returns detailed symbol info
 */
async function testGetSymbolContext() {
  console.log('Test 3: getSymbolContext returns symbol details...');
  
  const { SmartContextManager } = require('./smart-context');
  const { ForgeService } = require('./forge-service');
  
  const service = new ForgeService();
  const check = await service.checkAvailability();
  if (!check.forgePyAvailable) {
    console.log('  ⚠ SKIP: forge_py not available');
    return;
  }
  
  setupTestWorkspace();
  
  try {
    await service.indexWorkspace(TEST_WORKSPACE, TEST_DB_NAME);
    
    const manager = new SmartContextManager(service, TEST_WORKSPACE, {});
    
    const symbolContext = await manager.getSymbolContext('Calculator', TEST_DB_NAME);
    
    assert(typeof symbolContext === 'object', 'Should return object');
    assert(symbolContext.definition || symbolContext.definition === null, 'Should have definition');
    assert(Array.isArray(symbolContext.callers), 'Should have callers array');
    assert(Array.isArray(symbolContext.callees), 'Should have callees array');
    
    console.log('  ✓ PASS: getSymbolContext returned structure');
    console.log(`    - Definition: ${symbolContext.definition ? symbolContext.definition.name : 'null'}`);
    console.log(`    - Callers: ${symbolContext.callers.length}`);
    console.log(`    - Callees: ${symbolContext.callees.length}`);
  } finally {
    cleanup();
  }
}

/**
 * Run all tests
 */
async function runTests() {
  console.log('\n=== Smart Context Manager Tests ===\n');
  
  try {
    testInstantiation();
    await testLoadResumeContext();
    await testGetSymbolContext();
    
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
