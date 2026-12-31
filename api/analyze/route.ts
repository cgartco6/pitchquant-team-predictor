import { NextResponse } from "next/server";
import { fetchMatchContext } from "../lib/contextFactors";

interface AnalyzeRequestBody {
  homeTeam?: string;
  awayTeam?: string;
  season?: number | string;
  homeTeamId?: number;
  awayTeamId?: number;
  fixtureId?: number;
  venueName?: string;
  venueCity?: string;
  refereeName?: string;
  homeAttackAvg?: number;
  homeDefenseAvg?: number;
  awayAttackAvg?: number;
  awayDefenseAvg?: number;
}

function factorial(n: number): number {
  let result = 1;
  for (let i = 2; i <= n; i++) result *= i;
  return result;
}

function poissonPmf(lambda: number, k: number): number {
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial(k);
}

function dixonColesTau(
  homeGoals: number,
  awayGoals: number,
  lambdaHome: number,
  lambdaAway: number,
  rho = -0.06
): number {
  if (homeGoals === 0 && awayGoals === 0) return 1 - lambdaHome * lambdaAway * rho;
  if (homeGoals === 0 && awayGoals === 1) return 1 + lambdaHome * rho;
  if (homeGoals === 1 && awayGoals === 0) return 1 + lambdaAway * rho;
  if (homeGoals === 1 && awayGoals === 1) return 1 - rho;
  return 1;
}

function computeMarkets(lambdaHome: number, lambdaAway: number) {
  const maxGoals = 6;
  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  let bttsYes = 0;
  let mostLikelyScore = "1-0";
  let bestProb = -1;

  for (let h = 0; h <= maxGoals; h++) {
    for (let a = 0; a <= maxGoals; a++) {
      const baseProb =
        poissonPmf(lambdaHome, h) *
        poissonPmf(lambdaAway, a) *
        dixonColesTau(h, a, lambdaHome, lambdaAway);
      const prob = Math.max(0, baseProb);

      if (h > a) homeWin += prob;
      else if (h === a) draw += prob;
      else awayWin += prob;

      if (h >= 1 && a >= 1) bttsYes += prob;

      if (prob > bestProb) {
        bestProb = prob;
        mostLikelyScore = `${h}-${a}`;
      }
    }
  }

  const total1x2 = homeWin + draw + awayWin || 1;
  const normHome = homeWin / total1x2;
  const normDraw = draw / total1x2;
  const normAway = awayWin / total1x2;
  const normBttsYes = Math.min(0.99, Math.max(0.01, bttsYes));

  return {
    oneXTwo: {
      home: Number((normHome * 100).toFixed(1)),
      draw: Number((normDraw * 100).toFixed(1)),
      away: Number((normAway * 100).toFixed(1)),
    },
    btts: {
      yes: Number((normBttsYes * 100).toFixed(1)),
      no: Number(((1 - normBttsYes) * 100).toFixed(1)),
    },
    mostLikelyScore,
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AnalyzeRequestBody;
    const homeTeam = String(body.homeTeam ?? "").trim();
    const awayTeam = String(body.awayTeam ?? "").trim();
    const season = Number(body.season ?? 2026) || 2026;

    if (!homeTeam || !awayTeam) {
      return NextResponse.json(
        { error: "Both homeTeam and awayTeam are required." },
        { status: 400 }
      );
    }

    const baseHomeXg =
      typeof body.homeAttackAvg === "number" && typeof body.awayDefenseAvg === "number"
        ? Math.max(0.2, Math.min(4.0, (body.homeAttackAvg + body.awayDefenseAvg) * 0.55))
        : 1.45;
    const baseAwayXg =
      typeof body.awayAttackAvg === "number" && typeof body.homeDefenseAvg === "number"
        ? Math.max(0.2, Math.min(4.0, (body.awayAttackAvg + body.homeDefenseAvg) * 0.45))
        : 1.1;

    const context = await fetchMatchContext({
      homeTeamId: Number(body.homeTeamId ?? 0),
      awayTeamId: Number(body.awayTeamId ?? 0),
      season,
      fixtureId: body.fixtureId,
      venueCity: body.venueCity,
      refereeName: body.refereeName,
    });

    const adjustedLambdaHome = Math.max(
      0.15,
      Math.min(4.5, baseHomeXg * context.homeAttackMult * context.awayDefenseMult)
    );
    const adjustedLambdaAway = Math.max(
      0.15,
      Math.min(4.5, baseAwayXg * context.awayAttackMult * context.homeDefenseMult)
    );

    const markets = computeMarkets(adjustedLambdaHome, adjustedLambdaAway);

    return NextResponse.json({
      matchup: `${homeTeam} vs ${awayTeam}`,
      season,
      venue: body.venueName ?? "Unknown",
      projectedXg: {
        home: Number(adjustedLambdaHome.toFixed(2)),
        away: Number(adjustedLambdaAway.toFixed(2)),
      },
      ...markets,
      context,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to analyze matchup.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
