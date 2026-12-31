import { NextRequest, NextResponse } from "next/server";
import { predictMatch } from "@/lib/model";
import {
  buildTeamVariants,
  fetchFromFootballData,
  fetchFromFootyStats,
  fetchFromSportmonks,
  fetchFromTheSportsDB,
  NormalizedTeamData,
} from "@/lib/providers";
import {
  applyLearnedCalibration1x2,
  applyLearnedCalibrationBtts,
} from "@/lib/learner";
import { getWeightsState } from "@/lib/weightStore";

const API_BASE = "https://v3.football.api-sports.io";

async function apiGet(path: string, apiKey: string) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { "x-apisports-key": apiKey },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`API-Football ${res.status} on ${path}`);
  return res.json();
}

function calcFirstHalfShare(
  minuteData: Record<string, { total?: number | null }> | undefined
): number {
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

async function searchApiFootballTeam(teamName: string, apiKey: string) {
  for (const variant of buildTeamVariants(teamName)) {
    const data = await apiGet(`/teams?search=${encodeURIComponent(variant)}`, apiKey);
    if (data.response?.[0]) return data.response[0];
  }
  return null;
}

async function resolveTeamFallback(teamName: string): Promise<NormalizedTeamData | null> {
  if (process.env.FOOTBALL_DATA_KEY) {
    const fd = await fetchFromFootballData(teamName, process.env.FOOTBALL_DATA_KEY);
    if (fd) return fd;
  }
  if (process.env.SPORTMONKS_API_TOKEN) {
    const sm = await fetchFromSportmonks(teamName, process.env.SPORTMONKS_API_TOKEN);
    if (sm) return sm;
  }
  const tsdb = await fetchFromTheSportsDB(teamName, process.env.THESPORTSDB_KEY || "123");
  if (tsdb) return tsdb;

  if (process.env.FOOTYSTATS_API_KEY) {
    const fs = await fetchFromFootyStats(teamName, process.env.FOOTYSTATS_API_KEY);
    if (fs) return fs;
  }
  return null;
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const homeTeam = String(body.homeTeam || "").trim();
    const awayTeam = String(body.awayTeam || "").trim();
    const season = Number(body.season) || new Date().getFullYear();

    if (!homeTeam || !awayTeam) {
      return NextResponse.json(
        { error: "Provide both homeTeam and awayTeam." },
        { status: 400 }
      );
    }

    const apiKey = process.env.APISPORTS_KEY;
    let homeData: NormalizedTeamData | null = null;
    let awayData: NormalizedTeamData | null = null;
    let leagueId = 0;
    let h2hSample = 0;
    let h2hHomeWinRate: number | null = null;

    if (apiKey) {
      try {
        const [hItem, aItem] = await Promise.all([
          searchApiFootballTeam(homeTeam, apiKey),
          searchApiFootballTeam(awayTeam, apiKey),
        ]);

        if (hItem && aItem) {
          const hId: number = hItem.team.id;
          const aId: number = aItem.team.id;
          const leagueData = await apiGet(`/leagues?team=${hId}&season=${season}`, apiKey);
          leagueId = leagueData.response?.[0]?.league?.id ?? 0;

          if (leagueId) {
            const [hStatsRaw, aStatsRaw, h2hRaw, hInjRaw, aInjRaw] = await Promise.all([
              apiGet(
                `/teams/statistics?team=${hId}&league=${leagueId}&season=${season}`,
                apiKey
              ),
              apiGet(
                `/teams/statistics?team=${aId}&league=${leagueId}&season=${season}`,
                apiKey
              ),
              apiGet(`/fixtures/headtohead?h2h=${hId}-${aId}&last=10`, apiKey),
              apiGet(`/injuries?team=${hId}&season=${season}`, apiKey),
              apiGet(`/injuries?team=${aId}&season=${season}`, apiKey),
            ]);

            const hStats = hStatsRaw.response;
            const aStats = aStatsRaw.response;

            homeData = {
              source: "api-football",
              name: hItem.team.name,
              gfAvg: Number(
                hStats?.goals?.for?.average?.home ||
                  hStats?.goals?.for?.average?.total ||
                  1.35
              ),
              gaAvg: Number(
                hStats?.goals?.against?.average?.home ||
                  hStats?.goals?.against?.average?.total ||
                  1.25
              ),
              firstHalfShare: calcFirstHalfShare(hStats?.goals?.for?.minute),
              injuriesCount: Array.isArray(hInjRaw.response) ? hInjRaw.response.length : 0,
              venue: hItem.venue?.name || "Unknown venue",
              surface: hItem.venue?.surface || "Unknown",
            };

            awayData = {
              source: "api-football",
              name: aItem.team.name,
              gfAvg: Number(
                aStats?.goals?.for?.average?.away ||
                  aStats?.goals?.for?.average?.total ||
                  1.15
              ),
              gaAvg: Number(
                aStats?.goals?.against?.average?.away ||
                  aStats?.goals?.against?.average?.total ||
                  1.35
              ),
              firstHalfShare: calcFirstHalfShare(aStats?.goals?.for?.minute),
              injuriesCount: Array.isArray(aInjRaw.response) ? aInjRaw.response.length : 0,
              venue: aItem.venue?.name || "Unknown venue",
              surface: aItem.venue?.surface || "Unknown",
            };

            const h2hList = Array.isArray(h2hRaw.response) ? h2hRaw.response : [];
            h2hSample = h2hList.length;
            if (h2hList.length > 0) {
              let wins = 0;
              for (const m of h2hList) {
                if (m.teams?.home?.id === hId && m.teams?.home?.winner) wins++;
                if (m.teams?.away?.id === hId && m.teams?.away?.winner) wins++;
              }
              h2hHomeWinRate = wins / h2hList.length;
            }
          }
        }
      } catch {
        // Fall through to free-tier fallback providers
      }
    }

    if (!homeData) homeData = await resolveTeamFallback(homeTeam);
    if (!awayData) awayData = await resolveTeamFallback(awayTeam);

    if (!homeData || !awayData) {
      return NextResponse.json(
        {
          error:
            "Could not resolve one or both teams across API-Football, football-data.org, Sportmonks, TheSportsDB, or FootyStats.",
        },
        { status: 404 }
      );
    }

    const prediction = predictMatch({
      homeGfAvg: homeData.gfAvg,
      homeGaAvg: homeData.gaAvg,
      awayGfAvg: awayData.gfAvg,
      awayGaAvg: awayData.gaAvg,
      home1hGoalShare: homeData.firstHalfShare,
      away1hGoalShare: awayData.firstHalfShare,
      homeMissingKeyWeight: Math.min(0.45, homeData.injuriesCount * 0.04),
      awayMissingKeyWeight: Math.min(0.45, awayData.injuriesCount * 0.04),
      coachPpgDiff: 0,
      transferDeltaHome: 0,
      precipMm: 0,
      windKmh: 0,
      refHomeBiasShrunk: 0,
      h2hHomeWinRate,
    });

    const weightsState = await getWeightsState();
    const calibratedOneXTwo = applyLearnedCalibration1x2(
      prediction.oneXTwo,
      weightsState.weights
    );
    const calibratedBtts = applyLearnedCalibrationBtts(
      prediction.btts,
      weightsState.weights
    );

    return NextResponse.json({
      matchup: {
        home: homeData.name,
        away: awayData.name,
        venue: homeData.venue,
        surface: homeData.surface,
        leagueId,
        season,
        sources: { home: homeData.source, away: awayData.source },
      },
      prediction,
      calibrated: {
        oneXTwo: calibratedOneXTwo,
        btts: calibratedBtts,
        modelVersion: weightsState.weights.version,
        samplesGraded: weightsState.weights.samplesGraded,
        persistent: weightsState.persistent,
      },
      factors: {
        homeGfAvg: homeData.gfAvg,
        homeGaAvg: homeData.gaAvg,
        awayGfAvg: awayData.gfAvg,
        awayGaAvg: awayData.gaAvg,
        home1hGoalShare: Number((homeData.firstHalfShare * 100).toFixed(1)),
        away1hGoalShare: Number((awayData.firstHalfShare * 100).toFixed(1)),
        homeInjuriesLogged: homeData.injuriesCount,
        awayInjuriesLogged: awayData.injuriesCount,
        h2hSample,
        h2hHomeWinRate:
          h2hHomeWinRate !== null ? Number((h2hHomeWinRate * 100).toFixed(1)) : null,
      },
      capturedAtUtc: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown server error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
