import type { AgentConfig as SDKAgentConfig } from "@opencode-ai/sdk";
import { DEFAULT_MODELS, type AgentName, type PluginConfig, type AgentOverrideConfig, type CustomAgentConfig } from "../config";
import { createOrchestratorAgent, type AgentDefinition } from "./orchestrator";
import { createOracleAgent } from "./oracle";
import { createLibrarianAgent } from "./librarian";
import { createExploreAgent } from "./explore";
import { createFrontendAgent } from "./frontend";
import { createDocumentWriterAgent } from "./document-writer";
import { createMultimodalAgent } from "./multimodal";
import { createSimplicityReviewerAgent } from "./simplicity-reviewer";

export type { AgentDefinition } from "./orchestrator";
export { selectAgent, getAutoSelectableAgents, type AgentMatch } from "./selector";

type AgentFactory = (model: string) => AgentDefinition;

function applyOverrides(agent: AgentDefinition, override: AgentOverrideConfig): void {
  if (override.model) agent.config.model = override.model;
  if (override.temperature !== undefined) agent.config.temperature = override.temperature;
  if (override.prompt) agent.config.system = override.prompt;
  if (override.prompt_append) {
    agent.config.system = `${agent.config.system}\n\n${override.prompt_append}`;
  }
}

type SubagentName = Exclude<AgentName, "orchestrator">;
type SubagentInfo = {
  factory: AgentFactory;
  shortDesc: string;
  autoSelect: boolean;
  keywords: string[];
};

/** Short descriptions for each subagent (used in tool descriptions) */
export const SUBAGENT_INFO = {
  explore: {
    factory: createExploreAgent,
    shortDesc: "codebase grep",
    autoSelect: true,
    keywords: ["find", "search", "grep", "locate", "where", "files", "codebase", "scan"],
  },
  librarian: {
    factory: createLibrarianAgent,
    shortDesc: "docs/GitHub",
    autoSelect: true,
    keywords: ["documentation", "docs", "github", "library", "package", "npm", "api reference", "how does", "official"],
  },
  oracle: {
    factory: createOracleAgent,
    shortDesc: "strategy",
    autoSelect: true,
    keywords: ["strategy", "architecture", "design", "approach", "debug", "why", "tradeoff", "decision", "analyze"],
  },
  "frontend-ui-ux-engineer": {
    factory: createFrontendAgent,
    shortDesc: "UI/UX",
    autoSelect: true,
    keywords: ["ui", "ux", "component", "design", "layout", "style", "css", "tailwind", "responsive", "frontend"],
  },
  "document-writer": {
    factory: createDocumentWriterAgent,
    shortDesc: "docs",
    autoSelect: true,
    keywords: ["readme", "documentation", "write docs", "comment", "explain", "document"],
  },
  "multimodal-looker": {
    factory: createMultimodalAgent,
    shortDesc: "image/visual analysis",
    autoSelect: true,
    keywords: ["image", "screenshot", "diagram", "visual", "picture", "photo", "png", "jpg"],
  },
  "code-simplicity-reviewer": {
    factory: createSimplicityReviewerAgent,
    shortDesc: "code review",
    autoSelect: true,
    keywords: ["review", "simplify", "refactor", "clean", "complexity", "yagni", "over-engineering"],
  },
} as const satisfies Record<SubagentName, SubagentInfo>;

/** Generate agent list string for tool descriptions */
export function getAgentListDescription(config?: PluginConfig): string {
  const customAgents = config?.custom_agents ?? {};

  const builtinList = (Object.entries(SUBAGENT_INFO) as [SubagentName, SubagentInfo][])
    .map(([name, { shortDesc }]) => `${name} (${shortDesc})`);

  const customList = Object.entries(customAgents)
    .map(([name, cfg]) => `${name} (${cfg.description})`);

  return [...builtinList, ...customList].join(", ");
}

/** Get list of agent names */
export function getAgentNames(config?: PluginConfig): string[] {
  const customAgents = config?.custom_agents ?? {};
  const builtinNames = Object.keys(SUBAGENT_INFO);
  const customNames = Object.keys(customAgents);

  return [...builtinNames, ...customNames];
}

export function createAgents(config?: PluginConfig): AgentDefinition[] {
  const disabledAgents = new Set(config?.disabled_agents ?? []);
  const agentOverrides = config?.agents ?? {};
  const customAgents = config?.custom_agents ?? {};

  // 1. Gather all built-in sub-agent proto-definitions
  const protoSubAgents = (Object.entries(SUBAGENT_INFO) as [SubagentName, SubagentInfo][]).map(
    ([name, { factory }]) => factory(DEFAULT_MODELS[name])
  );

  // 2. Apply common filtering and overrides to built-in agents
  const builtinSubAgents = protoSubAgents
    .filter((a) => !disabledAgents.has(a.name))
    .map((agent) => {
      const override = agentOverrides[agent.name];
      if (override) {
        applyOverrides(agent, override);
      }
      return agent;
    });

  // 3. Create custom agents from config
  const customSubAgents: AgentDefinition[] = Object.entries(customAgents)
    .filter(([name]) => !disabledAgents.has(name))
    .map(([name, customConfig]) => {
      const agent: AgentDefinition = {
        name,
        description: customConfig.description,
        config: {
          model: customConfig.model,
          temperature: customConfig.temperature ?? 0.7,
          system: customConfig.prompt,
        },
      };

      // Apply overrides if any exist for this custom agent
      const override = agentOverrides[name];
      if (override) {
        applyOverrides(agent, override);
      }

      return agent;
    });

  // 4. Combine all sub-agents
  const allSubAgents = [...builtinSubAgents, ...customSubAgents];

  // 5. Create Orchestrator (with its own overrides)
  const orchestratorModel =
    agentOverrides["orchestrator"]?.model ?? DEFAULT_MODELS["orchestrator"];
  const orchestrator = createOrchestratorAgent(orchestratorModel, allSubAgents);
  const oOverride = agentOverrides["orchestrator"];
  if (oOverride) {
    applyOverrides(orchestrator, oOverride);
  }

  return [orchestrator, ...allSubAgents];
}

export function getAgentConfigs(config?: PluginConfig): Record<string, SDKAgentConfig> {
  const agents = createAgents(config);
  return Object.fromEntries(agents.map((a) => [a.name, a.config]));
}
