// Caption and prefilled share links. Text only: the person attaches the image themselves.
import { plural, SHARE_RUN, SHARE_URL, shareCount, shareFacts, type WrappedReport } from "@agentwrapped/core";

export const LANDING_URL = `https://${SHARE_URL}`;

/** "My 2026 with coding agents: The Night Shift. $1,707 at API prices, 18,003 turns. Wrapped offline with npx agent-wrapped" */
export function buildCaption(r: WrappedReport, opts: { redact?: boolean } = {}): string {
  const f = shareFacts(r, opts);
  const when = r.year ? `My ${r.year}` : "My year";
  const facts: string[] = [];
  if (f.hero?.kind === "dollars") facts.push(`${f.atLeast ? "at least " : ""}${f.hero.value} at API prices`);
  else if (f.hero) facts.push(`${f.hero.value} ${f.hero.label.replace(/ with your agents| through your agents/, "")}`);
  if (f.hero?.kind !== "turns" && f.turns > 0)
    facts.push(`${f.turns >= 1e4 ? shareCount(f.turns) : f.turns.toLocaleString("en-US")} ${plural(f.turns, "turn")}`);
  if (f.hero?.kind === "dollars" && f.badge) {
    const back = /Got ([\d.]+×) back/.exec(f.badge[0]);
    if (back) facts.push(`${back[1]} what I paid`);
  }
  const lead = `${when} with coding agents: ${f.persona.name}${f.side ? ` + ${f.side}` : ""}.`;
  const body = facts.length ? ` ${facts.join(", ")}.` : "";
  return `${lead}${body} Wrapped offline with ${SHARE_RUN}`;
}

/**
 * X: the documented web intent, https://x.com/intent/tweet?text= (docs.x.com, "Web Intent").
 * LinkedIn documents no way to prefill post text, only a URL to share (share-offsite?url=), so the LinkedIn
 * link shares the landing page and the person pastes the caption.
 */
export function shareLinks(caption: string): { x: string; linkedin: string } {
  return {
    x: `https://x.com/intent/tweet?text=${encodeURIComponent(caption)}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(LANDING_URL)}`,
  };
}
