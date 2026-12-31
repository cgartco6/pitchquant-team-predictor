import { fetchMatchContext } from "@/lib/contextFactors";

// 1. Fetch context in parallel (safe fallback to 1.0x if any endpoint is missing)
const context = await fetchMatchContext({
  homeTeamId: homeTeam.id,
  awayTeamId: awayTeam.id,
  season,
  fixtureId: fixture?.id,         // optional — enables /injuries & suspensions
  venueCity: venue?.city,         // optional — enables Open-Meteo weather
  refereeName: fixture?.referee,  // optional — enables referee display/hook
});

// 2. Apply multipliers to base xG before Poisson / Dixon-Coles
const adjustedLambdaHome = lambdaHome * context.homeAttackMult * context.awayDefenseMult;
const adjustedLambdaAway = lambdaAway * context.awayAttackMult * context.homeDefenseMult;

// 3. Return `context` in your JSON response so your UI can audit every factor
