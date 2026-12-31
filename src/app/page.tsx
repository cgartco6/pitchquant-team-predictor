"use client";

import { useState, type FormEvent } from "react";

interface AnalyzeResult {
  matchup: string;
  competition: string;
  season: number;
  sampledFixtures: number;
  lambdaHome: number;
  lambdaAway: number;
  homeWin: number;
  draw: number;
  awayWin: number;
  bttsYes: number;
  bttsNo: number;
  mostLikelyScore: string;
  warning?: string | null;
  error?: string;
}

export default function HomePage() {
  const [homeTeam, setHomeTeam] = useState("MILLWALL");
  const [awayTeam, setAwayTeam] = useState("WOLVES");
  const [season, setSeason] = useState("2026");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AnalyzeResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          homeTeam,
          awayTeam,
          season: Number(season) || 2026,
        }),
      });

      const data = (await res.json()) as AnalyzeResult;
      if (!res.ok || data.error) {
        setError(data.error || `Request failed (${res.status})`);
        setResult(null);
      } else {
        setResult(data);
      }
    } catch {
      setError("Network error calling /api/analyze");
      setResult(null);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 px-4 py-8">
      <div className="mx-auto max-w-xl space-y-6">
        <header className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">PitchQuant</h1>
          <p className="text-sm text-slate-400">
            API-Football Team Predictor · 1X2 &amp; BTTS Yes/No
          </p>
        </header>

        <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="space-y-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Home Team
            </label>
            <input
              value={homeTeam}
              onChange={(e) => setHomeTeam(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm"
              required
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Away Team
            </label>
            <input
              value={awayTeam}
              onChange={(e) => setAwayTeam(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm"
              required
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Season
            </label>
            <input
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 disabled:opacity-60"
          >
            {loading ? "Analyzing..." : "Analyze Matchup"}
          </button>
        </form>

        {error && (
          <div className="rounded-xl border border-rose-700/60 bg-rose-950/40 p-4 text-sm text-rose-200">
            {error}
          </div>
        )}

        {result && (
          <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div>
              <p className="text-xs text-slate-400">{result.competition}</p>
              <h2 className="text-xl font-bold">
                {result.matchup} ({result.season})
              </h2>
              <p className="text-xs text-slate-400">
                Sampled fixtures: {result.sampledFixtures} · λ Home: {result.lambdaHome} · λ Away: {result.lambdaAway}
              </p>
            </div>

            {result.warning && (
              <p className="rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
                {result.warning}
              </p>
            )}

            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-slate-950 p-3">
                <dt className="text-slate-400">1 (Home)</dt>
                <dd className="text-lg font-semibold">{result.homeWin}%</dd>
              </div>
              <div className="rounded-xl bg-slate-950 p-3">
                <dt className="text-slate-400">X (Draw)</dt>
                <dd className="text-lg font-semibold">{result.draw}%</dd>
              </div>
              <div className="rounded-xl bg-slate-950 p-3">
                <dt className="text-slate-400">2 (Away)</dt>
                <dd className="text-lg font-semibold">{result.awayWin}%</dd>
              </div>
              <div className="rounded-xl bg-slate-950 p-3">
                <dt className="text-slate-400">Most Likely Score</dt>
                <dd className="text-lg font-semibold">{result.mostLikelyScore}</dd>
              </div>
              <div className="rounded-xl bg-slate-950 p-3">
                <dt className="text-slate-400">BTTS Yes</dt>
                <dd className="text-lg font-semibold">{result.bttsYes}%</dd>
              </div>
              <div className="rounded-xl bg-slate-950 p-3">
                <dt className="text-slate-400">BTTS No</dt>
                <dd className="text-lg font-semibold">{result.bttsNo}%</dd>
              </div>
            </dl>
          </section>
        )}
      </div>
    </main>
  );
}
