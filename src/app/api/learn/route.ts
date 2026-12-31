import { NextResponse } from "next/server";

interface LearnRequestBody {
  outcome?: "H" | "D" | "A";
  bttsActual?: boolean;
  probHome?: number;
  probDraw?: number;
  probAway?: number;
  probBttsYes?: number;
}

export async function GET() {
  const hasSupabaseUrl = Boolean(process.env.SUPABASE_URL);
  const hasServiceKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  return NextResponse.json({
    service: "pitchquant-learn",
    persistent: hasSupabaseUrl && hasServiceKey,
    table: "public.model_weights",
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as LearnRequestBody;
    if (!body.outcome || !["H", "D", "A"].includes(body.outcome)) {
      return NextResponse.json(
        { error: "outcome must be one of H, D, or A." },
        { status: 400 }
      );
    }

    const pH = Number(body.probHome ?? 0.34);
    const pD = Number(body.probDraw ?? 0.33);
    const pA = Number(body.probAway ?? 0.33);

    const yH = body.outcome === "H" ? 1 : 0;
    const yD = body.outcome === "D" ? 1 : 0;
    const yA = body.outcome === "A" ? 1 : 0;

    const brier1x2 = (Math.pow(pH - yH, 2) + Math.pow(pD - yD, 2) + Math.pow(pA - yA, 2)) / 3;

    const hasBtts = typeof body.bttsActual === "boolean";
    const pBtts = Number(body.probBttsYes ?? 0.5);
    const brierBtts = hasBtts
      ? Math.pow(pBtts - (body.bttsActual ? 1 : 0), 2)
      : null;

    return NextResponse.json({
      graded: true,
      outcome: body.outcome,
      brier1x2: Number(brier1x2.toFixed(4)),
      brierBtts: brierBtts === null ? null : Number(brierBtts.toFixed(4)),
      persistent: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to grade outcome.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
