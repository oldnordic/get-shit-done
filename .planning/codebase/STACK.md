# Technology Stack

**Analysis Date:** 2026-02-15

## Languages

**Primary:**
- JavaScript (Node.js) - Installer script (`bin/install.js`), CLI tools (`hooks/*.js`), build scripts
- Markdown - All commands, agents, workflows, templates, and reference documentation

**Secondary:**
- YAML - GitHub Actions workflows (`.github/workflows/*.yml`)
- JSON - Configuration files (`.planning/config.json`, `package.json`)

## Runtime

**Environment:**
- Node.js >= 16.7.0 (specified in `package.json` engines field)

**Package Manager:**
- npm (inferred from `package-lock.json` presence)
- Lockfile: `package-lock.json` (present, version 3)

## Frameworks

**Core:**
- None (pure Node.js + markdown-based skill system)

**Testing:**
- Node.js built-in test runner (`node --test`) - Used for `get-shit-done/bin/gsd-tools.test.js`

**Build/Dev:**
- esbuild ^0.24.0 - Used for bundling hooks during build process
- Custom build script: `scripts/build-hooks.js` - Copies hooks to `hooks/dist/`

## Key Dependencies

**Runtime Dependencies:**
- None (zero runtime dependencies - pure Node.js standard library)

**Development Dependencies:**
- esbuild ^0.24.0 - Bundler for hook scripts

## CLI Tools

**Internal CLI Utility:**
- `get-shit-done/bin/gsd-tools.js` - Core CLI utility (161KB) for GSD workflow operations
  - State management (load, update, patch)
  - Model resolution for agents
  - Phase operations (add, insert, remove, complete)
  - Roadmap operations
  - Milestone operations
  - Frontmatter CRUD
  - Verification suite
  - Template filling
  - Git commit automation
  - Web search via Brave API (optional)
  - Progress tracking

**Hooks:**
- `hooks/gsd-check-update.js` - Background update checker (runs via SessionStart hook)
- `hooks/gsd-statusline.js` - Custom statusline showing model, task, directory, context usage

## Configuration

**Environment:**
- `CLAUDE_CONFIG_DIR` - Claude Code config directory (default: `~/.claude`)
- `GEMINI_CONFIG_DIR` - Gemini CLI config directory (default: `~/.gemini`)
- `XDG_CONFIG_HOME` - OpenCode follows XDG spec (default: `~/.config/opencode`)
- `BRAVE_API_KEY` - Optional: For web search functionality

**Build:**
- `scripts/build-hooks.js` - Build script (copies hooks to dist)
- `package.json` scripts:
  - `build:hooks` - Run hook build
  - `prepublishOnly` - Auto-build hooks before npm publish
  - `test` - Run Node.js test suite

**Project Config:**
- `get-shit-done/templates/config.json` - Default GSD configuration template
  - Mode, depth, workflow settings
  - Planning preferences
  - Parallelization options
  - Gate confirmations
  - Safety settings

## Platform Requirements

**Development:**
- Node.js >= 16.7.0
- npm (for install/build)
- Git (for version control and GSD git operations)

**Production (Target Runtimes):**
- Claude Code (Anthropic's AI coding assistant)
- OpenCode (open-source AI coding assistant)
- Gemini CLI (Google's Gemini CLI tool)

**Supported Platforms:**
- Linux, macOS, Windows (install.js has Windows-specific handling)

## File Structure Patterns

**Markdown-Based Architecture:**
- `commands/gsd/*.md` - User-facing slash commands
- `agents/*.md` - AI agent definitions with YAML frontmatter
- `get-shit-done/templates/*.md` - Template files for planning docs
- `get-shit-done/workflows/*.md` - Multi-step workflow orchestrators
- `get-shit-done/references/*.md` - Reference documentation

**Frontmatter Schema:**
All markdown files use YAML frontmatter with fields like:
- `name` - Command/agent identifier
- `description` - Help text
- `tools` - Allowed tools (comma-separated or array)
- `color` - UI color (OpenCode requires hex, Claude accepts names)
- `allowed-tools` - Alternative tool specification format

---

*Stack analysis: 2026-02-15*
