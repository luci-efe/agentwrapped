/** Turns raw user text into a prompt we can count, or null when it is not something a human typed. */
export function cleanPrompt(raw: string): string | null {
  let t = raw.trim();
  if (!t) return null;
  const cmd = t.match(/<command-name>\s*([^<\s]+)\s*<\/command-name>/);
  if (cmd) return cmd[1].startsWith("/") ? cmd[1] : `/${cmd[1]}`;
  if (
    /^(<local-command-|<bash-|Caveat:|\[Request interrupted|<user_instructions>|<environment_context>|<user_shell_command>|<turn_aborted>|<subagent_notification>|<task-notification>)/i.test(
      t,
    )
  )
    return null;
  // Drop injected reminder blocks some clients append to the user's text.
  t = t
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/<environment_context>[\s\S]*?<\/environment_context>/g, "")
    .trim();
  if (!t || t.startsWith("<")) return null;
  return t;
}

export function normalizePrompt(t: string): string {
  return t
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[.!?¡¿]+$/g, "")
    .trim();
}

const SECRET_PATTERNS: RegExp[] = [
  /sk-[A-Za-z0-9_-]{16,}/g,
  /gh[pousr]_[A-Za-z0-9]{20,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /xox[abpr]-[A-Za-z0-9-]{10,}/g,
  /AIza[0-9A-Za-z_-]{30,}/g,
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /[A-Za-z0-9+/_-]{32,}={0,2}/g,
  /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g,
  /https?:\/\/\S+/g,
  /(?:\/Users|\/home)\/[^\s/]+/g,
];

/** Hides anything that looks like a key, token, email, URL or home path before a prompt reaches a card. */
export function scrubPrompt(t: string, max = 90): string {
  let s = t.replace(/\s+/g, " ").trim();
  for (const re of SECRET_PATTERNS) s = s.replace(re, "•••");
  if (s.length > max) s = `${s.slice(0, max - 1).trimEnd()}…`;
  return s;
}
