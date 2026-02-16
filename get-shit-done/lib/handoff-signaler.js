/**
 * Handoff signal generation module for GSD agent coordination.
 *
 * Provides standardized HANDOFF signal generation and parsing for
 * orchestrator detection during agent handoffs. Agents use this module
 * to return structured markdown that orchestrators can reliably parse
 * to spawn continuation agents.
 *
 * Key features:
 * - generateHandoffSignal(): Creates formatted markdown handoff signals
 * - parseHandoffSignal(): Extracts structured data from handoff signals
 * - Exact "## HANDOFF" header for orchestrator detection
 * - All fields in bold markdown format for readability
 * - JSON block for context_for_resume
 * - Tables for completed_tasks and current_task
 */

/**
 * Generates a standardized HANDOFF signal markdown string.
 *
 * The output format is designed for orchestrator parsing with the following
 * structure:
 * - "## HANDOFF" header for reliable detection
 * - Bold field names (**Agent:**, **Checkpoint ID:**, **Thread ID:**, etc.)
 * - Tables for structured data (completed_tasks, current_task)
 * - Agent Sequence section showing thread history
 * - JSON code block for context_for_resume
 * - Bullet lists for pending_tasks, decisions_made, files_modified
 *
 * @param {Object} handoffData - Handoff data object
 * @param {string} handoffData.agentType - Agent type (e.g., "gsd-executor")
 * @param {string} handoffData.checkpointId - UUID of checkpoint
 * @param {string} handoffData.workSummary - Summary of work completed
 * @param {Array<{description: string, commit: string}>} handoffData.completedTasks - Completed task objects
 * @param {Object} handoffData.currentTask - Current task {plan, task, status}
 * @param {Array<string>} handoffData.pendingTasks - Pending task descriptions
 * @param {Object} handoffData.contextForResume - Resume context object (will be JSON stringified)
 * @param {Array<string>} handoffData.decisionsMade - Decision descriptions
 * @param {Array<string>} handoffData.filesModified - Modified file paths
 * @param {string} [handoffData.reason="Token budget approaching limit"] - Handoff reason
 * @param {string} [handoffData.nextAgent] - Next agent type (defaults to current agentType)
 * @param {string} [handoffData.threadId] - Thread UUID for multi-agent coordination
 * @param {Array<{checkpoint_id: string, agent_type: string, timestamp: string}>} [handoffData.agentSequence] - Agent sequence history
 * @returns {string} Formatted HANDOFF markdown signal
 *
 * @example
 * const signal = generateHandoffSignal({
 *   agentType: 'gsd-executor',
 *   checkpointId: '123e4567-e89b-12d3-a456-426614174000',
 *   threadId: 'abc123-def4-5678-90ab-cdef12345678',
 *   workSummary: 'Completed database schema creation',
 *   completedTasks: [
 *     { description: 'Create agent_handoffs table', commit: 'a1b2c3d' }
 *   ],
 *   currentTask: { plan: '01-01', task: 'Add token counting', status: 'in_progress' },
 *   pendingTasks: ['Add token counting integration', 'Write checkpoint tests'],
 *   contextForResume: { phase: '03', plan: '01', task: '01' },
 *   decisionsMade: ['Use better-sqlite3 for synchronous operations'],
 *   filesModified: ['lib/database.js', 'lib/token-counter.js'],
 *   agentSequence: [
 *     { checkpoint_id: 'cp1', agent_type: 'gsd-researcher', timestamp: '2024-01-01T00:00:00Z' }
 *   ]
 * });
 */
function generateHandoffSignal(handoffData) {
  const {
    agentType,
    checkpointId,
    workSummary,
    completedTasks = [],
    currentTask = {},
    pendingTasks = [],
    contextForResume = {},
    decisionsMade = [],
    filesModified = [],
    reason = 'Token budget approaching limit',
    nextAgent = agentType,
    threadId = null,
    agentSequence = []
  } = handoffData;

  // Validate required fields
  if (!agentType) {
    throw new Error('agentType is required for handoff signal');
  }
  if (!checkpointId) {
    throw new Error('checkpointId is required for handoff signal');
  }
  if (!workSummary) {
    throw new Error('workSummary is required for handoff signal');
  }

  // Build completed tasks table
  let completedTasksTable = '';
  if (completedTasks.length > 0) {
    completedTasksTable = '| Task | Commit |\n|------|--------|\n';
    for (const task of completedTasks) {
      const description = task.description || 'N/A';
      const commit = task.commit || 'N/A';
      completedTasksTable += `| ${description} | ${commit} |\n`;
    }
  } else {
    completedTasksTable = '| Task | Commit |\n|------|--------|\n| None | None |\n';
  }

  // Build current task table
  const currentTaskPlan = currentTask.plan || 'N/A';
  const currentTaskNum = currentTask.task || 'N/A';
  const currentTaskStatus = currentTask.status || 'unknown';
  const currentTaskTable = `| Plan | Task | Status |\n|------|------|--------|\n| ${currentTaskPlan} | ${currentTaskNum} | ${currentTaskStatus} |\n`;

  // Build agent sequence list
  let agentSequenceList = '';
  if (agentSequence.length > 0) {
    agentSequenceList = agentSequence
      .map(entry => {
        const agent = entry.agent_type || 'unknown';
        const cpId = entry.checkpoint_id || 'unknown';
        const ts = entry.timestamp || '';
        return `- ${agent} (checkpoint: ${cpId}, timestamp: ${ts})`;
      })
      .join('\n');
  } else {
    agentSequenceList = '- None';
  }

  // Build pending tasks list
  let pendingTasksList = '';
  if (pendingTasks.length > 0) {
    pendingTasksList = pendingTasks.map(t => `- ${t}`).join('\n');
  } else {
    pendingTasksList = '- None';
  }

  // Build decisions made list
  let decisionsList = '';
  if (decisionsMade.length > 0) {
    decisionsList = decisionsMade.map(d => `- ${d}`).join('\n');
  } else {
    decisionsList = '- None';
  }

  // Build files modified list
  let filesList = '';
  if (filesModified.length > 0) {
    filesList = filesModified.map(f => `- \`${f}\``).join('\n');
  } else {
    filesList = '- None';
  }

  // Assemble the full signal
  let signal = `## HANDOFF

**Agent:** ${agentType}
**Checkpoint ID:** ${checkpointId}
**Reason:** ${reason}
**Next Agent:** ${nextAgent}`;

  // Add Thread ID if provided
  if (threadId) {
    signal += `
**Thread ID:** ${threadId}`;
  }

  signal += `

### Work Summary
${workSummary}

### Completed Tasks
${completedTasksTable}### Current Task
${currentTaskTable}`;

  // Add Agent Sequence section if we have sequence data
  signal += `
### Agent Sequence
${agentSequenceList}

### Pending Tasks
${pendingTasksList}

### Context for Resume
\`\`\`json
${JSON.stringify(contextForResume, null, 2)}
\`\`\`

### Decisions Made
${decisionsList}

### Files Modified
${filesList}
`;

  return signal;
}

/**
 * Parses a HANDOFF signal markdown string into a structured object.
 *
 * Extracts all fields from a HANDOFF signal using regex patterns.
 * Returns null if the signal doesn't match the expected format.
 *
 * @param {string} signalText - The HANDOFF markdown signal to parse
 * @returns {Object|null} Parsed handoff data or null if parsing fails
 * @returns {string} return.agentType - Agent type
 * @returns {string} return.checkpointId - Checkpoint UUID
 * @returns {string} return.threadId - Thread UUID (if present)
 * @returns {string} return.reason - Handoff reason
 * @returns {string} return.nextAgent - Next agent type
 * @returns {string} return.workSummary - Work summary text
 * @returns {Array} return.completedTasks - Completed task objects
 * @returns {Object} return.currentTask - Current task object
 * @returns {Array} return.agentSequence - Agent sequence history
 * @returns {Array} return.pendingTasks - Pending task descriptions
 * @returns {Object} return.contextForResume - Resume context object
 * @returns {Array} return.decisionsMade - Decision descriptions
 * @returns {Array} return.filesModified - Modified file paths
 *
 * @example
 * const parsed = parseHandoffSignal(signalMarkdown);
 * if (parsed) {
 *   console.log('Agent:', parsed.agentType);
 *   console.log('Checkpoint:', parsed.checkpointId);
 *   console.log('Thread:', parsed.threadId);
 * }
 */
function parseHandoffSignal(signalText) {
  if (!signalText || typeof signalText !== 'string') {
    return null;
  }

  // Check for HANDOFF header
  if (!signalText.includes('## HANDOFF')) {
    return null;
  }

  try {
    const result = {};

    // Extract bold field values (Agent, Checkpoint ID, Thread ID, Reason, Next Agent)
    const agentMatch = signalText.match(/\*\*Agent:\*\*\s*(.+?)(?:\n|$)/);
    if (agentMatch) result.agentType = agentMatch[1].trim();

    const checkpointMatch = signalText.match(/\*\*Checkpoint ID:\*\*\s*(.+?)(?:\n|$)/);
    if (checkpointMatch) result.checkpointId = checkpointMatch[1].trim();

    const threadMatch = signalText.match(/\*\*Thread ID:\*\*\s*(.+?)(?:\n|$)/);
    if (threadMatch) result.threadId = threadMatch[1].trim();

    const reasonMatch = signalText.match(/\*\*Reason:\*\*\s*(.+?)(?:\n|$)/);
    if (reasonMatch) result.reason = reasonMatch[1].trim();

    const nextAgentMatch = signalText.match(/\*\*Next Agent:\*\*\s*(.+?)(?:\n|$)/);
    if (nextAgentMatch) result.nextAgent = nextAgentMatch[1].trim();

    // Extract Work Summary (section between header and next ###)
    const workSummaryMatch = signalText.match(/### Work Summary\n([\s\S]+?)\n### /);
    if (workSummaryMatch) {
      result.workSummary = workSummaryMatch[1].trim();
    }

    // Extract Completed Tasks table
    const completedTasksMatch = signalText.match(/### Completed Tasks\n([\s\S]+?)\n### /);
    if (completedTasksMatch) {
      const tableLines = completedTasksMatch[1].trim().split('\n');
      result.completedTasks = [];
      // Skip header and separator, parse data rows
      for (let i = 2; i < tableLines.length; i++) {
        const row = tableLines[i];
        const match = row.match(/\|\s*(.+?)\s*\|\s*(.+?)\s*\|/);
        if (match && match[1] !== 'None') {
          result.completedTasks.push({
            description: match[1].trim(),
            commit: match[2].trim()
          });
        }
      }
    } else {
      result.completedTasks = [];
    }

    // Extract Current Task table
    const currentTaskMatch = signalText.match(/### Current Task\n([\s\S]+?)\n### /);
    if (currentTaskMatch) {
      const tableLines = currentTaskMatch[1].trim().split('\n');
      if (tableLines.length >= 3) {
        const dataRow = tableLines[2]; // Skip header and separator
        const match = dataRow.match(/\|\s*(.+?)\s*\|\s*(.+?)\s*\|\s*(.+?)\s*\|/);
        if (match) {
          result.currentTask = {
            plan: match[1].trim() !== 'N/A' ? match[1].trim() : null,
            task: match[2].trim() !== 'N/A' ? match[2].trim() : null,
            status: match[3].trim() !== 'unknown' ? match[3].trim() : null
          };
        }
      }
    }
    if (!result.currentTask) {
      result.currentTask = {};
    }

    // Extract Agent Sequence list
    const agentSequenceMatch = signalText.match(/### Agent Sequence\n([\s\S]+?)\n### /);
    if (agentSequenceMatch) {
      const lines = agentSequenceMatch[1].trim().split('\n');
      result.agentSequence = lines
        .filter(line => line.trim() !== '- None')
        .map(line => {
          // Parse format: "- agentType (checkpoint: cpId, timestamp: ts)"
          const match = line.match(/^-\s*(\w+(?:-[\w-]+)*)\s+\(checkpoint:\s*([^,]+),\s*timestamp:\s*([^)]+)\)/);
          if (match) {
            return {
              agent_type: match[1].trim(),
              checkpoint_id: match[2].trim(),
              timestamp: match[3].trim()
            };
          }
          return null;
        })
        .filter(entry => entry !== null);
    } else {
      result.agentSequence = [];
    }

    // Extract Pending Tasks list
    const pendingTasksMatch = signalText.match(/### Pending Tasks\n([\s\S]+?)\n### /);
    if (pendingTasksMatch) {
      const lines = pendingTasksMatch[1].trim().split('\n');
      result.pendingTasks = lines
        .filter(line => line.trim() !== '- None')
        .map(line => line.replace(/^-\s*/, '').trim());
    } else {
      result.pendingTasks = [];
    }

    // Extract Context for Resume JSON block
    const contextMatch = signalText.match(/### Context for Resume\n```json\n([\s\S]+?)\n```/);
    if (contextMatch) {
      try {
        result.contextForResume = JSON.parse(contextMatch[1].trim());
      } catch {
        result.contextForResume = {};
      }
    } else {
      result.contextForResume = {};
    }

    // Extract Decisions Made list
    const decisionsMatch = signalText.match(/### Decisions Made\n([\s\S]+?)\n### /);
    if (decisionsMatch) {
      const lines = decisionsMatch[1].trim().split('\n');
      result.decisionsMade = lines
        .filter(line => line.trim() !== '- None')
        .map(line => line.replace(/^-\s*/, '').trim());
    } else {
      result.decisionsMade = [];
    }

    // Extract Files Modified list
    const filesMatch = signalText.match(/### Files Modified\n([\s\S]+?)(?:\n```|\n*$|$)/);
    if (filesMatch) {
      const lines = filesMatch[1].trim().split('\n');
      result.filesModified = lines
        .filter(line => line.trim() !== '- None')
        .map(line => line.replace(/^-\s*`?`?/g, '').replace(/`?`?$/g, '').trim());
    } else {
      result.filesModified = [];
    }

    return result;
  } catch (error) {
    // If parsing fails for any reason, return null
    return null;
  }
}

module.exports = {
  generateHandoffSignal,
  parseHandoffSignal
};
