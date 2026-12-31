export interface ContextInputs {
  homeGfAvg: number;
  homeGaAvg: number;
  awayGfAvg: number;
  awayGaAvg: number;
  home1hGoalShare: number;
  away1hGoalShare: number;
  homeMissingKeyWeight: number;
  awayMissingKeyWeight: number;
  coachPpgDiff: number;
  transferDeltaHome: number;
  precipMm: number;
  windKmh: number;
  refHomeBiasShrunk: number;
  h2hHomeWinRate: number | null;
  leagueAvgGoals?: number;
}

export interface PredictionOutput {
  lambdaHome: number;
  lambdaAway: number;
  oneXTwo: { home: number; draw: number; away: number };
  btts: { yes: number; no: number };
  mostLikelyScore: string;
}

function factorial(n: number): number {
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

function poissonPmf(k: number, lam: number): number {
  return (Math.exp(-lam) * Math.pow(lam, k)) / factorial(k);
}

function dixonColesTau(i: number, j: number, lamH: number, lamA: number, rho = -0.12): number {
  if (i === 0 && j === 0) return 1 - lamH * lamA * rho;
  if (i === 0 && j === 1) return 1 + lamH * rho;
  if (i === 1 && j === 0) return 1 + lamA * rho;
  if (i === 1 && j === 1) return 1 - rho;
  return 1;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function predictMatch(ctx: ContextInputs): PredictionOutput {
  const base = ctx.leagueAvgGoals ?? 1.35;

  const hAttack = (ctx.homeGfAvg / base) * (1 - 0.35 * clamp(ctx.homeMissingKeyWeight, 0, 1));
  const aAttack = (ctx.awayGfAvg / base) * (1 - 0.35 * clamp(ctx.awayMissingKeyWeight, 0, 1));
  const hDef = (ctx.homeGaAvg / base) * (1 + 0.25 * clamp(ctx.homeMissingKeyWeight, 0, 1));
  const aDef = (ctx.awayGaAvg / base) * (1 + 0.25 * clamp(ctx.awayMissingKeyWeight, 0, 1));

  const coachDelta = clamp(ctx.coachPpgDiff * 0.05, -0.15, 0.15);
  const transferDelta = clamp(ctx.transferDeltaHome * 0.03, -0.1, 0.1);
  const h2hDelta = ctx.h2hHomeWinRate !== null ? clamp((ctx.h2hHomeWinRate - 0.5) * 0.12, -0.06, 0.06) : 0;

  const rainFactor = Math.max(0.85, 1 - 0.03 * Math.min(ctx.precipMm, 5));
  const windFactor = Math.max(0.88, 1 - 0.015 * Math.max(0, (ctx.windKmh - 25) / 10));
  const envFactor = rainFactor * windFactor;

  const refBias = clamp(ctx.refHomeBiasShrunk, -0.08, 0.08);
  const hHalfBalance = 1 - Math.abs(ctx.home1hGoalShare - 0.5) * 0.1;
  const aHalfBalance = 1 - Math.abs(ctx.away1hGoalShare - 0.5) * 0.1;

  const lamH = Math.max(
    0.2,
    base * hAttack * aDef * Math.exp(0.12 + coachDelta + transferDelta + h2hDelta + refBias) * envFactor * hHalfBalance
  );
  const lamA = Math.max(
    0.2,
    base * aAttack * hDef * Math.exp(-0.1 - coachDelta - transferDelta - h2hDelta - refBias) * envFactor * aHalfBalance
  );

  const maxGoals = 8;
  let total = 0;
  let pHome = 0;
  let pDraw = 0;
  let pAway = 0;
  let pBttsYes = 0;
  let bestP = -1;
  let bestScore = "1-1";

  const matrix: number[][] = [];
  for (let i = 0; i <= maxGoals; i++) {
    matrix[i] = [];
    for (let j = 0; j <= maxGoals; j++) {
      const tau = Math.max(0.001, dixonColesTau(i, j, lamH, lamA));
      const p = poissonPmf(i, lamH) * poissonPmf(j, lamA) * tau;
      matrix[i][j] = p;
      total += p;
    }
  }

  for (let i = 0; i <= maxGoals; i++) {
    for (let j = 0; j <= maxGoals; j++) {
      const p = matrix[i][j] / total;
      if (i > j) pHome += p;
      else if (i === j) pDraw += p;
      else pAway += p;

      if (i >= 1 && j >= 1) pBttsYes += p;
      if (p > bestP) {
        bestP = p;
        bestScore = `${i}-${j}`;
      }
    }
  }

  return {
    lambdaHome: Number(lamH.toFixed(2)),
    lambdaAway: Number(lamA.toFixed(2)),
    oneXTwo: {
      home: Number((pHome * 100).toFixed(1)),
      draw: Number((pDraw * 100).toFixed(1)),
      away: Number((pAway * 100).toFixed(1)),
    },
    btts: {
      yes: Number((pBttsYes * 100).toFixed(1)),
      no: Number(((1 - pBttsYes) * 100).toFixed(1)),
    },
    mostLikelyScore: bestScore,
  };
}
