import { NextRequest, NextResponse } from "next/server";

type AnalyzeRequestBody = {
  homeTeam?: unknown;
  awayTeam?: unknown;
  season?: unknown;
};

type ApiFootballFixture = {
  fixture?: {
    id?: number;
    date?: string;
    status?: { short?: string };
  };
  league?: {
    id?: number;
    name?: string;
    country?: string;
    season?: number;
  };
  teams?: {
    home?: { id?: number; name?: string; winner?: boolean | null };
    away?: { id?: number; name?: string; winner?: boolean | null };
  };
  goals?: {
    home?: number | null;
    away?: number | null;
  };
};

type ApiFootballResponse = {
  errors?: Record<string, string> | string[];
  response?: ApiFootballFixture[];
};

function poissonPmf(lambda: number, k: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  let factorial = 1;
  for (let i = 2; i <= k; i += 1) {
    factorial *= i;
  }
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial;
}

export async function POST(req: NextRequest) {
  let body: AnalyzeRequestBody;
  try {
    body = (await req.json()) as AnalyzeRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  const homeTeam = typeof body.homeTeam === "string" ? body.homeTeam.trim() : "";
  const awayTeam = typeof body.awayTeam === "string" ? body.awayTeam.trim() : "";
  const seasonNum =
    typeof body.season === "number"
      ? body.season
      : typeof body.season === "string"
        ? Number.parseInt(body.season.trim(), 10)
        : Number.NaN;

  if (!homeTeam || !awayTeam || !Number.isFinite(seasonNum)) {
    return NextResponse.json(
      { error: "homeTeam, awayTeam, and a valid numeric season are required." },
      { status: 400 }
    );
  }

  const apiKey = process.env.API_FOOTBALL_KEY?.trim() || "";
  const apiHost = process.env.API_FOOTBALL_HOST?.trim() || "v3.football.api-sports.io";
  const useRapidApi = Boolean(process.env.RAPIDAPI_FOOTBALL?.trim() || apiHost.includes("rapidapi"));

  if (!apiKey) {
    return NextResponse.json(
      { error: "Server missing API_FOOTBALL_KEY environment variable." },
      { status: 500 }
    );
  }

  const headers: Record<string, string> = useRapidApi
    ? {
        "x-rapidapi-key": apiKey,
        "x-rapidapi-host": apiHost,
      }
    : {
        "x-apisports-key": apiKey,
      };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const searchUrl = new URL(`https://${apiHost}/fixtures`);
    searchUrl.searchParams.set("season", String(seasonNum));
    searchUrl.searchParams.set("search", homeTeam);

    const upstream = await fetch(searchUrl.toString(), {
      method: "GET",
      headers,
      signal: controller.signal,
      cache: "no-store",
    });

    const rawText = await upstream.text();
    let payload: ApiFootballResponse;
    try {
      payload = rawText ? (JSON.parse(rawText) as ApiFootballResponse) : {};
    } catch {
      return NextResponse.json(
        { error: `Upstream returned non-JSON response (${upstream.status}).` },
        { status: 502 }
      );
    }

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Upstream API error (${upstream.status}).` },
        { status: upstream.status }
      );
    }

    if (payload.errors && !Array.isArray(payload.errors) && Object.keys(payload.errors).length > 0) {
      return NextResponse.json(
        { error: Object.values(payload.errors).join("; ") },
        { status: 502 }
      );
    }

    if (Array.isArray(payload.errors) && payload.errors.length > 0) {
      return NextResponse.json(
        { error: payload.errors.join("; ") },
        { status: 502 }
      );
    }

    const fixtures = Array.isArray(payload.response) ? payload.response : [];
    const homeLower = homeTeam.toLowerCase();
    const awayLower = awayTeam.toLowerCase();

    const matched = fixtures.filter((item) => {
      const hName = (item.teams?.home?.name ?? "").toLowerCase();
      const aName = (item.teams?.away?.name ?? "").toLowerCase();
      return (
        (hName.includes(homeLower) && aName.includes(awayLower)) ||
        hName.includes(homeLower) ||
        aName.includes(awayLower)
      );
    });

    let homeGoalsSum = 0;
    let awayGoalsSum = 0;
    let scoredMatches = 0;

    for (const fx of matched) {
      const hg = fx.goals?.home;
      const ag = fx.goals?.away;
      if (typeof hg === "number" && typeof ag === "number") {
        homeGoalsSum += hg;
        awayGoalsSum += ag;
        scoredMatches += 1;
      }
    }

    const lambdaHome = scoredMatches > 0 ? Math.max(0.25, homeGoalsSum / scoredMatches) : 1.35;
    const lambdaAway = scoredMatches > 0 ? Math.max(0.25, awayGoalsSum / scoredMatches) : 1.15;

    let homeWin = 0;
    let draw = 0;
    let awayWin = 0;
    let bttsYes = 0;

    const maxGoals = 6;
    for (let h = 0; h <= maxGoals; h += 1) {
      const pH = poissonPmf(lambdaHome, h);
      for (let a = 0; a <= maxGoals; a += 1) {
        const pA = poissonPmf(lambdaAway, a);
        const p = pH * pA;
        if (h > a) homeWin += p;
        else if (h === a) draw += p;
        else awayWin += p;
        if (h > 0 && a > 0) bttsYes += p;
      }
    }

    const total1x2 = homeWin + draw + awayWin || 1;
    const first = matched[0];

    return NextResponse.json({
      homeTeam,
      awayTeam,
      season: seasonNum,
      league: first?.league?.name ?? "Unknown Competition",
      sampleSize: scoredMatches,
      matchedFixtures: matched.length,
      lambdaHome: Number(lambdaHome.toFixed(2)),
      lambdaAway: Number(lambdaAway.toFixed(2)),
      probabilities: {
        homeWin: Number(((homeWin / total1x2) * 100).toFixed(1)),
        draw: Number(((draw / total1x2) * 100).toFixed(1)),
        awayWin: Number(((awayWin / total1x2) * 100).toFixed(1)),
        bttsYes: Number((bttsYes * 100).toFixed(1)),
        bttsNo: Number(((1 - bttsYes) * 100).toFixed(1)),
      },
      note:
        scoredMatches === 0
          ? "No scored fixtures returned for this team/season; showing neutral baseline estimates."
          : "Independent Poisson estimate from matched fixture goals.",
    });
  } catch (err) {
    const message =
      err instanceof Error && err.name === "AbortError"
        ? "Upstream API request timed out."
        : err instanceof Error
          ? err.message
          : "Failed to analyze matchup.";
    return NextResponse.json({ error: message }, { status: 502 });
  } finally {
    clearTimeout(timeout);
  }
}
