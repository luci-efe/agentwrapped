export function compact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e12) return `${trim(n / 1e12)}T`;
  if (a >= 1e9) return `${trim(n / 1e9)}B`;
  if (a >= 1e6) return `${trim(n / 1e6)}M`;
  if (a >= 1e4) return `${trim(n / 1e3)}k`;
  return Math.round(n).toLocaleString("en-US");
}
const trim = (x: number) => (Math.abs(x) >= 100 ? Math.round(x).toString() : x.toFixed(1).replace(/\.0$/, ""));

export function usd(n: number): string {
  if (n >= 10_000) return `$${compact(n)}`;
  if (n >= 100) return `$${Math.round(n).toLocaleString("en-US")}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n > 0) return `$${n.toFixed(2) === "0.00" ? "0.01" : n.toFixed(2)}`;
  return "$0";
}

export const pct = (x: number) => `${Math.round(x * 100)}%`;

/** "1 turn", "2 turns": the word for a count (rounded the way it prints). */
export const plural = (n: number, one: string, many = `${one}s`) => (Math.round(n) === 1 ? one : many);

export function hourLabel(h: number): string {
  const s = h % 12 === 0 ? 12 : h % 12;
  return `${s} ${h < 12 ? "AM" : "PM"}`;
}

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function minutes(ms: number): string {
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}
