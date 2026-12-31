import { NextResponse } from "next/server";
import { computeMarkets } from "@/lib/model";

interface AnalyzeRequest {
  homeTeam?: string;
  awayTeam?: string;
  season?: number | string;
}

interface FixtureSample {
  competition: string;
  scored: number;
  conceded: number;
}

function getApiFootballKey(): string {
  return (
    process.env.API_FOOTBALL_KEY?.trim() ||
    process.env.APISPORTS_KEY?.trim() ||
    ""
  );
}

async function apiFootballFetch<T>(path: string, apiKey: string): Promise<{ ok: boolean; data: T | null; detail?: string }> {
  if (!apiKey) {
    return { ok: false, data: null, detail: "Missing API_FOOTBALL_KEY" };
  }

  try {
    const res = await fetch(`https://v3.football.api-sports.io${path}`, {
      headers: { "x-apisports-key": apiKey },
      cache: "no-store",
    });

    if (!res.ok) {
      return { ok: false, data: null, detail: `HTTP ${res.status}` };
    }

    const payload = (await res.json()) as {
      response?: T;
      errors?: Record<string, string> | string[];
    };

    const hasErrors = Array.isArray(payload.errors)
      ? payload.errors.length > 0
      : Boolean(payload.errors && Object.keys(payload.errors).length > 0);

    if (hasErrors) {
      return { ok: false, data: null, detail: "Provider returned errors" };
    }

    return { ok: true, data: payload.response ?? null };
  } catch {
    return { ok: false, data: null, detail: "Network error contacting API-Football" };
  }
}

async function findTeamId(name: string, apiKey: string): Promise<number> {
  const res = await apiFootballFetch<Array<{ team?: { id?: number } }>>(
    `/teams?search=${encodeURIComponent(name)}`,
    apiKey
  );
  const id = res.data?.[0]?.team?.id;
  return typeof id === "number" ? id : 0;
}

async function loadTeamFixtures(
  teamId: number,
  season: number,
  apiKey: string
): Promise<{ samples: FixtureSample[]; detail?: string }> {
  if (!teamId) {
    return { samples: [], detail: "Team ID not found" };
  }

  for (const yr of [season, season - 1]) {
    const res = await apiFootballFetch<
      Array<{
        fixture?: { status?: { short?: string } };
        league?: { name?: string };
        teams?: { home?: { id?: number }; away?: { id?: number } };
        goals?: { home?: number | null; away?: number | null };
      }>
    >(`/fixtures?team=${teamId}&season=${yr}&last=10`, apiKey);

    const finished = (res.data ?? [])
      .filter(
        (f) =>
          ["FT", "AET", "PEN"].includes(f.fixture?.status?.short ?? "") &&
          typeof f.goals?.home === "number" &&
          typeof f.goals?.away === "number"
      )
      .map((f) => {
        const isHome = f.teams?.home?.id === teamId;
        const homeGoals = f.goals?.home ?? 0;
        const awayGoals = f.goals?.away ?? 0;
        return {
          competition: f.league?.name ?? "Unknown Competition",
          scored: isHome ? homeGoals : awayGoals,
          conceded: isHome ? awayGoals : homeGoals,
        };
      });

    if (finished.length > 0) {
      return { samples: finished };
    }
  }

  return { samples: [], detail: "No finished fixtures in current or prior season" };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AnalyzeRequest;
    const homeTeam = String(body.homeTeam ?? "").trim();
    const awayTeam = String(body.awayTeam ?? "").trim();
    const season = Number(body.season ?? 2026) || 2026;

    if (!homeTeam || !awayTeam) {
      return NextResponse.json(
        { error: "Both homeTeam and awayTeam are required." },
        { status: 400 }
      );
    }

    const apiKey = getApiFootballKey();
    const [homeId, awayId] = await Promise.all([
      findTeamId(homeTeam, apiKey),
      findTeamId(awayTeam, apiKey),
    ]);

    const [homeFixtures, awayFixtures] = await Promise.all([
      loadTeamFixtures(homeId, season, apiKey),
      loadTeamFixtures(awayId, season, apiKey),
    ]);

    const homeAvgScored =
      homeFixtures.samples.length > 0
        ? homeFixtures.samples.reduce((s, x) => s + x.scored, 0) / homeFixtures.samples.length
        : 1.35;
    const homeAvgConceded =
      homeFixtures.samples.length > 0
        ? homeFixtures.samples.reduce((s, x) => s + x.conceded, 0) / homeFixtures.samples.length
        : 1.25;
    const awayAvgScored =
      awayFixtures.samples.length > 0
        ? awayFixtures.samples.reduce((s, x) => s + x.scored, 0) / awayFixtures.samples.length
        : 1.15;
    const awayAvgConceded =
      awayFixtures.samples.length > 0
        ? awayFixtures.samples.reduce((s, x) => s + x.conceded, 0) / awayFixtures.samples.length
        : 1.35;

    const sampledFixtures = homeFixtures.samples.length + awayFixtures.samples.length;
    const competition =
      homeFixtures.samples[0]?.competition ??
      awayFixtures.samples[0]?.competition ??
      "Baseline Fallback";

    const lambdaHome = Number(
      Math.max(0.35, Math.min(3.8, (homeAvgScored + awayAvgConceded) * 0.52)).toFixed(2)
    );
    const lambdaAway = Number(
      Math.max(0.35, Math.min(3.8, (awayAvgScored + homeAvgConceded) * 0.48)).toFixed(2)
    );

    const markets = computeMarkets(lambdaHome, lambdaAway);
    const warning =
      sampledFixtures === 0
        ? homeFixtures.detail || awayFixtures.detail || "Using baseline probabilities"
        : null;

    return NextResponse.json({
      matchup: `${homeTeam} vs ${awayTeam}`,
      competition,
      season,
      sampledFixtures,
      lambdaHome,
      lambdaAway,
      homeWin: markets.oneXTwo.home,
      draw: markets.oneXTwo.draw,
      awayWin: markets.oneXTwo.away,
      bttsYes: markets.btts.yes,
      bttsNo: markets.btts.no,
      ...markets,
      warning,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to analyze matchup.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
