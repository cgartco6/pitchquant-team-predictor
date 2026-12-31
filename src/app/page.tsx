"use client";

import { FormEvent, useState } from "react";

type MatchupResult = {
  homeTeam: string;
  awayTeam: string;
  season: number;
  league: string;
  sampleSize: number;
  matchedFixtures: number;
  lambdaHome: number;
  lambdaAway: number;
  probabilities: {
    homeWin: number;
    draw: number;
    awayWin: number;
    bttsYes: number;
    bttsNo: number;
  };
  note: string;
};

export default function HomePage() {
  const [homeTeam, setHomeTeam] = useState("");
  const [awayTeam, setAwayTeam] = useState("");
  const [season, setSeason] = useState("2026");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MatchupResult | null>(null);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setResult(null);

    const homeTrimmed = homeTeam.trim();
    const awayTrimmed = awayTeam.trim();
    const seasonParsed = Number.parseInt(season.trim(), 10);

    if (!homeTrimmed || !awayTrimmed) {
      setError("Enter both a home team and an away team.");
      return;
    }
    if (!Number.isFinite(seasonParsed)) {
      setError("Enter a valid 4-digit season year.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          homeTeam: homeTrimmed,
          awayTeam: awayTrimmed,
          season: seasonParsed,
        }),
      });

      const raw = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
      } catch {
        throw new Error(`Invalid JSON response from server (${res.status}).`);
      }

      if (!res.ok) {
        throw new Error(typeof data.error === "string" ? data.error : `Request failed (${res.status}).`);
      }

      const probs = (data.probabilities ?? {}) as Record<string, unknown>;
      setResult({
        homeTeam: String(data.homeTeam ?? homeTrimmed),
        awayTeam: String(data.awayTeam ?? awayTrimmed),
        season: Number(data.season ?? seasonParsed),
        league: String(data.league ?? "Unknown Competition"),
        sampleSize: Number(data.sampleSize ?? 0),
        matchedFixtures: Number(data.matchedFixtures ?? 0),
        lambdaHome: Number(data.lambdaHome ?? 0),
        lambdaAway: Number(data.lambdaAway ?? 0),
        probabilities: {
          homeWin: Number(probs.homeWin ?? 0),
          draw: Number(probs.draw ?? 0),
          awayWin: Number(probs.awayWin ?? 0),
          bttsYes: Number(probs.bttsYes ?? 0),
          bttsNo: Number(probs.bttsNo ?? 0),
        },
        note: String(data.note ?? ""),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze matchup.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0b1117] text-slate-100 px-4 py-8 flex flex-col items-center">
      <div className="w-full max-w-md space-y-6">
        <header className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">PitchQuant</h1>
          <p className="text-sm text-slate-400">
            Live API-Football Team-Only Predictor · 1X2 &amp; BTTS Yes/No
          </p>
        </header>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-800 bg-[#101822] p-5 space-y-4"
        >
          <div className="space-y-1.5">
            <label htmlFor="homeTeam" className="block text-xs font-semibold tracking-wider text-slate-400">
              HOME TEAM
            </label>
            <input
              id="homeTeam"
              type="text"
              value={homeTeam}
              onChange={(e) => setHomeTeam(e.target.value)}
              placeholder="e.g. Arsenal"
              className="w-full rounded-xl border border-slate-700 bg-[#0b1117] px-3.5 py-3 text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="awayTeam" className="block text-xs font-semibold tracking-wider text-slate-400">
              AWAY TEAM
            </label>
            <input
              id="awayTeam"
              type="text"
              value={awayTeam}
              onChange={(e) => setAwayTeam(e.target.value)}
              placeholder="e.g. Chelsea"
              className="w-full rounded-xl border border-slate-700 bg-[#0b1117] px-3.5 py-3 text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="season" className="block text-xs font-semibold tracking-wider text-slate-400">
              SEASON
            </label>
            <input
              id="season"
              type="text"
              inputMode="numeric"
              value={season}
              onChange={(e) => setSeason(e.target.value)}
              placeholder="2026"
              className="w-full rounded-xl border border-slate-700 bg-[#0b1117] px-3.5 py-3 text-slate-100 placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-emerald-500 py-3 text-base font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
          >
            {loading ? "Analyzing..." : "Analyze Matchup"}
          </button>

          {error ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/50 p-3 text-sm text-rose-200 break-words"
            >
              {error}
            </div>
          ) : null}
        </form>

        {result ? (
          <section className="rounded-2xl border border-slate-800 bg-[#101822] p-5 space-y-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-emerald-400">{result.league}</p>
              <h2 className="text-lg font-semibold">
                {result.homeTeam} vs {result.awayTeam} ({result.season})
              </h2>
              <p className="text-xs text-slate-400">
                Sampled fixtures: {result.sampleSize} · λ Home: {result.lambdaHome} · λ Away: {result.lambdaAway}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-[#0b1117] p-3">
                <div className="text-xs text-slate-400">1 (Home)</div>
                <div className="text-lg font-bold text-emerald-400">{result.probabilities.homeWin}%</div>
              </div>
              <div className="rounded-xl bg-[#0b1117] p-3">
                <div className="text-xs text-slate-400">X (Draw)</div>
                <div className="text-lg font-bold text-slate-200">{result.probabilities.draw}%</div>
              </div>
              <div className="rounded-xl bg-[#0b1117] p-3">
                <div className="text-xs text-slate-400">2 (Away)</div>
                <div className="text-lg font-bold text-emerald-400">{result.probabilities.awayWin}%</div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-xl bg-[#0b1117] p-3">
                <div className="text-xs text-slate-400">BTTS Yes</div>
                <div className="text-base font-semibold">{result.probabilities.bttsYes}%</div>
              </div>
              <div className="rounded-xl bg-[#0b1117] p-3">
                <div className="text-xs text-slate-400">BTTS No</div>
                <div className="text-base font-semibold">{result.probabilities.bttsNo}%</div>
              </div>
            </div>

            <p className="text-xs text-slate-400">{result.note}</p>
          </section>
        ) : null}
      </div>
    </main>
  );
}
