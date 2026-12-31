"use client";

import { useState, FormEvent } from "react";

interface AnalyzeResponse {
  matchup: {
    home: string;
    away: string;
    venue: string;
    surface: string;
    leagueId: number;
    season: number;
  };
  prediction: {
    lambdaHome: number;
    lambdaAway: number;
    oneXTwo: { home: number; draw: number; away: number };
    btts: { yes: number; no: number };
    mostLikelyScore: string;
  };
  factors: {
    homeGfAvg: number;
    homeGaAvg: number;
    awayGfAvg: number;
    awayGaAvg: number;
    home1hGoalShare: number;
    away1hGoalShare: number;
    homeInjuriesLogged: number;
    awayInjuriesLogged: number;
    h2hSample: number;
    h2hHomeWinRate: number | null;
  };
  capturedAtUtc: string;
}

export default function HomePage() {
  const [homeTeam, setHomeTeam] = useState("");
  const [awayTeam, setAwayTeam] = useState("");
  const [season, setSeason] = useState("2026");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeResponse | null>(null);

  async function handleAnalyze(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ homeTeam, awayTeam, season: Number(season) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Request failed.");
      } else {
        setResult(data);
      }
    } catch {
      setError("Network error calling /api/analyze.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="container">
      <h1>PitchQuant</h1>
      <p className="subtitle">
        Live API-Football Team-Only Predictor · 1X2 &amp; BTTS Yes/No
      </p>

      <form className="card" onSubmit={handleAnalyze}>
        <div className="grid">
          <div>
            <label htmlFor="home">Home Team</label>
            <input
              id="home"
              placeholder="e.g. Arsenal"
              value={homeTeam}
              onChange={(e) => setHomeTeam(e.target.value)}
              required
            />
          </div>
          <div>
            <label htmlFor="away">Away Team</label>
            <input
              id="away"
              placeholder="e.g. Chelsea"
              value={awayTeam}
              onChange={(e) => setAwayTeam(e.target.value)}
              required
            />
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <label htmlFor="season">Season</label>
          <input
            id="season"
            type="number"
            value={season}
            onChange={(e) => setSeason(e.target.value)}
            required
          />
        </div>
        <button type="submit" disabled={loading}>
          {loading ? "Fetching Live Data..." : "Analyze Matchup"}
        </button>
        {error && <p className="error">{error}</p>}
      </form>

      {result && (
        <>
          <section className="card">
            <h2 style={{ fontSize: "1.1rem", marginBottom: 4 }}>
              {result.matchup.home} vs {result.matchup.away}
            </h2>
            <p className="subtitle" style={{ marginBottom: 12 }}>
              {result.matchup.venue} ({result.matchup.surface}) · Projected xG:{" "}
              <strong>{result.prediction.lambdaHome}</strong> –{" "}
              <strong>{result.prediction.lambdaAway}</strong> · Most Likely Score:{" "}
              <strong>{result.prediction.mostLikelyScore}</strong>
            </p>

            <label>1X2 Win / Draw / Away</label>
            <div className="bar-wrap">
              <div
                style={{
                  width: `${result.prediction.oneXTwo.home}%`,
                  background: "var(--accent)",
                }}
              />
              <div
                style={{
                  width: `${result.prediction.oneXTwo.draw}%`,
                  background: "var(--draw)",
                }}
              />
              <div
                style={{
                  width: `${result.prediction.oneXTwo.away}%`,
                  background: "var(--away)",
                }}
              />
            </div>
            <div className="kpi-row">
              <div className="kpi">
                <div className="val" style={{ color: "var(--accent)" }}>
                  {result.prediction.oneXTwo.home}%
                </div>
                <div className="lbl">Home (1)</div>
              </div>
              <div className="kpi">
                <div className="val" style={{ color: "var(--draw)" }}>
                  {result.prediction.oneXTwo.draw}%
                </div>
                <div className="lbl">Draw (X)</div>
              </div>
              <div className="kpi">
                <div className="val" style={{ color: "var(--away)" }}>
                  {result.prediction.oneXTwo.away}%
                </div>
                <div className="lbl">Away (2)</div>
              </div>
            </div>
          </section>

          <section className="card">
            <label>BTTS (Both Teams To Score)</label>
            <div className="kpi-row" style={{ gridTemplateColumns: "1fr 1fr", marginTop: 8 }}>
              <div className="kpi">
                <div className="val" style={{ color: "var(--accent)" }}>
                  {result.prediction.btts.yes}%
                </div>
                <div className="lbl">BTTS Yes</div>
              </div>
              <div className="kpi">
                <div className="val" style={{ color: "var(--muted)" }}>
                  {result.prediction.btts.no}%
                </div>
                <div className="lbl">BTTS No</div>
              </div>
            </div>
          </section>

          <section className="card">
            <label style={{ marginBottom: 8 }}>Live Factor Breakdown</label>
            <div className="kv-list">
              <div className="kv">
                <span>Home GF / GA (home)</span>
                <strong>
                  {result.factors.homeGfAvg} / {result.factors.homeGaAvg}
                </strong>
              </div>
              <div className="kv">
                <span>Away GF / GA (away)</span>
                <strong>
                  {result.factors.awayGfAvg} / {result.factors.awayGaAvg}
                </strong>
              </div>
              <div className="kv">
                <span>Home 1H Goal Share</span>
                <strong>{result.factors.home1hGoalShare}%</strong>
              </div>
              <div className="kv">
                <span>Away 1H Goal Share</span>
                <strong>{result.factors.away1hGoalShare}%</strong>
              </div>
              <div className="kv">
                <span>Home Injuries Logged</span>
                <strong>{result.factors.homeInjuriesLogged}</strong>
              </div>
              <div className="kv">
                <span>Away Injuries Logged</span>
                <strong>{result.factors.awayInjuriesLogged}</strong>
              </div>
              <div className="kv">
                <span>H2H Sample</span>
                <strong>{result.factors.h2hSample} matches</strong>
              </div>
              <div className="kv">
                <span>H2H Home Win Rate</span>
                <strong>
                  {result.factors.h2hHomeWinRate !== null
                    ? `${result.factors.h2hHomeWinRate}%`
                    : "n/a"}
                </strong>
              </div>
            </div>
            <p className="subtitle" style={{ marginTop: 12, marginBottom: 0 }}>
              Snapshot locked: {new Date(result.capturedAtUtc).toLocaleString()}
            </p>
          </section>
        </>
      )}
    </main>
  );
}
