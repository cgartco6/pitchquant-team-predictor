import { NextRequest, NextResponse } from "next/server";
import { GradedLegInput } from "@/lib/learner";
import { getWeightsState, recordGradedLeg } from "@/lib/weightStore";

export async function GET() {
  try {
    const state = await getWeightsState();
    return NextResponse.json(state);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load weights." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const leg: GradedLegInput = {
      market: body.market === "BTTS" ? "BTTS" : "1X2",
      probs: Array.isArray(body.probs) ? body.probs.map(Number) : [],
      actualOneHot: Array.isArray(body.actualOneHot) ? body.actualOneHot.map(Number) : [],
      stakeZar: Number(body.stakeZar ?? 1),
      oddsDecimal: body.oddsDecimal !== undefined ? Number(body.oddsDecimal) : undefined,
    };

    const label = typeof body.label === "string" ? body.label : undefined;
    const result = await recordGradedLeg(leg, label);

    return NextResponse.json({
      ok: true,
      weights: result.weights,
      entry: result.entry,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to apply learning step." },
      { status: 500 }
    );
  }
}
