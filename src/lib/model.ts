export interface MarketProbabilities {
  oneXTwo: {
    home: number;
    draw: number;
    away: number;
  };
  btts: {
    yes: number;
    no: number;
  };
  mostLikelyScore: string;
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

export function computeMarkets(lambdaHome: number, lambdaAway: number): MarketProbabilities {
  const maxGoals = 6;
  let homeWin = 0;
  let draw = 0;
  let awayWin = 0;
  let bttsYes = 0;
  let mostLikelyScore = "1-0";
  let bestProb = -1;

  for (let h = 0; h <= maxGoals; h++) {
    for (let a = 0; a <= maxGoals; a++) {
      const prob = Math.max(
        0,
        poissonPmf(lambdaHome, h) *
          poissonPmf(lambdaAway, a) *
          dixonColesTau(h, a, lambdaHome, lambdaAway)
      );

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

  const total = homeWin + draw + awayWin || 1;
  const normBttsYes = Math.min(0.99, Math.max(0.01, bttsYes));

  return {
    oneXTwo: {
      home: Number(((homeWin / total) * 100).toFixed(1)),
      draw: Number(((draw / total) * 100).toFixed(1)),
      away: Number(((awayWin / total) * 100).toFixed(1)),
    },
    btts: {
      yes: Number((normBttsYes * 100).toFixed(1)),
      no: Number(((1 - normBttsYes) * 100).toFixed(1)),
    },
    mostLikelyScore,
  };
}
