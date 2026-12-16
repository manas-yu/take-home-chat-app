// Cleaning rules applied while loading Cricsheet data. Kept in one place so
// the loader, the tools and the tests all agree on them.

// Franchises that were renamed (or re-spelled) map to their current name.
// Deccan Chargers -> Sunrisers Hyderabad and Gujarat Lions -> Gujarat Titans
// are NOT mapped: those were different franchises, not renames.
export const TEAM_ALIASES: Record<string, string> = {
  "Delhi Daredevils": "Delhi Capitals",
  "Kings XI Punjab": "Punjab Kings",
  "Royal Challengers Bangalore": "Royal Challengers Bengaluru",
  "Rising Pune Supergiants": "Rising Pune Supergiant",
};

export function normalizeTeam(name: string): string {
  return TEAM_ALIASES[name] ?? name;
}

// Venues appear with and without a city suffix, and some grounds were renamed.
// Drop everything after the first comma, then apply renames.
export const VENUE_ALIASES: Record<string, string> = {
  "M.Chinnaswamy Stadium": "M Chinnaswamy Stadium",
  "Feroz Shah Kotla": "Arun Jaitley Stadium",
  "Sardar Patel Stadium": "Narendra Modi Stadium",
  "Punjab Cricket Association Stadium": "Punjab Cricket Association IS Bindra Stadium",
  "Sheikh Zayed Stadium": "Zayed Cricket Stadium",
};

export function normalizeVenue(name: string): string {
  const base = name.split(",")[0].trim();
  return VENUE_ALIASES[base] ?? base;
}

// Cricsheet labels some seasons "2007/08", "2009/10", "2020/21", but every
// season's matches fall in a single calendar year, so use the match year.
export function seasonFromDate(isoDate: string): number {
  return Number(isoDate.slice(0, 4));
}

// "12.3" -> over 13 (1-based), ball 3. Split the string: "0.10" must stay ball 10.
export function parseBall(ball: string): { over: number; ballInOver: number } {
  const [o, b] = ball.split(".");
  return { over: Number(o) + 1, ballInOver: Number(b) };
}

export function phaseOf(over: number): "powerplay" | "middle" | "death" {
  if (over <= 6) return "powerplay";
  if (over <= 15) return "middle";
  return "death";
}
