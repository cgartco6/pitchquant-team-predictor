export interface FixtureSample {
  competition: string;
  scored: number;
  conceded: number;
}

export interface ProviderResult {
  provider: "goal-api" | "football-data" | "football-charts" | "none";
  competition: string;
  homeSamples: FixtureSample[];
  awaySamples: FixtureSample[];
  warnings: string[];
}

function normalizeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(fc|afc|sc|cf|utd|united|city|town|rovers|wanderers)\b/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function namesMatch(a: string, b: string): boolean {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  return na === nb || na.includes(nb) || nb.includes(na);
}

// ---------------------------------------------------------------------------
// 1. GOAL API (Primary) — Bearer token, 1,000 req/day
// ---------------------------------------------------------------------------
async function fetchFromGoalApi(
  homeTeam: string,
  awayTeam: string,
  season: number
): Promise<{ ok: boolean; data?: Omit<ProviderResult, "warnings">; reason?: string }> {
  const apiKey = process.env.GOAL_API_KEY?.trim();
  if (!apiKey) return { ok: false, reason: "GOAL_API_KEY missing" };

  const headers = { Authorization: `Bearer ${apiKey}` };
  const baseUrl = "https://goal-api.com/api/v1";

  try {
    const [homeRes, awayRes] = await Promise.all([
      fetch(`${baseUrl}/teams?search=${encodeURIComponent(homeTeam)}`, { headers, cache: "no-store" }),
      fetch(`${baseUrl}/teams?search=${encodeURIComponent(awayTeam)}`, { headers, cache: "no-store" }),
    ]);

    if (homeRes.status === 429 || awayRes.status === 429) {
      return { ok: false, reason: "GOAL API rate limit hit (429)" };
    }
    if (homeRes.status === 401 || homeRes.status === 403 || awayRes.status === 401 || awayRes.status === 403) {
      return { ok: false, reason: "GOAL API auth failed (401/403)" };
    }
    if (!homeRes.ok || !awayRes.ok) {
      return { ok: false, reason: `GOAL API HTTP ${homeRes.status}/${awayRes.status}` };
    }

    const remaining = Number(homeRes.headers.get("x-ratelimit-remaining") ?? "999");
    if (Number.isFinite(remaining) && remaining <= 5) {
      return { ok: false, reason: `GOAL API quota nearly exhausted (${remaining} left)` };
    }

    const homeJson = (await homeRes.json()) as { data?: Array<{ id?: number | string; name?: string }> };
    const awayJson = (await awayRes.json()) as { data?: Array<{ id?: number | string; name?: string }> };

    const homeId = homeJson.data?.find((t) => t.name && namesMatch(t.name, homeTeam))?.id ?? homeJson.data?.[0]?.id;
    const awayId = awayJson.data?.find((t) => t.name && namesMatch(t.name, awayTeam))?.id ?? awayJson.data?.[0]?.id;

    if (!homeId || !awayId) {
      return { ok: false, reason: "GOAL API could not match both team names" };
    }

    const [hfRes, afRes] = await Promise.all([
      fetch(`${baseUrl}/fixtures?team_id=${homeId}&season=${season}&status=FT&limit=10`, { headers, cache: "no-store" }),
      fetch(`${baseUrl}/fixtures?team_id=${awayId}&season=${season}&status=FT&limit=10`, { headers, cache: "no-store" }),
    ]);

    if (!hfRes.ok || !afRes.ok) {
      return { ok: false, reason: `GOAL API fixtures HTTP ${hfRes.status}/${afRes.status}` };
    }

    type GoalFixture = {
      league?: { name?: string };
      home_team?: { id?: number | string };
      goals?: { home?: number | null; away?: number | null };
    };

    const parse = (rows: GoalFixture[] | undefined, teamId: number | string): FixtureSample[] =>
      (rows ?? [])
        .filter((f) => typeof f.goals?.home === "number" && typeof f.goals?.away === "number")
        .map((f) => {
          const isHome = String(f.home_team?.id) === String(teamId);
          const hg = f.goals?.home ?? 0;
          const ag = f.goals?.away ?? 0;
          return {
            competition: f.league?.name ?? "GOAL API",
            scored: isHome ? hg : ag,
            conceded: isHome ? ag : hg,
          };
        });

    const hfJson = (await hfRes.json()) as { data?: GoalFixture[] };
    const afJson = (await afRes.json()) as { data?: GoalFixture[] };
    const homeSamples = parse(hfJson.data, homeId);
    const awaySamples = parse(afJson.data, awayId);

    if (homeSamples.length === 0 && awaySamples.length === 0) {
      return { ok: false, reason: "GOAL API returned 0 finished fixtures" };
    }

    return {
      ok: true,
      data: {
        provider: "goal-api",
        competition: homeSamples[0]?.competition ?? awaySamples[0]?.competition ?? "GOAL API",
        homeSamples,
        awaySamples,
      },
    };
  } catch {
    return { ok: false, reason: "GOAL API network error" };
  }
}

// ---------------------------------------------------------------------------
// 2. football-data.org (Secondary) — X-Auth-Token, 10 req/min
// ---------------------------------------------------------------------------
async function fetchFromFootballData(
  homeTeam: string,
  awayTeam: string
): Promise<{ ok: boolean; data?: Omit<ProviderResult, "warnings">; reason?: string }> {
  const apiKey = process.env.FOOTBALL_DATA_API_KEY?.trim();
  if (!apiKey) return { ok: false, reason: "FOOTBALL_DATA_API_KEY missing" };

  const headers = { "X-Auth-Token": apiKey };
  // Free-tier competitions that cover Millwall (ELC) & Wolves (PL) plus major European leagues
  const competitions = ["PL", "ELC", "BL1", "SA", "PD", "FL1"];

  try {
    const findTeamMatches = async (teamQuery: string): Promise<FixtureSample[]> => {
      for (const code of competitions) {
        const teamsRes = await fetch(`https://api.football-data.org/v4/competitions/${code}/teams`, {
          headers,
          cache: "no-store",
        });

        if (teamsRes.status === 429) throw new Error("RATE_LIMIT");
        if (teamsRes.status === 401 || teamsRes.status === 403) throw new Error("AUTH");
        if (!teamsRes.ok) continue;

        const teamsJson = (await teamsRes.json()) as {
          competition?: { name?: string };
          teams?: Array<{ id?: number; name?: string; shortName?: string; tla?: string }>;
        };

        const match = (teamsJson.teams ?? []).find(
          (t) =>
            (t.name && namesMatch(t.name, teamQuery)) ||
            (t.shortName && namesMatch(t.shortName, teamQuery)) ||
            (t.tla && t.tla.toLowerCase() === teamQuery.toLowerCase())
        );

        if (!match?.id) continue;

        const matchesRes = await fetch(
          `https://api.football-data.org/v4/teams/${match.id}/matches?status=FINISHED&limit=10`,
          { headers, cache: "no-store" }
        );
        if (!matchesRes.ok) return [];

        const matchesJson = (await matchesRes.json()) as {
          matches?: Array<{
            competition?: { name?: string };
            homeTeam?: { id?: number };
            score?: { fullTime?: { home?: number | null; away?: number | null } };
          }>;
        };

        return (matchesJson.matches ?? [])
          .filter(
            (m) =>
              typeof m.score?.fullTime?.home === "number" &&
              typeof m.score?.fullTime?.away === "number"
          )
          .map((m) => {
            const isHome = m.homeTeam?.id === match.id;
            const hg = m.score?.fullTime?.home ?? 0;
            const ag = m.score?.fullTime?.away ?? 0;
            return {
              competition: m.competition?.name ?? teamsJson.competition?.name ?? code,
              scored: isHome ? hg : ag,
              conceded: isHome ? ag : hg,
            };
          });
      }
      return [];
    };

    const [homeSamples, awaySamples] = await Promise.all([
      findTeamMatches(homeTeam),
      findTeamMatches(awayTeam),
    ]);

    if (homeSamples.length === 0 && awaySamples.length === 0) {
      return { ok: false, reason: "football-data.org returned 0 finished matches" };
    }

    return {
      ok: true,
      data: {
        provider: "football-data",
        competition: homeSamples[0]?.competition ?? awaySamples[0]?.competition ?? "football-data.org",
        homeSamples,
        awaySamples,
      },
    };
  } catch (err) {
    if (err instanceof Error && err.message === "RATE_LIMIT") {
      return { ok: false, reason: "football-data.org rate limit hit (429)" };
    }
    if (err instanceof Error && err.message === "AUTH") {
      return { ok: false, reason: "football-data.org auth failed (401/403)" };
    }
    return { ok: false, reason: "football-data.org network error" };
  }
}

// ---------------------------------------------------------------------------
// 3. Football Charts (Safety Net) — 200 req/day (works keyless at 25/day)
// ---------------------------------------------------------------------------
async function fetchFromFootballCharts(
  homeTeam: string,
  awayTeam: string
): Promise<{ ok: boolean; data?: Omit<ProviderResult, "warnings">; reason?: string }> {
  const apiKey = process.env.FOOTBALL_CHARTS_API_KEY?.trim();
  const headers: Record<string, string> = apiKey ? { "x-api-key": apiKey } : {};

  try {
    const query = new URLSearchParams({ home: homeTeam, away: awayTeam }).toString();
    const res = await fetch(`https://football-charts.com/api/v1/matches?${query}`, {
      headers,
      cache: "no-store",
    });

    if (res.status === 429) return { ok: false, reason: "Football Charts rate limit hit (429)" };
    if (!res.ok) return { ok: false, reason: `Football Charts HTTP ${res.status}` };

    const json = (await res.json()) as {
      matches?: Array<{
        league?: string;
        home_team?: string;
        away_team?: string;
        home_goals?: number | null;
        away_goals?: number | null;
      }>;
    };

    const rows = json.matches ?? [];
    const homeSamples: FixtureSample[] = [];
    const awaySamples: FixtureSample[] = [];

    for (const m of rows) {
      if (typeof m.home_goals !== "number" || typeof m.away_goals !== "number") continue;
      const comp = m.league ?? "Football Charts";
      if (m.home_team && namesMatch(m.home_team, homeTeam)) {
        homeSamples.push({ competition: comp, scored: m.home_goals, conceded: m.away_goals });
      } else if (m.away_team && namesMatch(m.away_team, homeTeam)) {
        homeSamples.push({ competition: comp, scored: m.away_goals, conceded: m.home_goals });
      }
      if (m.home_team && namesMatch(m.home_team, awayTeam)) {
        awaySamples.push({ competition: comp, scored: m.home_goals, conceded: m.away_goals });
      } else if (m.away_team && namesMatch(m.away_team, awayTeam)) {
        awaySamples.push({ competition: comp, scored: m.away_goals, conceded: m.home_goals });
      }
    }

    if (homeSamples.length === 0 && awaySamples.length === 0) {
      return { ok: false, reason: "Football Charts returned 0 finished matches" };
    }

    return {
      ok: true,
      data: {
        provider: "football-charts",
        competition: homeSamples[0]?.competition ?? awaySamples[0]?.competition ?? "Football Charts",
        homeSamples,
        awaySamples,
      },
    };
  } catch {
    return { ok: false, reason: "Football Charts network error" };
  }
}

// ---------------------------------------------------------------------------
// Public Waterfall Loader
// ---------------------------------------------------------------------------
export async function loadMatchSamples(
  homeTeam: string,
  awayTeam: string,
  season: number
): Promise<ProviderResult> {
  const warnings: string[] = [];

  const goal = await fetchFromGoalApi(homeTeam, awayTeam, season);
  if (goal.ok && goal.data) return { ...goal.data, warnings };
  if (goal.reason) warnings.push(goal.reason);

  const fd = await fetchFromFootballData(homeTeam, awayTeam);
  if (fd.ok && fd.data) return { ...fd.data, warnings };
  if (fd.reason) warnings.push(fd.reason);

  const fc = await fetchFromFootballCharts(homeTeam, awayTeam);
  if (fc.ok && fc.data) return { ...fc.data, warnings };
  if (fc.reason) warnings.push(fc.reason);

  return {
    provider: "none",
    competition: "Baseline Fallback",
    homeSamples: [],
    awaySamples: [],
    warnings,
  };
}
