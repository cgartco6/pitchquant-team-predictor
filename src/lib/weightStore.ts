import {
  DEFAULT_WEIGHTS,
  GradedEntry,
  GradedLegInput,
  LearnedWeights,
  trainStep,
} from "@/lib/learner";

let memoryWeights: LearnedWeights = { ...DEFAULT_WEIGHTS };
const memoryLedger: GradedEntry[] = [];

export function isSupabasePersistenceEnabled(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

async function loadSupabaseWeights(): Promise<LearnedWeights | null> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;

  const res = await fetch(
    `${url}/rest/v1/model_weights?id=eq.pitchquant_v1&select=payload`,
    {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      cache: "no-store",
    }
  );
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

export async function getWeightsState(): Promise<{
  persistent: boolean;
  weights: LearnedWeights;
  avgBrier1x2: number | null;
  recentEntries: GradedEntry[];
}> {
  const dbWeights = await loadSupabaseWeights();
  const weights = dbWeights ?? memoryWeights;
  const avgBrier1x2 =
    weights.samplesGraded > 0
      ? Number((weights.brier1x2Sum / weights.samplesGraded).toFixed(4))
      : null;

  return {
    persistent: isSupabasePersistenceEnabled(),
    weights,
    avgBrier1x2,
    recentEntries: memoryLedger.slice(-25),
  };
}

export async function recordGradedLeg(
  leg: GradedLegInput,
  label?: string
): Promise<{ weights: LearnedWeights; entry: GradedEntry }> {
  const current = (await loadSupabaseWeights()) ?? memoryWeights;
  const updated = trainStep(current, leg);
  memoryWeights = updated;
  await saveSupabaseWeights(updated);

  const entry: GradedEntry = {
    id: crypto.randomUUID(),
    ...leg,
    label,
    gradedAtUtc: new Date().toISOString(),
  };
  memoryLedger.push(entry);

  return { weights: updated, entry };
}
