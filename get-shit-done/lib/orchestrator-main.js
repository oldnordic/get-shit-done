// Re-export from the CLI's require
const Module = require('module');
const originalRequire = Module.prototype.require;

Module.prototype.require = function(id) {
  if (id === './orchestrator') {
    id = './bin/orchestrator.js';
  }
  return originalRequire.apply(this, arguments);
};

const {
  initOrchestratorDb,
  enqueueHandoff,
  dequeueHandoff,
  completeHandoff,
  processHandoff,
  runOrchestrator,
  getQueueStatus,
  cleanupQueue,
  SPECIALISTS
} = require('./bin/orchestrator.js');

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
