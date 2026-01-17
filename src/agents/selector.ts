import type { PluginConfig, CustomAgentConfig } from "../config";
import { SUBAGENT_INFO } from "./index";

export interface AgentMatch {
  agent: string;
  score: number;
  reason: string;
}

/**
 * Auto-select the best agent for a given task based on keywords and patterns
 */
export function selectAgent(prompt: string, config?: PluginConfig): AgentMatch | null {
  const normalizedPrompt = prompt.toLowerCase();
  const candidates: AgentMatch[] = [];

  // Check built-in agents
  for (const [name, info] of Object.entries(SUBAGENT_INFO)) {
    if (!info.autoSelect) continue;

    let score = 0;
    const matchedKeywords: string[] = [];

    for (const keyword of info.keywords) {
      if (normalizedPrompt.includes(keyword.toLowerCase())) {
        score += 1;
        matchedKeywords.push(keyword);
      }
    }

    if (score > 0) {
      candidates.push({
        agent: name,
        score,
        reason: `Matched keywords: ${matchedKeywords.join(", ")}`,
      });
    }
  }

  // Check custom agents
  const customAgents = config?.custom_agents ?? {};
  for (const [name, agentConfig] of Object.entries(customAgents)) {
    // Skip if auto_select is explicitly disabled
    if (agentConfig.auto_select === false) continue;

    const keywords = agentConfig.keywords ?? [];
    let score = 0;
    const matchedKeywords: string[] = [];

    for (const keyword of keywords) {
      if (normalizedPrompt.includes(keyword.toLowerCase())) {
        score += 1;
        matchedKeywords.push(keyword);
      }
    }

    if (score > 0) {
      candidates.push({
        agent: name,
        score,
        reason: `Matched keywords: ${matchedKeywords.join(", ")}`,
      });
    }
  }

  // Return the highest scoring agent
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0];
}

/**
 * Get all agents that can be auto-selected
 */
export function getAutoSelectableAgents(config?: PluginConfig): string[] {
  const agents: string[] = [];

  // Built-in agents
  for (const [name, info] of Object.entries(SUBAGENT_INFO)) {
    if (info.autoSelect) {
      agents.push(name);
    }
  }

  // Custom agents
  const customAgents = config?.custom_agents ?? {};
  for (const [name, agentConfig] of Object.entries(customAgents)) {
    if (agentConfig.auto_select !== false) {
      agents.push(name);
    }
  }

  return agents;
}
