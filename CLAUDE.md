# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What This Project Does

oh-my-opencode-slim is an OpenCode plugin that provides multi-agent orchestration capabilities. It implements a "Hub and Spoke" architecture where a central Orchestrator agent delegates tasks to specialized sub-agents (Explorer, Oracle, Librarian, Frontend Designer, Document Writer, etc.), with optional background task execution and tmux integration for real-time visibility.

## Build and Development Commands

```bash
# Build the plugin
bun run build

# Type checking
bun run typecheck

# Run tests
bun test

# Build and start OpenCode with the plugin
bun run dev

# CLI installation
bunx oh-my-opencode-slim install
```

The build process uses Bun to compile TypeScript to ESM format and generates type declarations.

## Core Architecture

### Plugin Entry Point
- **File**: `src/index.ts`
- The plugin exports: agents, tools, MCP server configs, and config modifiers
- The `orchestrator` is set as the default agent via the `config()` function
- All agent definitions are dynamically generated from factories and merged into OpenCode's config

### Agent System
- **Location**: `src/agents/`
- Each agent is a factory function returning an `AgentDefinition` with: `name`, `description`, `config` (model, temperature, system prompt)
- The Orchestrator (`src/agents/orchestrator.ts`) is the main agent; all others are sub-agents
- Sub-agents are listed in `SUBAGENT_INFO` in `src/agents/index.ts` with short descriptions
- Agent overrides from user config are applied via `applyOverrides()` which modifies model, temperature, prompt, or appends to prompt
- The Orchestrator's prompt is dynamically generated to include all available sub-agents

### Configuration System
- **Schema**: `src/config/schema.ts` - Zod schemas for type-safe config
- **Constants**: `src/config/constants.ts` - Polling intervals, timeouts
- **Loader**: `src/config/loader.ts` - Reads from `~/.config/opencode/oh-my-opencode-slim.json` and `.opencode/oh-my-opencode-slim.json`, merges them
- **User config options**:
  - `agents`: Per-agent overrides (model, temperature, prompt, prompt_append, disable)
  - `custom_agents`: Define new agents entirely in config with model, description, prompt, temperature, auto_select, and keywords
  - `disabled_agents`: Array of agent names to exclude
  - `disabled_mcps`: Array of MCP names to exclude
  - `tmux`: Tmux integration settings (enabled, layout, main_pane_size)

### Custom Agents
- **Location**: Defined in user config under `custom_agents`
- Custom agents are created at runtime from config and merged with built-in agents
- Custom agents automatically appear in the orchestrator's agent table
- Example custom agent config:
```json
{
  "custom_agents": {
    "agent-name": {
      "model": "provider/model-name",
      "description": "Short description for orchestrator",
      "prompt": "Full system prompt for the agent",
      "temperature": 0.7,
      "auto_select": true,
      "keywords": ["keyword1", "keyword2", "keyword3"]
    }
  }
}
```

### Agent Auto-Selection System
- **Location**: `src/agents/selector.ts`
- The `background_task` tool can auto-select the best agent based on task keywords
- Each agent (built-in and custom) has metadata:
  - `autoSelect`: Boolean flag indicating if agent can be auto-selected (default: true for built-in, configurable for custom)
  - `keywords`: Array of trigger words that score matches for auto-selection
- **How it works**:
  1. When `background_task` is called without an `agent` parameter, `selectAgent()` is invoked
  2. The task prompt is analyzed against all agents' keywords (case-insensitive)
  3. Each keyword match adds 1 point to the agent's score
  4. The highest-scoring agent is selected
  5. If no matches, returns null (error shown to orchestrator)
- **Built-in agent keywords**:
  - `explore`: find, search, grep, locate, where, files, codebase, scan
  - `librarian`: documentation, docs, github, library, package, npm, api reference
  - `oracle`: strategy, architecture, design, approach, debug, why, tradeoff, decision, analyze
  - `frontend-ui-ux-engineer`: ui, ux, component, design, layout, style, css, tailwind, responsive, frontend
  - `document-writer`: readme, documentation, write docs, comment, explain, document
  - `multimodal-looker`: image, screenshot, diagram, visual, picture, photo, png, jpg
  - `code-simplicity-reviewer`: review, simplify, refactor, clean, complexity, yagni, over-engineering
- **Custom agent keywords**: Defined in config via `keywords` array
- When auto-selected, the tool output includes "Auto-selected: {agent-name}"

### Background Task Management
- **Manager**: `src/features/background-manager.ts`
- **Tools**: `src/tools/background.ts` - Exposes `background_task`, `background_output`, `background_cancel`
- Tasks are spawned as child OpenCode sessions using the SDK's session API
- Polling mechanism checks session status and retrieves messages when idle
- Task lifecycle: pending → running → completed/failed
- Each task gets a unique ID (`bg_<random>`) and tracks sessionId, status, result, timestamps
- **Agent parameter is optional** in `background_task` - if not provided, the system auto-selects based on keywords
- Auto-selection uses `selectAgent()` from `src/agents/selector.ts` which scores agents by keyword matches

### Tmux Integration
- **Session Manager**: `src/features/tmux-session-manager.ts`
- Spawns new tmux panes for background tasks and OpenCode's built-in Task tool
- Listens to session creation events via the plugin's `event()` hook
- Automatically closes panes when sessions become idle (via polling)
- Respects user's configured layout (main-vertical, main-horizontal, tiled, etc.)
- Requires OpenCode HTTP server enabled on port 4096

### Tools System
- **Location**: `src/tools/`
- Tools use the `@opencode-ai/plugin` SDK's `tool()` function
- Notable tools:
  - **Background tools**: Task delegation (`background_task`, `background_output`, `background_cancel`)
  - **LSP tools**: Code intelligence (`lsp_goto_definition`, `lsp_find_references`, `lsp_diagnostics`, `lsp_rename`)
  - **Search tools**: Fast code search (`grep` via ripgrep, `ast_grep_search`, `ast_grep_replace`)
  - **Quota tool**: Antigravity API quota checking (`antigravity_quota`)
  - **Skill tools**: Skill loading and MCP integration (`skill`, `skill_mcp`)

### Skills System
- **Location**: `src/tools/skill/`
- Skills combine MCP servers with specialized instructions
- `SkillMcpManager` is a singleton that manages MCP server lifecycle for skills
- Playwright skill (`builtin.ts`) provides browser automation capabilities
- Skills can dynamically spawn and dispose of MCP server connections

### MCP (Model Context Protocol) Servers
- **Location**: `src/mcp/`
- Built-in MCPs enabled by default:
  - `websearch` (Exa AI): Real-time web search
  - `context7`: Official library documentation
  - `grep_app`: GitHub code search
- Each MCP is a `RemoteMcpConfig` with type, URL, enabled flag, and optional headers
- MCPs can be disabled via user config (`disabled_mcps` array)

## Adding New Components

### Adding a New Agent (Code-Based)
1. Create `src/agents/my-agent.ts` with a factory function returning `AgentDefinition`
2. Register in `src/agents/index.ts` in the `SUBAGENT_INFO` object with `autoSelect` and `keywords`
3. Add to `AgentName` type in `src/config/schema.ts`
4. Add default model in `DEFAULT_MODELS` in `src/config/schema.ts`
5. The agent will automatically appear in the Orchestrator's prompt and be available for delegation

### Adding a New Agent (Config-Based)
Add to user config at `~/.config/opencode/oh-my-opencode-slim.json`:
```json
{
  "custom_agents": {
    "my-agent": {
      "model": "provider/model-name",
      "description": "Brief description shown to orchestrator",
      "prompt": "Full system prompt defining the agent's role and behavior",
      "temperature": 0.7,
      "auto_select": true,
      "keywords": ["trigger", "words", "for", "auto", "selection"]
    }
  }
}
```
No code changes required - the agent is created at runtime and merged with built-in agents.

### Adding a New Tool
1. Create `src/tools/my-tool.ts` using the `tool()` function from `@opencode-ai/plugin`
2. Export from `src/tools/index.ts`
3. Add to the `tool` object in `src/index.ts`

### Adding a New MCP
1. Create `src/mcp/my-mcp.ts` exporting a `RemoteMcpConfig`
2. Import and add to `allBuiltinMcps` in `src/mcp/index.ts`
3. Add the MCP name to `McpNameSchema` in `src/config/schema.ts`

## Important Implementation Details

### Agent Override Precedence
User config overrides take precedence over defaults. The override system supports:
- Replacing the entire prompt (`prompt`)
- Appending to the prompt (`prompt_append`)
- Changing model and temperature
- Completely disabling an agent (`disable: true`)

### Custom Agent Creation Flow
1. Config is loaded from user/project config files via `loadPluginConfig()`
2. `createAgents()` in `src/agents/index.ts` is called with the config
3. Built-in agents are created from `SUBAGENT_INFO` factories
4. Custom agents are created from `config.custom_agents` entries
5. Both lists are merged, filtered by `disabled_agents`, and overrides applied
6. The orchestrator is created last with all sub-agents in its prompt
7. All agents are exported and registered with OpenCode

### Agent Auto-Selection Flow
1. Orchestrator calls `background_task()` without specifying `agent` parameter
2. `selectAgent(prompt, config)` is invoked with the task prompt
3. Prompt is normalized to lowercase for case-insensitive matching
4. Each agent's keywords are checked against the prompt
5. Scoring: +1 point per keyword match
6. Candidates are sorted by score (highest first)
7. Top-scoring agent is returned with match reason
8. Tool output indicates "Auto-selected: {agent-name}"
9. If no matches found, returns null and shows error listing available agents

### Session Lifecycle
- Parent sessions spawn child sessions for background tasks
- Child sessions have titles like "Background: <description>"
- Sessions are polled at `POLL_INTERVAL_BACKGROUND_MS` (1000ms) when tasks are running
- Session status must be "idle" before messages can be retrieved
- Assistant messages are extracted from parts with type "text" or "reasoning"

### Tmux Pane Management
- Panes are created via HTTP POST to `localhost:4096/tmux/spawn`
- Pane layout is automatically adjusted after spawning
- Panes are closed via HTTP POST to `localhost:4096/tmux/close-pane/<paneId>`
- A 500ms delay is added after spawning panes (if tmux enabled) to ensure the pane is ready before sending prompts

### CLI Installation Flow
The CLI (`src/cli/install.ts`) performs:
1. OpenCode installation check
2. Interactive or non-interactive configuration
3. Plugin registration in `~/.config/opencode/opencode.json`
4. Auth plugin configuration (if Antigravity)
5. Provider configuration (Antigravity/OpenAI/Cerebras)
6. HTTP server configuration (if tmux enabled)
7. Writing plugin config to `~/.config/opencode/oh-my-opencode-slim.json`

### Model Routing
Default models are tuned for Antigravity's model routing:
- Orchestrator: `google/claude-opus-4-5-thinking` (powerful, slow)
- Oracle: `openai/gpt-5.2-codex` (strategic analysis)
- Librarian: `google/gemini-3-flash` (fast external lookups)
- Explorer: `cerebras/zai-glm-4.6` (ultra-fast code search)
- Frontend/Document Writer/Multimodal: `google/gemini-3-flash` (fast, specialized)
- Code Simplifier: `google/claude-opus-4-5-thinking` (thorough review)

## Testing and Verification

When modifying agent definitions or tool implementations:
- Build with `bun run build` to ensure no TypeScript errors
- Test in OpenCode by running `bun run dev`
- Verify agent delegation by checking that background tasks spawn correctly
- For tmux changes, test inside tmux and verify panes spawn/close properly
- For config changes, test with both user-level and project-level config files
