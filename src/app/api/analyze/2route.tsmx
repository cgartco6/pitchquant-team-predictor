import { NextResponse } from "next/server";
import { computeMarkets } from "@/lib/model";
import { loadMatchSamples } from "@/lib/providers";

interface AnalyzeRequest {
  homeTeam?: string;
  awayTeam?: string;
  season?: number | string;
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

    const result = await loadMatchSamples(homeTeam, awayTeam, season);
    const { homeSamples, awaySamples } = result;

    const homeAvgScored =
      homeSamples.length > 0
        ? homeSamples.reduce((s, x) => s + x.scored, 0) / homeSamples.length
        : 1.35;
    const homeAvgConceded =
      homeSamples.length > 0
        ? homeSamples.reduce((s, x) => s + x.conceded, 0) / homeSamples.length
        : 1.25;
    const awayAvgScored =
      awaySamples.length > 0
        ? awaySamples.reduce((s, x) => s + x.scored, 0) / awaySamples.length
        : 1.15;
    const awayAvgConceded =
      awaySamples.length > 0
        ? awaySamples.reduce((s, x) => s + x.conceded, 0) / awaySamples.length
        : 1.35;

    const sampledFixtures = homeSamples.length + awaySamples.length;

    const lambdaHome = Number(
      Math.max(0.35, Math.min(3.8, (homeAvgScored + awayAvgConceded) * 0.52)).toFixed(2)
    );
    const lambdaAway = Number(
      Math.max(0.35, Math.min(3.8, (awayAvgScored + homeAvgConceded) * 0.48)).toFixed(2)
    );

    const markets = computeMarkets(lambdaHome, lambdaAway);

    return NextResponse.json({
      matchup: `${homeTeam} vs ${awayTeam}`,
      competition: result.competition,
      provider: result.provider,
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
      warning: result.warnings.length > 0 ? result.warnings.join(" | ") : null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to analyze matchup.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
