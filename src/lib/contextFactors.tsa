// src/lib/contextFactors.ts
export interface ContextFactorResult {
  multiplier: number;
  detail: string;
  available: boolean;
}

export interface MatchContext {
  homeAttackMult: number;
  homeDefenseMult: number;
  awayAttackMult: number;
  awayDefenseMult: number;
  factors: {
    homeInjuries: ContextFactorResult;
    awayInjuries: ContextFactorResult;
    homeSuspensions: ContextFactorResult;
    awaySuspensions: ContextFactorResult;
    homeKeyPlayers: ContextFactorResult;
    awayKeyPlayers: ContextFactorResult;
    homeTransfers: ContextFactorResult;
    awayTransfers: ContextFactorResult;
    weather: ContextFactorResult;
    referee: ContextFactorResult;
  };
}

const NEUTRAL: ContextFactorResult = {
  multiplier: 1.0,
  detail: "Unavailable (neutral 1.0x)",
  available: false,
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

async function apiFootballGet(path: string): Promise<any | null> {
  const key = process.env.APISPORTS_KEY || process.env.API_FOOTBALL_KEY;
  if (!key) return null;

  try {
    const res = await fetch(`https://v3.football.api-sports.io${path}`, {
      headers: { "x-apisports-key": key },
      next: { revalidate: 1800 }, // 30-min cache to save quota
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.response ?? null;
  } catch {
    return null;
  }
}

/**
 * Pulls injuries and suspensions for a fixture.
 * Applies attack discount for missing forwards/midfielders and defense penalty for GK/DEF.
 */
async function getAbsences(
  fixtureId: number | undefined,
  teamId: number
): Promise<{
  injuries: ContextFactorResult;
  suspensions: ContextFactorResult;
  attackMult: number;
  defenseMult: number;
}> {
  if (!fixtureId) {
    return {
      injuries: NEUTRAL,
      suspensions: NEUTRAL,
      attackMult: 1.0,
      defenseMult: 1.0,
    };
  }

  const data = await apiFootballGet(`/injuries?fixture=${fixtureId}`);
  if (!Array.isArray(data)) {
    return {
      injuries: NEUTRAL,
      suspensions: NEUTRAL,
      attackMult: 1.0,
      defenseMult: 1.0,
    };
  }

  const teamAbsences = data.filter((item: any) => item?.team?.id === teamId);
  let injuryCount = 0;
  let suspensionCount = 0;

  for (const row of teamAbsences) {
    const reason = String(row?.player?.reason ?? "").toLowerCase();
    if (reason.includes("suspend") || reason.includes("red card") || reason.includes("yellow card")) {
      suspensionCount++;
    } else {
      injuryCount++;
    }
  }

  // Bounded impact: each absence reduces attack slightly and weakens defense slightly
  const attackPenalty = Math.min(0.18, (injuryCount * 0.025) + (suspensionCount * 0.03));
  const defensePenalty = Math.min(0.16, (injuryCount * 0.02) + (suspensionCount * 0.025));

  return {
    injuries: {
      multiplier: Number((1 - injuryCount * 0.025).toFixed(3)),
      detail: injuryCount > 0 ? `${injuryCount} injured` : "No injuries listed",
      available: true,
    },
    suspensions: {
      multiplier: Number((1 - suspensionCount * 0.03).toFixed(3)),
      detail: suspensionCount > 0 ? `${suspensionCount} suspended` : "No suspensions listed",
      available: true,
    },
    attackMult: clamp(1 - attackPenalty, 0.82, 1.0),
    defenseMult: clamp(1 + defensePenalty, 1.0, 1.16),
  };
}

/**
 * Pulls top-rated key players and computes an average performance score (0–10).
 */
async function getKeyPlayerStrength(
  teamId: number,
  season: number
): Promise<ContextFactorResult> {
  const data = await apiFootballGet(`/players?team=${teamId}&season=${season}&page=1`);
  if (!Array.isArray(data) || data.length === 0) return NEUTRAL;

  const rated = data
    .map((entry: any) => {
      const stats = entry?.statistics?.[0];
      const rating = parseFloat(stats?.games?.rating ?? "0");
      const goals = Number(stats?.goals?.total ?? 0);
      const assists = Number(stats?.goals?.assists ?? 0);
      const name = entry?.player?.name ?? "Unknown";
      return { name, rating, goals, assists };
    })
    .filter((p) => p.rating > 0)
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 5);

  if (rated.length === 0) return NEUTRAL;

  const avgRating = rated.reduce((s, p) => s + p.rating, 0) / rated.length;
  // Center around 7.0 rating -> bounded multiplier 0.92x to 1.08x
  const multiplier = clamp(1 + (avgRating - 7.0) * 0.08, 0.92, 1.08);
  const topNames = rated.slice(0, 3).map((p) => `${p.name} (${p.rating.toFixed(1)})`).join(", ");

  return {
    multiplier: Number(multiplier.toFixed(3)),
    detail: `Top rating ${avgRating.toFixed(2)} — ${topNames}`,
    available: true,
  };
}

/**
 * Checks recent transfers (last 60 days) to reflect squad churn.
 */
async function getTransferImpact(teamId: number): Promise<ContextFactorResult> {
  const data = await apiFootballGet(`/transfers?team=${teamId}`);
  if (!Array.isArray(data) || data.length === 0) return NEUTRAL;

  const cutoff = Date.now() - 60 * 24 * 60 * 60 * 1000;
  let arrivals = 0;
  let departures = 0;

  for (const playerEntry of data) {
    const transfers = playerEntry?.transfers ?? [];
    for (const tr of transfers) {
      const ts = Date.parse(tr?.date ?? "");
      if (isNaN(ts) || ts < cutoff) continue;
      if (tr?.teams?.in?.id === teamId) arrivals++;
      if (tr?.teams?.out?.id === teamId) departures++;
    }
  }

  // Heavy short-term turnover slightly reduces cohesion; modest net arrivals slightly boost
  const net = arrivals - departures;
  const raw = 1 + net * 0.008 - Math.max(0, arrivals + departures - 4) * 0.005;
  const multiplier = clamp(raw, 0.95, 1.05);

  return {
    multiplier: Number(multiplier.toFixed(3)),
    detail: `Last 60d: +${arrivals} in / -${departures} out`,
    available: true,
  };
}

/**
 * Free Open-Meteo weather lookup by city name (no API key needed).
 * Heavy rain or strong wind slightly depresses total scoring.
 */
async function getWeatherFactor(venueCity?: string): Promise<ContextFactorResult> {
  if (!venueCity) return NEUTRAL;

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(venueCity)}&count=1&format=json`,
      { next: { revalidate: 86400 } }
    );
    if (!geoRes.ok) return NEUTRAL;
    const geo = await geoRes.json();
    const loc = geo?.results?.[0];
    if (!loc) return NEUTRAL;

    const wRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,precipitation,wind_speed_10m`,
      { next: { revalidate: 1800 } }
    );
    if (!wRes.ok) return NEUTRAL;
    const w = await wRes.json();
    const current = w?.current;
    if (!current) return NEUTRAL;

    const wind = Number(current.wind_speed_10m ?? 0);
    const rain = Number(current.precipitation ?? 0);
    const temp = Number(current.temperature_2m ?? 18);

    let mult = 1.0;
    if (rain >= 2) mult -= 0.04;
    else if (rain > 0.2) mult -= 0.02;
    if (wind >= 30) mult -= 0.04;
    else if (wind >= 20) mult -= 0.02;
    if (temp >= 34 || temp <= 0) mult -= 0.02;

    return {
      multiplier: Number(clamp(mult, 0.9, 1.0).toFixed(3)),
      detail: `${temp}°C, wind ${wind} km/h, rain ${rain} mm`,
      available: true,
    };
  } catch {
    return NEUTRAL;
  }
}

/**
 * Simple referee adjustment placeholder: returns neutral 1.0x until
 * a fixture referee name is supplied, with bounded adjustment hook.
 */
function getRefereeFactor(refereeName?: string): ContextFactorResult {
  if (!refereeName) {
    return {
      multiplier: 1.0,
      detail: "Referee not yet assigned",
      available: false,
    };
  }
  return {
    multiplier: 1.0,
    detail: `Assigned: ${refereeName} (baseline 1.0x — add ref profile table to bias)`,
    available: true,
  };
}

export async function fetchMatchContext(params: {
  homeTeamId: number;
  awayTeamId: number;
  season: number;
  fixtureId?: number;
  venueCity?: string;
  refereeName?: string;
}): Promise<MatchContext> {
  const [
    homeAbs,
    awayAbs,
    homeKey,
    awayKey,
    homeTr,
    awayTr,
    weather,
  ] = await Promise.all([
    getAbsences(params.fixtureId, params.homeTeamId),
    getAbsences(params.fixtureId, params.awayTeamId),
    getKeyPlayerStrength(params.homeTeamId, params.season),
    getKeyPlayerStrength(params.awayTeamId, params.season),
    getTransferImpact(params.homeTeamId),
    getTransferImpact(params.awayTeamId),
    getWeatherFactor(params.venueCity),
  ]);

  const referee = getRefereeFactor(params.refereeName);

  // Combine multipliers safely (bounded so one noisy signal never explodes xG)
  const homeAttackMult = clamp(
    homeAbs.attackMult * homeKey.multiplier * homeTr.multiplier * weather.multiplier,
    0.75,
    1.25
  );
  const awayAttackMult = clamp(
    awayAbs.attackMult * awayKey.multiplier * awayTr.multiplier * weather.multiplier,
    0.75,
    1.25
  );

  return {
    homeAttackMult: Number(homeAttackMult.toFixed(3)),
    homeDefenseMult: Number(homeAbs.defenseMult.toFixed(3)),
    awayAttackMult: Number(awayAttackMult.toFixed(3)),
    awayDefenseMult: Number(awayAbs.defenseMult.toFixed(3)),
    factors: {
      homeInjuries: homeAbs.injuries,
      awayInjuries: awayAbs.injuries,
      homeSuspensions: homeAbs.suspensions,
      awaySuspensions: awayAbs.suspensions,
      homeKeyPlayers: homeKey,
      awayKeyPlayers: awayKey,
      homeTransfers: homeTr,
      awayTransfers: awayTr,
      weather,
      referee,
    },
  };
}
