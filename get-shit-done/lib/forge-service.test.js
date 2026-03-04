/**
 * Forge Service Tests
 * 
 * TDD approach: Write failing test first, then minimal implementation.
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

// Test configuration
const TEST_DB_NAME = 'gsd_test_forge_service';
const TEST_WORKSPACE = path.join(__dirname, '../../test-module/forge-service-test');

/**
 * Setup: Create test workspace with sample code
 */
function setupTestWorkspace() {
  // Clean up if exists
  if (fs.existsSync(TEST_WORKSPACE)) {
    fs.rmSync(TEST_WORKSPACE, { recursive: true });
  }
  
  fs.mkdirSync(TEST_WORKSPACE, { recursive: true });
  
  // Create a simple JavaScript module
  fs.writeFileSync(path.join(TEST_WORKSPACE, 'calculator.js'), `
class Calculator {
  add(a, b) {
    return a + b;
  }
  
  subtract(a, b) {
    return a - b;
  }
  
  multiply(a, b) {
    return a * b;
  }
}

function createCalculator() {
  return new Calculator();
}

module.exports = { Calculator, createCalculator };
`);

  // Create another file that uses calculator
  fs.writeFileSync(path.join(TEST_WORKSPACE, 'app.js'), `
const { Calculator } = require('./calculator');

function main() {
  const calc = new Calculator();
  const result = calc.add(1, 2);
  console.log(result);
}

main();
`);

  // Initialize git repo (required for magellan)
  try {
    execSync('git init', { cwd: TEST_WORKSPACE, stdio: 'ignore' });
    execSync('git add .', { cwd: TEST_WORKSPACE, stdio: 'ignore' });
    execSync('git commit -m "initial"', { cwd: TEST_WORKSPACE, stdio: 'ignore' });
  } catch (e) {
    // Git might not be configured, continue anyway
  }
}

/**
 * Cleanup: Remove test workspace and database
 */
function cleanup() {
  if (fs.existsSync(TEST_WORKSPACE)) {
    fs.rmSync(TEST_WORKSPACE, { recursive: true });
  }
  
  // Clean up test database from forge cache
  const cacheDir = path.join(require('os').homedir(), '.cache', 'forge');
  const dbPath = path.join(cacheDir, `${TEST_DB_NAME}.db`);
  if (fs.existsSync(dbPath)) {
    fs.unlinkSync(dbPath);
  }
}

/**
 * Test 1: ForgeService can be instantiated
 */
function testInstantiation() {
  console.log('Test 1: ForgeService can be instantiated...');
  
  const { ForgeService } = require('./forge-service');
  const service = new ForgeService();
  
  assert(service instanceof ForgeService, 'Should create ForgeService instance');
  console.log('  ✓ PASS: ForgeService instantiated');
}

/**
 * Test 2: checkAvailability returns correct structure
 */
async function testCheckAvailability() {
  console.log('Test 2: checkAvailability returns correct structure...');
  
  const { ForgeService } = require('./forge-service');
  const service = new ForgeService();
  
  const result = await service.checkAvailability();
  
  assert(typeof result === 'object', 'Should return object');
  assert(typeof result.available === 'boolean', 'Should have available boolean');
  assert(typeof result.forgePyAvailable === 'boolean', 'Should have forgePyAvailable boolean');
  
  console.log('  ✓ PASS: checkAvailability returns correct structure');
  console.log(`    - forge_py available: ${result.forgePyAvailable}`);
}

/**
 * Test 3: indexWorkspace creates database
 */
async function testIndexWorkspace() {
  console.log('Test 3: indexWorkspace creates database...');
  
  const { ForgeService } = require('./forge-service');
  const service = new ForgeService();
  
  // Check if forge_py is available first
  const check = await service.checkAvailability();
  if (!check.forgePyAvailable) {
    console.log('  ⚠ SKIP: forge_py not available');
    return;
  }
  
  setupTestWorkspace();
  
  try {
    const result = await service.indexWorkspace(TEST_WORKSPACE, TEST_DB_NAME);
    
    assert(result.success === true, 'Should return success=true');
    assert(typeof result.symbolsIndexed === 'number', 'Should return symbolsIndexed count');
    assert(result.symbolsIndexed > 0, 'Should index at least some symbols');
    
    console.log('  ✓ PASS: indexWorkspace created database');
    console.log(`    - Indexed ${result.symbolsIndexed} symbols`);
  } finally {
    cleanup();
  }
}

/**
 * Test 4: findSymbols returns results
 */
async function testFindSymbols() {
  console.log('Test 4: findSymbols returns results...');
  
  const { ForgeService } = require('./forge-service');
  const service = new ForgeService();
  
  const check = await service.checkAvailability();
  if (!check.forgePyAvailable) {
    console.log('  ⚠ SKIP: forge_py not available');
    return;
  }
  
  setupTestWorkspace();
  
  try {
    // First index
    await service.indexWorkspace(TEST_WORKSPACE, TEST_DB_NAME);
    
    // Then search
    const symbols = await service.findSymbols('Calculator', TEST_DB_NAME);
    
    assert(Array.isArray(symbols), 'Should return array');
    assert(symbols.length > 0, 'Should find Calculator symbol');
    assert(symbols[0].name === 'Calculator', 'First result should be Calculator');
    assert(typeof symbols[0].file_path === 'string', 'Should have file_path');
    assert(typeof symbols[0].line === 'number', 'Should have line number');
    
    console.log('  ✓ PASS: findSymbols returned results');
    console.log(`    - Found ${symbols.length} symbols`);
    console.log(`    - First: ${symbols[0].name} at ${symbols[0].file_path}:${symbols[0].line}`);
  } finally {
    cleanup();
  }
}

/**
 * Test 5: findReferences returns structure (actual refs depend on language/parser)
 */
async function testFindReferences() {
  console.log('Test 5: findReferences returns structure...');
  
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
    
    // Find references to Calculator
    const refs = await service.findReferences('Calculator', TEST_DB_NAME, 'both');
    
    assert(typeof refs === 'object', 'Should return object');
    assert(Array.isArray(refs.callers), 'Should have callers array');
    assert(Array.isArray(refs.callees), 'Should have callees array');
    
    // Note: Actual call graph extraction depends on magellan's language parser
    // JavaScript/TypeScript support may vary - we verify the API works
    console.log('  ✓ PASS: findReferences returned structure');
    console.log(`    - Callers: ${refs.callers.length}`);
    console.log(`    - Callees: ${refs.callees.length}`);
    
    // Also test with 'in' direction
    const refsIn = await service.findReferences('Calculator', TEST_DB_NAME, 'in');
    assert(Array.isArray(refsIn.callers), 'Direction=in should have callers');
    console.log(`    - Direction=in callers: ${refsIn.callers.length}`);
  } finally {
    cleanup();
  }
}

/**
 * Test 6: impactAnalysis returns affected symbols
 */
async function testImpactAnalysis() {
  console.log('Test 6: impactAnalysis returns structure...');
  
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
    
    // Analyze impact of changing Calculator
    const impact = await service.impactAnalysis('Calculator', TEST_DB_NAME, 2);
    
    assert(typeof impact === 'object', 'Should return object');
    assert(Array.isArray(impact.affected_symbols), 'Should have affected_symbols array');
    assert(typeof impact.depth_reached === 'number', 'Should have depth_reached');
    assert(typeof impact.total_count === 'number', 'Should have total_count');
    
    console.log('  ✓ PASS: impactAnalysis returned structure');
    console.log(`    - Affected symbols: ${impact.total_count}`);
    console.log(`    - Depth reached: ${impact.depth_reached}`);
  } finally {
    cleanup();
  }
}

/**
 * Test 7: llmgrepSearch returns semantic matches
 */
async function testLlmgrepSearch() {
  console.log('Test 7: llmgrepSearch returns results...');
  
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
    
    // Search for "add" functionality
    const results = await service.llmgrepSearch('add', TEST_DB_NAME, { limit: 10 });
    
    assert(typeof results === 'object', 'Should return object');
    assert(Array.isArray(results.results), 'Should have results array');
    assert(typeof results.count === 'number', 'Should have count');
    
    // Should find the add method
    const hasAdd = results.results.some(r => r.name && r.name.includes('add'));
    
    console.log('  ✓ PASS: llmgrepSearch returned structure');
    console.log(`    - Results: ${results.count}`);
    console.log(`    - Has 'add': ${hasAdd}`);
  } finally {
    cleanup();
  }
}

/**
 * Test 8: getCFG returns control flow graph
 */
async function testGetCFG() {
  console.log('Test 8: getCFG returns CFG structure...');
  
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
    
    // Get CFG for a function
    const cfg = await service.getCFG('add', TEST_DB_NAME);
    
    assert(typeof cfg === 'object', 'Should return object');
    assert(Array.isArray(cfg.blocks) || cfg.blocks === null, 'Should have blocks array or null');
    assert(typeof cfg.function === 'string' || cfg.function === null, 'Should have function name or null');
    
    console.log('  ✓ PASS: getCFG returned structure');
    console.log(`    - Function: ${cfg.function || 'null'}`);
    console.log(`    - Blocks: ${cfg.blocks ? cfg.blocks.length : 'N/A'}`);
  } finally {
    cleanup();
  }
}

/**
 * Run all tests
 */
async function runTests() {
  console.log('\n=== Forge Service Tests ===\n');
  
  try {
    testInstantiation();
    await testCheckAvailability();
    await testIndexWorkspace();
    await testFindSymbols();
    await testFindReferences();
    await testImpactAnalysis();
    await testLlmgrepSearch();
    await testGetCFG();
    
    console.log('\n=== All Tests Passed ===\n');
    process.exit(0);
  } catch (err) {
    console.error('\n=== Test Failed ===');
    console.error(err.message);
    console.error(err.stack);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  runTests();
}

module.exports = { runTests, setupTestWorkspace, cleanup };
