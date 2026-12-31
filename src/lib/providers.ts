export interface NormalizedTeamData {
  source:
    | "api-football"
    | "football-data"
    | "sportmonks"
    | "thesportsdb"
    | "footystats";
  name: string;
  gfAvg: number;
  gaAvg: number;
  firstHalfShare: number;
  injuriesCount: number;
  venue: string;
  surface: string;
}

const DEFAULT_RATE = { gfAvg: 1.35, gaAvg: 1.25, firstHalfShare: 0.45 };

export function buildTeamVariants(rawName: string): string[] {
  const clean = rawName.trim().replace(/\s+/g, " ");
  const noPunct = clean.replace(/['’.]/g, "");
  const lower = clean.toLowerCase();
  const variants = new Set<string>([clean, noPunct]);

  if (lower.includes("airbus")) {
    variants.add("Airbus UK");
    variants.add("Airbus UK Broughton");
  }
  if (lower.includes("connah")) {
    variants.add("Connah's Quay");
    variants.add("Connahs Quay");
    variants.add("Connah's Quay Nomads");
  }

  const stripped = noPunct.replace(/\b(fc|afc|united|city|town|rovers|athletic)\b/gi, "").trim();
  if (stripped) variants.add(stripped);

  return Array.from(variants);
}

export async function fetchFromFootballData(
  teamName: string,
  apiKey: string
): Promise<NormalizedTeamData | null> {
  const res = await fetch("https://api.football-data.org/v4/teams?limit=500", {
    headers: { "X-Auth-Token": apiKey },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const data = await res.json();

  const variants = buildTeamVariants(teamName).map((v) => v.toLowerCase());
  const team = (data.teams ?? []).find((t: { name?: string; shortName?: string }) => {
    const n = (t.name || "").toLowerCase();
    const s = (t.shortName || "").toLowerCase();
    return variants.some((v) => n.includes(v) || s.includes(v));
  });
  if (!team) return null;

  const mRes = await fetch(
    `https://api.football-data.org/v4/teams/${team.id}/matches?status=FINISHED&limit=10`,
    { headers: { "X-Auth-Token": apiKey }, cache: "no-store" }
  );
  if (!mRes.ok) {
    return {
      source: "football-data",
      name: team.name,
      ...DEFAULT_RATE,
      injuriesCount: 0,
      venue: team.venue || "Unknown venue",
      surface: "Unknown",
    };
  }

  const mData = await mRes.json();
  const matches = mData.matches ?? [];
  let gf = 0;
  let ga = 0;
  let firstHalf = 0;
  let totalGoals = 0;

  for (const m of matches) {
    const isHome = m.homeTeam?.id === team.id;
    const ftH = m.score?.fullTime?.home ?? 0;
    const ftA = m.score?.fullTime?.away ?? 0;
    const htH = m.score?.halfTime?.home ?? 0;
    const htA = m.score?.halfTime?.away ?? 0;
    const scored = isHome ? ftH : ftA;
    const conceded = isHome ? ftA : ftH;
    const scored1h = isHome ? htH : htA;

    gf += scored;
    ga += conceded;
    firstHalf += scored1h;
    totalGoals += scored;
  }

  const n = matches.length || 1;
  return {
    source: "football-data",
    name: team.name,
    gfAvg: Number((gf / n).toFixed(2)),
    gaAvg: Number((ga / n).toFixed(2)),
    firstHalfShare: totalGoals > 0 ? firstHalf / totalGoals : 0.45,
    injuriesCount: 0,
    venue: team.venue || "Unknown venue",
    surface: "Unknown",
  };
}

export async function fetchFromSportmonks(
  teamName: string,
  token: string
): Promise<NormalizedTeamData | null> {
  for (const variant of buildTeamVariants(teamName)) {
    const url = `https://api.sportmonks.com/v3/football/teams/search/${encodeURIComponent(variant)}?api_token=${encodeURIComponent(token)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) continue;
    const data = await res.json();
    const team = data.data?.[0];
    if (team) {
      return {
        source: "sportmonks",
        name: team.name || variant,
        ...DEFAULT_RATE,
        injuriesCount: 0,
        venue: team.venue?.name || "Unknown venue",
        surface: team.venue?.surface || "Unknown",
      };
    }
  }
  return null;
}

export async function fetchFromTheSportsDB(
  teamName: string,
  apiKey = "123"
): Promise<NormalizedTeamData | null> {
  for (const variant of buildTeamVariants(teamName)) {
    const res = await fetch(
      `https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(apiKey)}/searchteams.php?t=${encodeURIComponent(variant)}`,
      { cache: "no-store" }
    );
    if (!res.ok) continue;
    const data = await res.json();
    const team = data.teams?.[0];
    if (!team) continue;

    const evRes = await fetch(
      `https://www.thesportsdb.com/api/v1/json/${encodeURIComponent(apiKey)}/eventslast.php?id=${team.idTeam}`,
      { cache: "no-store" }
    );
    let gf = 0;
    let ga = 0;
    let n = 0;
    if (evRes.ok) {
      const evData = await evRes.json();
      for (const e of evData.results ?? []) {
        if (e.intHomeScore == null || e.intAwayScore == null) continue;
        const isHome = e.idHomeTeam === team.idTeam;
        gf += isHome ? Number(e.intHomeScore) : Number(e.intAwayScore);
        ga += isHome ? Number(e.intAwayScore) : Number(e.intHomeScore);
        n++;
      }
    }

    return {
      source: "thesportsdb",
      name: team.strTeam,
      gfAvg: n > 0 ? Number((gf / n).toFixed(2)) : DEFAULT_RATE.gfAvg,
      gaAvg: n > 0 ? Number((ga / n).toFixed(2)) : DEFAULT_RATE.gaAvg,
      firstHalfShare: 0.45,
      injuriesCount: 0,
      venue: team.strStadium || "Unknown venue",
      surface: "Unknown",
    };
  }
  return null;
}

export async function fetchFromFootyStats(
  teamName: string,
  apiKey: string
): Promise<NormalizedTeamData | null> {
  const res = await fetch(
    `https://api.football-data-api.com/league-teams?key=${encodeURIComponent(apiKey)}&season_id=12325&include=stats`,
    { cache: "no-store" }
  );
  if (!res.ok) return null;
  const data = await res.json();
  const variants = buildTeamVariants(teamName).map((v) => v.toLowerCase());
  const team = (data.data ?? []).find((t: { name?: string; cleanName?: string }) => {
    const n = (t.name || t.cleanName || "").toLowerCase();
    return variants.some((v) => n.includes(v));
  });
  if (!team) return null;

  return {
    source: "footystats",
    name: team.name || team.cleanName || teamName,
    gfAvg: Number(team.seasonAVG_overall ?? team.goalScoredAVG_home ?? DEFAULT_RATE.gfAvg),
    gaAvg: Number(team.seasonConcededAVG_overall ?? team.goalConcededAVG_away ?? DEFAULT_RATE.gaAvg),
    firstHalfShare: 0.45,
    injuriesCount: 0,
    venue: "Unknown venue",
    surface: "Unknown",
  };
}
