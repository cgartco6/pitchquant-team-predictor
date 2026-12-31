"use client";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="min-h-screen bg-[#0b1117] text-slate-100 p-6 flex flex-col justify-center gap-4">
      <h1 className="text-xl font-semibold">PitchQuant Client Error</h1>
      <p className="text-sm text-rose-300 break-words">
        {error.message || "An unexpected client-side exception occurred."}
      </p>
      {error.digest ? (
        <p className="text-xs text-slate-400">Error digest: {error.digest}</p>
      ) : null}
      <button
        type="button"
        onClick={reset}
        className="rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 w-fit"
      >
        Reload View
      </button>
    </main>
  );
}
