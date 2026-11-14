export interface Team { code: string; name: string }
// code = flag file in /public/flags (ISO 3166 / flag-icons). West Indies has no flag file; it falls back to a badge.
export const TEAMS: Team[] = [
  { code: "pk", name: "Pakistan" }, { code: "in", name: "India" }, { code: "gb-eng", name: "England" },
  { code: "au", name: "Australia" }, { code: "za", name: "South Africa" }, { code: "nz", name: "New Zealand" },
  { code: "lk", name: "Sri Lanka" }, { code: "bd", name: "Bangladesh" }, { code: "af", name: "Afghanistan" },
  { code: "zw", name: "Zimbabwe" }, { code: "ie", name: "Ireland" }, { code: "wi", name: "West Indies" },
  { code: "ae", name: "UAE" }, { code: "nl", name: "Netherlands" }, { code: "np", name: "Nepal" },
  { code: "om", name: "Oman" }, { code: "us", name: "USA" }, { code: "gb-sct", name: "Scotland" },
];
export const teamName = (code?: string | null) => TEAMS.find((t) => t.code === code)?.name ?? "";

export const FORMATS = [
  { value: "test", label: "Test" }, { value: "odi", label: "ODI" }, { value: "t20i", label: "T20I" },
  { value: "t10", label: "T10" }, { value: "domestic", label: "Domestic" },
] as const;
export const formatLabel = (v?: string | null) => FORMATS.find((f) => f.value === v)?.label ?? "";

const ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th"];
export const ordinal = (n: number) => ORD[n] ?? `${n}th`;

/** "Pakistan v England · 1st Test" */
export function matchTitle(home: string, away: string, format: string, number: number | null, category = "men"): string {
  const sfx = category === "women" ? " Women" : "";
  const teams = [teamName(home), teamName(away)].filter(Boolean).map((n) => n + sfx).join(" v ");
  const fmt = [number ? ordinal(number) : "", formatLabel(format)].filter(Boolean).join(" ");
  return [teams, fmt].filter(Boolean).join(" · ");
}
