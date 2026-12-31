import { NextRequest, NextResponse } from "next/server";
import { DEFAULT_WEIGHTS, GradedLegInput, LearnedWeights, trainStep } from "@/lib/learner";

// Module-level fallback cache (resets on cold start without Supabase)
let memoryWeights: LearnedWeights = { ...DEFAULT_WEIGHTS };
const memoryLedger: Array<GradedLegInput & { id: string; gradedAtUtc: string; label?: string }> = [];

async function loadSupabaseWeights(): Promise<LearnedWeights | null> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;

  const res = await fetch(`${url}/rest/v1/model_weights?id=eq.pitchquant_v1&select=payload`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const rows = await res.json();
  return rows?.[0]?.payload ?? null;
}

async function saveSupabaseWeights(weights: LearnedWeights): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;

  await fetch(`${url}/rest/v1/model_weights`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates",
    },
    body: JSON.stringify({ id: "pitchquant_v1", payload: weights }),
  });
}

export async function GET() {
  const dbWeights = await loadSupabaseWeights();
  const weights = dbWeights ?? memoryWeights;
  const avgBrier1x2 =
    weights.samplesGraded > 0 ? Number((weights.brier1x2Sum / weights.samplesGraded).toFixed(4)) : null;

  return NextResponse.json({
    persistent: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
    weights,
    avgBrier1x2,
    recentEntries: memoryLedger.slice(-25),
  });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const leg: GradedLegInput = {
      market: body.market === "BTTS" ? "BTTS" : "1X2",
      probs: Array.isArray(body.probs) ? body.probs.map(Number) : [],
      actualOneHot: Array.isArray(body.actualOneHot) ? body.actualOneHot.map(Number) : [],
      stakeZar: Number(body.stakeZar ?? 1),
      oddsDecimal: body.oddsDecimal ? Number(body.oddsDecimal) : undefined,
    };

    const current = (await loadSupabaseWeights()) ?? memoryWeights;
    const updated = trainStep(current, leg);
    memoryWeights = updated;
    await saveSupabaseWeights(updated);

    const record = {
      id: crypto.randomUUID(),
      ...leg,
      label: typeof body.label === "string" ? body.label : undefined,
      gradedAtUtc: new Date().toISOString(),
    };
    memoryLedger.push(record);

    return NextResponse.json({ ok: true, weights: updated, entry: record });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to apply learning step." },
      { status: 500 }
    );
  }
}
