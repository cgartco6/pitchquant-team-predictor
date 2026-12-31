import { NextRequest, NextResponse } from "next/server";
import { predictMatch } from "@/lib/model";

const API_BASE = "https://v3.football.api-sports.io";

async function apiGet(path: string, apiKey: string) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "x-apisports-key": apiKey },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`API-Football ${res.status} on ${path}`);
  }
  return res.json();
}

function calcFirstHalfShare(minuteData: Record<string, { total?: number | null }> | undefined): number {
  if (!minuteData) return 0.45;
  const firstHalf =
    (minuteData["0-15"]?.total ?? 0) +
    (minuteData["16-30"]?.total ?? 0) +
    (minuteData["31-45"]?.total ?? 0);
  const secondHalf =
    (minuteData["46-60"]?.total ?? 0) +
    (minuteData["61-75"]?.total ?? 0) +
    (minuteData["76-90"]?.total ?? 0);
  const sum = firstHalf + secondHalf;
  return sum > 0 ? firstHalf / sum : 0.45;
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.APISPORTS_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Missing APISPORTS_KEY environment variable in Vercel." },
        { status: 500 }
      );
    }

    const body = await req.json();
    const homeTeam = String(body.homeTeam || "").trim();
    const awayTeam = String(body.awayTeam || "").trim();
    const season = Number(body.season) || new Date().getFullYear();

    if (!homeTeam || !awayTeam) {
      return NextResponse.json({ error: "Provide both homeTeam and awayTeam." }, { status: 400 });
    }

    const [homeSearch, awaySearch] = await Promise.all([
      apiGet(`/teams?search=${encodeURIComponent(homeTeam)}`, apiKey),
      apiGet(`/teams?search=${encodeURIComponent(awayTeam)}`, apiKey),
    ]);

    const hItem = homeSearch.response?.[0];
    const aItem = awaySearch.response?.[0];
    if (!hItem || !aItem) {
      return NextResponse.json(
        { error: "One or both teams were not found in API-Football." },
        { status: 404 }
      );
    }

    const hId: number = hItem.team.id;
    const aId: number = aItem.team.id;

    // Resolve active league ID for the home team
    const leagueData = await apiGet(`/leagues?team=${hId}&season=${season}`, apiKey);
    const leagueId: number | undefined = leagueData.response?.[0]?.league?.id;

    if (!leagueId) {
      return NextResponse.json(
        { error: `No active league found for ${hItem.team.name} in season ${season}.` },
        { status: 404 }
      );
    }

    const [hStatsRaw, aStatsRaw, h2hRaw, hInjRaw, aInjRaw] = await Promise.all([
      apiGet(`/teams/statistics?team=${hId}&league=${leagueId}&season=${season}`, apiKey),
      apiGet(`/teams/statistics?team=${aId}&league=${leagueId}&season=${season}`, apiKey),
      apiGet(`/fixtures/headtohead?h2h=${hId}-${aId}&last=10`, apiKey),
      apiGet(`/injuries?team=${hId}&season=${season}`, apiKey),
      apiGet(`/injuries?team=${aId}&season=${season}`, apiKey),
    ]);

    const hStats = hStatsRaw.response;
    const aStats = aStatsRaw.response;

    const homeGfAvg = Number(hStats?.goals?.for?.average?.home || hStats?.goals?.for?.average?.total || 1.35);
    const homeGaAvg = Number(hStats?.goals?.against?.average?.home || hStats?.goals?.against?.average?.total || 1.25);
    const awayGfAvg = Number(aStats?.goals?.for?.average?.away || aStats?.goals?.for?.average?.total || 1.15);
    const awayGaAvg = Number(aStats?.goals?.against?.average?.away || aStats?.goals?.against?.average?.total || 1.35);

    const home1hGoalShare = calcFirstHalfShare(hStats?.goals?.for?.minute);
    const away1hGoalShare = calcFirstHalfShare(aStats?.goals?.for?.minute);

    const hInjuriesCount = Array.isArray(hInjRaw.response) ? hInjRaw.response.length : 0;
    const aInjuriesCount = Array.isArray(aInjRaw.response) ? aInjRaw.response.length : 0;

    const homeMissingKeyWeight = Math.min(0.45, hInjuriesCount * 0.04);
    const awayMissingKeyWeight = Math.min(0.45, aInjuriesCount * 0.04);

    // H2H Home Win Rate
    let h2hHomeWinRate: number | null = null;
    const h2hList = Array.isArray(h2hRaw.response) ? h2hRaw.response : [];
    if (h2hList.length > 0) {
      let wins = 0;
      for (const m of h2hList) {
        if (m.teams?.home?.id === hId && m.teams?.home?.winner) wins++;
        if (m.teams?.away?.id === hId && m.teams?.away?.winner) wins++;
      }
      h2hHomeWinRate = wins / h2hList.length;
    }

    const prediction = predictMatch({
      homeGfAvg,
      homeGaAvg,
      awayGfAvg,
      awayGaAvg,
      home1hGoalShare,
      away1hGoalShare,
      homeMissingKeyWeight,
      awayMissingKeyWeight,
      coachPpgDiff: 0,
      transferDeltaHome: 0,
      precipMm: 0,
      windKmh: 0,
      refHomeBiasShrunk: 0,
      h2hHomeWinRate,
    });

    return NextResponse.json({
      matchup: {
        home: hItem.team.name,
        away: aItem.team.name,
        venue: hItem.venue?.name || "Unknown venue",
        surface: hItem.venue?.surface || "Unknown",
        leagueId,
        season,
      },
      prediction,
      factors: {
        homeGfAvg,
        homeGaAvg,
        awayGfAvg,
        awayGaAvg,
        home1hGoalShare: Number((home1hGoalShare * 100).toFixed(1)),
        away1hGoalShare: Number((away1hGoalShare * 100).toFixed(1)),
        homeInjuriesLogged: hInjuriesCount,
        awayInjuriesLogged: aInjuriesCount,
        h2hSample: h2hList.length,
        h2hHomeWinRate: h2hHomeWinRate !== null ? Number((h2hHomeWinRate * 100).toFixed(1)) : null,
      },
      capturedAtUtc: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
