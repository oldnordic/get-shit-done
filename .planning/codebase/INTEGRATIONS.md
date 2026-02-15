# External Integrations

**Analysis Date:** 2026-02-15

## APIs & External Services

**Brave Search API:**
- Web search capability for research agents
- SDK/Client: Native fetch via `https://api.search.brave.com/res/v1/web/search`
- Auth: `BRAVE_API_KEY` environment variable OR `~/.gsd/brave_api_key` file
- Location: `get-shit-done/bin/gsd-tools.js` (websearch command)
- Usage: Optional - agents gracefully degrade if unavailable
- Parameters:
  - `--limit N` - Number of results (default: 10)
  - `--freshness day|week|month` - Result freshness filter

**npm Registry:**
- Version checking for GSD updates
- Endpoint: `npm view get-shit-done-cc version`
- Location: `hooks/gsd-check-update.js`
- Usage: Background update check on session start
- Caching: Results cached to `~/.claude/cache/gsd-update-check.json`

## Data Storage

**Databases:**
- None (file-based state management)

**File Storage:**
- Local filesystem only
- Planning state: `.planning/` directory
- Runtime-specific locations:
  - Claude Code: `~/.claude/` or project-local `./.claude/`
  - OpenCode: `~/.config/opencode/` (XDG-compliant)
  - Gemini: `~/.gemini/` or project-local `./.gemini/`

**State Files:**
- `.planning/config.json` - Project configuration
- `.planning/STATE.md` - Current project state
- `.planning/ROADMAP.md` - Phase roadmap
- `.planning/PROJECT.md` - Project definition
- `.planning/phases/*/PLAN.md` - Phase execution plans
- `.planning/phases/*/SUMMARY.md` - Phase completion summaries

**Caching:**
- `~/.claude/cache/gsd-update-check.json` - Update check results
- `~/.claude/todos/*.json` - Claude Code todo storage (for statusline)

## Authentication & Identity

**Auth Providers:**
- None (relies on host runtime's auth)

**Runtime-Specific Config:**
- Claude Code: `settings.json` (attribution, hooks, statusLine)
- OpenCode: `opencode.json` (permissions, tool access)
- Gemini: `settings.json` (experimental features, agents)

**Attribution Management:**
- Installer reads/commits attribution settings
- Processes `Co-Authored-By:` lines in commits
- Supports: remove, keep default, or custom attribution string

## Monitoring & Observability

**Error Tracking:**
- None (relies on host runtime error handling)

**Logging:**
- Console output for install/uninstall operations
- Silent failure patterns in hooks (statusline, update checker)
- No centralized logging

**Progress Tracking:**
- `gsd-statusline.js` - Real-time status display
  - Model name
  - Current task (from todos)
  - Working directory
  - Context window usage (with color-coded progress bar)
  - Update available indicator

## CI/CD & Deployment

**Hosting:**
- npm registry (`https://www.npmjs.com/package/get-shit-done-cc`)

**CI Pipeline:**
- GitHub Actions (`/.github/workflows/auto-label-issues.yml`)
  - Action: Auto-label new issues with "needs-triage"
  - Trigger: On issue creation
  - Uses: `actions/github-script@v7`

**Release Process:**
- `npm publish` (with `prepublishOnly` hook building hooks)
- Version managed in `package.json`
- Changelog: `CHANGELOG.md`

## Environment Configuration

**Required env vars:**
- None for core functionality

**Optional env vars:**
- `BRAVE_API_KEY` - Enable web search in research agents
- `CLAUDE_CONFIG_DIR` - Override Claude Code config location
- `GEMINI_CONFIG_DIR` - Override Gemini CLI config location
- `XDG_CONFIG_HOME` - Override OpenCode config location
- `OPENCODE_CONFIG_DIR` - Override OpenCode config (explicit)
- `OPENCODE_CONFIG` - Alternative OpenCode override (dirname used)

**Secrets location:**
- `~/.gsd/brave_api_key` - Alternative to BRAVE_API_KEY env var

## Webhooks & Callbacks

**Incoming:**
- None

**Outgoing:**
- npm registry API (version check)
- Brave Search API (web search)

**Runtime Hooks:**
- Claude Code/Gemini: `settings.json` hooks system
  - `SessionStart` - Trigger update check
  - `Stop` - (available, not currently used by GSD)
  - `SessionStop` - (available, not currently used by GSD)

## Git Workflow Integrations

**Git Operations:**
- Automated commits via `gsd-tools.js commit` command
- Commit attribution handling (`Co-Authored-By:`)
- Commit hash verification for summaries
- Statusline reads workspace git info

**Git-Related Commands:**
- `/gsd:execute-plan` - Creates atomic commits per task
- `verify commits` - Validates commit hashes in summaries
- `commit` command - Creates formatted commits with attribution

**Local Patch Persistence:**
- Detects user-modified GSD files via SHA256 comparison
- Backs up to `gsd-local-patches/` before updates
- `gsd-file-manifest.json` tracks installed file hashes
- `/gsd:reapply-patches` command to restore modifications

## Runtime-Specific Integrations

**Claude Code:**
- Commands: Nested `/gsd:*` namespace
- Agents: `agents/gsd-*.md` files
- Tools: Read, Write, Edit, Bash, Grep, Glob, WebSearch, WebFetch, AskUserQuestion, TodoWrite, Task
- Settings: hooks, statusLine, attribution

**OpenCode:**
- Commands: Flat `/gsd-*` namespace (command flattening)
- Tools: Mapped to lowercase (Read→read, Bash→bash, etc.)
- Special mappings: AskUserQuestion→question, SlashCommand→skill
- Config: `opencode.json` permissions for `get-shit-done/*`
- Settings: disable_ai_attribution for commit handling

**Gemini CLI:**
- Commands: Nested `/gsd:*` namespace (same as Claude)
- Tools: Mapped to snake_case (Read→read_file, Bash→run_shell_command)
- MCP tools: Auto-discovered (excluded from agent definitions)
- Task/agents: Auto-registered as tools (excluded from definitions)
- TOML format: Commands converted from YAML frontmatter to TOML
- Settings: `experimental.enableAgents: true` for custom sub-agents

## Cross-Runtime Compatibility

**Frontmatter Conversion:**
- `install.js` performs runtime-specific conversions:
  - Tool name mapping (PascalCase → lowercase/snake_case)
  - Color format (name → hex for OpenCode)
  - Permission config (OpenCode-specific)
  - Agent format (TOML for Gemini, YAML for others)
  - Strip `<sub>` tags for terminal compatibility

**Path Handling:**
- `~/.claude/` replaced with runtime-specific paths
- Forward slashes for cross-platform compatibility
- Windows-specific process detachment for background tasks

---

*Integration audit: 2026-02-15*
