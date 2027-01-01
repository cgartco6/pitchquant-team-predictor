"use client";

import { useState, FormEvent } from "react";

interface MarketPair {
  home?: number;
  draw?: number;
  away?: number;
  yes?: number;
  no?: number;
}

interface AnalyzeResponse {
  error?: string;
  matchup?: string;
  competition?: string;
  provider?: string;
  season?: number;
  sampledFixtures?: number;
  lambdaHome?: number;
  lambdaAway?: number;
  homeWin?: number;
  draw?: number;
  awayWin?: number;
  bttsYes?: number;
  bttsNo?: number;
  mostLikelyScore?: string;
  oneXTwo?: MarketPair;
  btts?: MarketPair;
  warning?: string | null;
}

export default function HomePage() {
  const [homeTeam, setHomeTeam] = useState("MILLWALL");
  const [awayTeam, setAwayTeam] = useState("WOLVES");
  const [season, setSeason] = useState("2026");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [data, setData] = useState<AnalyzeResponse | null>(null);

  async function handleAnalyze(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          homeTeam: homeTeam.trim(),
          awayTeam: awayTeam.trim(),
          season: Number(season) || 2026,
        }),
      });

      const json = (await res.json()) as AnalyzeResponse;

      if (!res.ok || json.error || typeof json.lambdaHome !== "number") {
        setData(null);
        setErrorMsg(
          json.error ?? `Analyze returned HTTP ${res.status} without model lambdas.`
        );
        return;
      }

      setData(json);
    } catch (err) {
      setData(null);
      setErrorMsg(err instanceof Error ? err.message : "Network error calling /api/analyze.");
    } finally {
      setLoading(false);
    }
  }

  const homeWin = data?.oneXTwo?.home ?? data?.homeWin ?? 0;
  const drawPct = data?.oneXTwo?.draw ?? data?.draw ?? 0;
  const awayWin = data?.oneXTwo?.away ?? data?.awayWin ?? 0;
  const bttsYes = data?.btts?.yes ?? data?.bttsYes ?? 0;
  const bttsNo = data?.btts?.no ?? data?.bttsNo ?? 0;

  return (
    <main className="min-h-screen bg-[#070b14] text-slate-100 px-4 py-8">
      <div className="mx-auto max-w-md space-y-6">
        <header>
          <h1 className="text-3xl font-bold tracking-tight">PitchQuant</h1>
          <p className="text-sm text-slate-400 mt-1">
            Multi-Provider Team-Only Predictor · 1X2 &amp; BTTS Yes/No
          </p>
        </header>

        <form
          onSubmit={handleAnalyze}
          className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-4"
        >
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Home Team
            </label>
            <input
              value={homeTeam}
              onChange={(e) => setHomeTeam(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Away Team
            </label>
            <input
              value={awayTeam}
              onChange={(e) => setAwayTeam(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Season
            </label>
            <input
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-slate-950 disabled:opacity-60"
          >
            {loading ? "Analyzing..." : "Analyze Matchup"}
          </button>
        </form>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-4 text-sm text-rose-200">
            {errorMsg}
          </div>
        )}

        {data && typeof data.lambdaHome === "number" && (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 space-y-3 text-sm">
            <div className="flex items-center justify-between text-slate-300">
              <span>{data.matchup ?? `${homeTeam} vs ${awayTeam}`}</span>
              <span className="text-xs text-emerald-400">{data.provider ?? "model"}</span>
            </div>
            <div className="grid grid-cols-2 gap-2 text-slate-200">
              <div>λ Home: {data.lambdaHome.toFixed(2)}</div>
              <div>λ Away: {(data.lambdaAway ?? 0).toFixed(2)}</div>
              <div>Samples: {data.sampledFixtures ?? 0}</div>
              <div>Score: {data.mostLikelyScore ?? "—"}</div>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-800 text-center">
              <div>H: {homeWin}%</div>
              <div>D: {drawPct}%</div>
              <div>A: {awayWin}%</div>
            </div>
            <div className="flex justify-between text-xs text-slate-400 pt-1">
              <span>BTTS Yes: {bttsYes}%</span>
              <span>BTTS No: {bttsNo}%</span>
            </div>
            {data.warning && (
              <p className="text-xs text-amber-300 pt-1">{data.warning}</p>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
