import { TEAMS, teamName } from "@/lib/teams";

export function Flag({ code, size = 22 }: { code?: string | null; size?: number }) {
  if (!code) return null;
  const known = TEAMS.some((t) => t.code === code);
  const h = Math.round((size * 3) / 4);
  if (!known || code === "wi") {
    return <span className="flag-badge" style={{ width: size, height: h, fontSize: Math.max(8, h * 0.5) }} title={teamName(code)}>{(code === "wi" ? "WI" : code.slice(0, 2)).toUpperCase()}</span>;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="flag" src={`/flags/${code}.svg`} alt={teamName(code)} width={size} height={h} />;
}

/** Pakistan [flag] v [flag] England; falls back to the plain title for matches without teams. */
export function Matchup({ home, away, title, size = 22, category }: { home?: string | null; away?: string | null; title: string; size?: number; category?: string | null }) {
  const sfx = category === "women" ? " Women" : "";
  if (!home || !away) return <>{title}</>;
  return (
    <span className="matchup">
      <span className="side"><Flag code={home} size={size} />{teamName(home)}{sfx}</span>
      <span className="vs">v</span>
      <span className="side"><Flag code={away} size={size} />{teamName(away)}{sfx}</span>
    </span>
  );
}
