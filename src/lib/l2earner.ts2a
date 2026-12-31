export interface LearnedWeights {
  version: number;
  updatedAtUtc: string;
  samplesGraded: number;
  brier1x2Sum: number;
  brierBttsSum: number;
  // Logit bias & temperature-like scale for 1X2 [H, D, A] and BTTS [yes]
  bias1x2: [number, number, number];
  scale1x2: number;
  biasBtts: number;
  scaleBtts: number;
}

export interface GradedLegInput {
  market: "1X2" | "BTTS";
  // Predicted probabilities in 0..1
  probs: number[];
  // One-hot actual outcome, e.g. [1, 0, 0] for Home or [1, 0] for BTTS Yes
  actualOneHot: number[];
  stakeZar?: number;
  oddsDecimal?: number;
}

export const DEFAULT_WEIGHTS: LearnedWeights = {
  version: 1,
  updatedAtUtc: new Date(0).toISOString(),
  samplesGraded: 0,
  brier1x2Sum: 0,
  brierBttsSum: 0,
  bias1x2: [0, 0, 0],
  scale1x2: 1.0,
  biasBtts: 0,
  scaleBtts: 1.0,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function applyLearnedCalibration1x2(
  probsPct: { home: number; draw: number; away: number },
  w: LearnedWeights
): { home: number; draw: number; away: number } {
  const eps = 1e-4;
  const p = [
    clamp(probsPct.home / 100, eps, 1 - eps),
    clamp(probsPct.draw / 100, eps, 1 - eps),
    clamp(probsPct.away / 100, eps, 1 - eps),
  ];
  const logits = p.map((x) => Math.log(x));
  const scaled = logits.map((l, i) => (l / clamp(w.scale1x2, 0.5, 2.5)) + (w.bias1x2[i] ?? 0));
  const maxL = Math.max(...scaled);
  const exps = scaled.map((l) => Math.exp(l - maxL));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;

  return {
    home: Number(((exps[0] / sum) * 100).toFixed(1)),
    draw: Number(((exps[1] / sum) * 100).toFixed(1)),
    away: Number(((exps[2] / sum) * 100).toFixed(1)),
  };
}

export function applyLearnedCalibrationBtts(
  bttsPct: { yes: number; no: number },
  w: LearnedWeights
): { yes: number; no: number } {
  const eps = 1e-4;
  const pYes = clamp(bttsPct.yes / 100, eps, 1 - eps);
  const logit = Math.log(pYes / (1 - pYes));
  const adjLogit = logit / clamp(w.scaleBtts, 0.5, 2.5) + w.biasBtts;
  const yesProb = 1 / (1 + Math.exp(-clamp(adjLogit, -6, 6)));

  return {
    yes: Number((yesProb * 100).toFixed(1)),
    no: Number(((1 - yesProb) * 100).toFixed(1)),
  };
}

/**
 * Online gradient step on cross-entropy/Brier residuals (clamped for stability
 * so 1 upset doesn't wreck weights).
 */
export function trainStep(weights: LearnedWeights, leg: GradedLegInput, lr = 0.04): LearnedWeights {
  const next: LearnedWeights = {
    ...weights,
    bias1x2: [...weights.bias1x2] as [number, number, number],
    updatedAtUtc: new Date().toISOString(),
    samplesGraded: weights.samplesGraded + 1,
  };

  if (leg.market === "1X2" && leg.probs.length === 3 && leg.actualOneHot.length === 3) {
    let brier = 0;
    for (let i = 0; i < 3; i++) {
      const err = leg.probs[i] - leg.actualOneHot[i];
      brier += err * err;
      // Negative gradient wrt logit for softmax cross-entropy is (y_i - p_i)
      const grad = leg.actualOneHot[i] - leg.probs[i];
      next.bias1x2[i] = clamp(next.bias1x2[i] + lr * grad, -0.6, 0.6);
    }
    // Center biases so they don't drift upward together
    const meanBias = (next.bias1x2[0] + next.bias1x2[1] + next.bias1x2[2]) / 3;
    next.bias1x2 = [
      Number((next.bias1x2[0] - meanBias).toFixed(4)),
      Number((next.bias1x2[1] - meanBias).toFixed(4)),
      Number((next.bias1x2[2] - meanBias).toFixed(4)),
    ];
    next.brier1x2Sum = Number((next.brier1x2Sum + brier).toFixed(5));
  } else if (leg.market === "BTTS" && leg.probs.length >= 1 && leg.actualOneHot.length >= 1) {
    const pYes = leg.probs[0];
    const yYes = leg.actualOneHot[0];
    const brier = Math.pow(pYes - yYes, 2) + Math.pow(1 - pYes - (1 - yYes), 2);
    const grad = yYes - pYes;
    next.biasBtts = Number(clamp(next.biasBtts + lr * grad, -0.6, 0.6).toFixed(4));
    next.brierBttsSum = Number((next.brierBttsSum + brier).toFixed(5));
  }

  next.version = weights.version + 1;
  return next;
}

/**
 * Multi-leg probability estimate with a conservative correlation factor
 * (0.95^max(0, legs-1)) to avoid overstating accumulator hit rates.
 */
export function multiLegProbability(legProbs01: number[], correlationDiscount = 0.95): number {
  if (legProbs01.length === 0) return 0;
  const raw = legProbs01.reduce((acc, p) => acc * clamp(p, 0, 1), 1);
  const factor = Math.pow(correlationDiscount, Math.max(0, legProbs01.length - 1));
  return Number((raw * factor * 100).toFixed(2));
}
