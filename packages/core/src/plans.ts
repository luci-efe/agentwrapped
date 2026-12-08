import type { Agent } from "./types";

export interface Plan {
  label: string;
  /** US list price per month, in dollars. */
  monthly: number;
  /** The harness this plan pays for, when it is tied to one. */
  agent?: Agent;
}

export interface ResolvedPlan {
  id: string;
  label: string;
  monthly: number;
}

/**
 * Flat subscription plans, keyed by canonical id.
 * Monthly US list price as of Dec 2026, check yours: annual billing, taxes, regional pricing and team seats differ.
 */
export const PLANS: Record<string, Plan> = {
  "claude-pro": { label: "Claude Pro", monthly: 20, agent: "claude" },
  "claude-max-100": { label: "Claude Max 5x", monthly: 100, agent: "claude" },
  "claude-max-200": { label: "Claude Max 20x", monthly: 200, agent: "claude" },
  "chatgpt-plus": { label: "ChatGPT Plus", monthly: 20, agent: "codex" },
  "chatgpt-pro": { label: "ChatGPT Pro", monthly: 200, agent: "codex" },
  "cursor-pro": { label: "Cursor Pro", monthly: 20, agent: "cursor" },
};

/** Short names people type, mapped to a PLANS id. */
export const PLAN_ALIASES: Record<string, string> = {
  pro: "claude-pro",
  max100: "claude-max-100",
  max200: "claude-max-200",
  plus: "chatgpt-plus",
  "chatgpt-pro200": "chatgpt-pro",
};

/**
 * Turns a plan spec into plans: a comma list of ids or aliases ("max200,plus"),
 * or a custom monthly figure ("$150" or "150"). Returns null when any part is unknown or empty.
 */
export function resolvePlan(spec: string): ResolvedPlan[] | null {
  const parts = spec
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (!parts.length) return null;
  const out: ResolvedPlan[] = [];
  for (const p of parts) {
    const custom = p.match(/^\$?\s*(\d+(?:\.\d+)?)$/);
    if (custom) {
      const monthly = Number(custom[1]);
      if (!(monthly > 0)) return null;
      out.push({ id: "custom", label: `$${monthly}/month plan`, monthly });
      continue;
    }
    const id = PLANS[p] ? p : PLAN_ALIASES[p];
    if (!id) return null;
    out.push({ id, label: PLANS[id].label, monthly: PLANS[id].monthly });
  }
  return out;
}
