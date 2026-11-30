"use client";

export function AlertBanner({
  severity,
  message,
  linkDown,
}: {
  severity: string | null;
  message: string | null;
  linkDown: boolean;
}) {
  if (linkDown) {
    return (
      <div role="status" className="rounded-2xl border border-flare/50 bg-flare/15 px-4 py-3 text-sm text-foam">
        Feed interrupted. Showing the last stored scene. This is a demonstration connectivity loss, not a new satellite pass.
      </div>
    );
  }
  if (!severity || !message) {
    return (
      <div role="status" className="rounded-2xl border border-tide/30 bg-tide/10 px-4 py-3 text-sm text-foam">
        No active alert. Extent is under the watch threshold.
      </div>
    );
  }
  const tone =
    severity === "severe" ? "border-flare/60 bg-flare/15" : severity === "warning" ? "border-amber/60 bg-amber/15" : "border-tide/40 bg-tide/10";
  return (
    <div role="status" className={`rounded-2xl border px-4 py-3 text-sm ${tone}`}>
      <p className="text-xs uppercase tracking-[0.18em] text-mist">{severity} alert</p>
      <p className="mt-1 text-foam">{message}</p>
    </div>
  );
}
