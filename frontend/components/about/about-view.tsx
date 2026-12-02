"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";

const fade = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] as const },
};

const OTHERS = [
  {
    who: "Flood Forecasting Division (PMD)",
    what: "Gauge-based river flow forecasts and daily flood bulletins for the Indus and its tributaries.",
    strength: "Authoritative national forecasts from telemetry and hydrological models.",
    gap: "Technical bulletins, mostly in English; limited spatial picture of where water actually spreads.",
  },
  {
    who: "NDMA / PDMAs (NEOC)",
    what: "National and provincial disaster coordination, advisories, relief and evacuation.",
    strength: "Legal mandate and field response capacity.",
    gap: "Relies on upstream forecasts; local NGOs often receive information late or in non-actionable form.",
  },
  {
    who: "Copernicus GloFAS",
    what: "Global river-discharge forecasts up to 30 days, with return-period thresholds.",
    strength: "Free, global, ensemble-based, scientifically validated.",
    gap: "Expert-oriented portal; no local-language alerts or community guidance.",
  },
  {
    who: "Google Flood Hub",
    what: "AI riverine flood forecasts with inundation maps and alerts in many countries, including Pakistan.",
    strength: "Strong ML forecasting at scale, mobile notifications.",
    gap: "Closed models; limited explanation of why a warning was issued; no NGO workflow tools.",
  },
  {
    who: "Copernicus EMS / UNOSAT rapid mapping",
    what: "Satellite flood-extent maps produced after an official activation.",
    strength: "High-quality maps used by responders worldwide.",
    gap: "On-demand only, after the disaster starts; typically hours to days of delay.",
  },
];

const WE = [
  { t: "All-weather eyes", d: "Sentinel-1 radar maps water through monsoon cloud, day and night, where optical satellites go blind." },
  { t: "AI you can run anywhere", d: "A 0.48 M-parameter LightUNet runs inside any browser. There are no GPU servers, so NGO images never leave the device." },
  { t: "Live river intelligence", d: "GloFAS discharge and rainfall for Pakistan's main rivers, scored against 2- and 5-year return flows and refreshed every 10 minutes." },
  { t: "One transparent risk score", d: "Extent or discharge anomaly, trend and rainfall combine into a 0–100 score with published weights. Anyone can audit why it said DANGER." },
  { t: "Last-mile language", d: "English + Urdu WhatsApp alerts, voice alerts, and a one-page printable bulletin with recommended actions." },
  { t: "Honest by design", d: "Every screen is labelled LIVE, AI, SIMULATED or REPLAY. Metrics come from an unseen country, and the limitations are stated plainly." },
];

const COMPARE = [
  ["Sees through cloud / at night", "partial", "no", "no", "yes", "yes"],
  ["Live river discharge", "yes", "yes", "yes", "no", "yes"],
  ["Available before a disaster", "yes", "yes", "yes", "no", "yes"],
  ["Urdu alerts & guidance", "partial", "no", "no", "no", "yes"],
  ["Upload your own image", "no", "no", "no", "no", "yes"],
  ["Explainable risk score", "partial", "yes", "partial", "partial", "yes"],
  ["Printable NGO bulletin", "yes", "no", "no", "partial", "yes"],
  ["Free & open", "yes", "yes", "yes", "yes", "yes"],
];
const COLS = ["FFD / PMD", "GloFAS", "Flood Hub", "Rapid mapping", "Smart River Eye"];

function Cell({ v }: { v: string }) {
  const map: Record<string, [string, string]> = {
    yes: ["✓", "text-risk-normal"],
    no: ["—", "text-ink-muted"],
    partial: ["◐", "text-risk-watch"],
  };
  const [sym, cls] = map[v] ?? [v, ""];
  return <span className={`font-semibold ${cls}`}>{sym}</span>;
}

export function AboutView() {
  return (
    <div className="flex min-h-screen flex-col">
      <MissionNav />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-16 px-4 pt-24 pb-20 sm:px-6 lg:px-8">
        {/* WHY */}
        <motion.section {...fade} className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
          <div className="space-y-4">
            <p className="font-mono text-[11px] tracking-[0.25em] text-water uppercase">Why Smart River Eye exists</p>
            <h1 className="font-heading text-4xl leading-tight font-semibold sm:text-5xl">
              Warnings exist. They just don&apos;t reach the riverbank in time.
            </h1>
            <p className="text-base leading-relaxed text-ink-muted">
              In 2022, Pakistan&apos;s monsoon floods affected around <b className="text-ink-primary">33 million people</b> and killed more than{" "}
              <b className="text-ink-primary">1,700</b>. The post-disaster needs assessment estimated about <b className="text-ink-primary">US$30 billion</b> in damage and losses.
              Forecasts were issued, but the gap between a technical forecast and a family in the katcha area deciding to move their
              livestock is where lives are lost.
            </p>
            <p className="text-base leading-relaxed text-ink-muted">
              Smart River Eye bridges that gap: <b className="text-ink-primary">satellite + live river data → one clear risk score → Urdu and English action</b>,
              built for NGOs and district authorities that have no GIS team and no budget.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {[
              ["33M", "people affected, 2022"],
              ["1,700+", "lives lost, 2022"],
              ["~$30B", "damage & losses (PDNA)"],
              ["6–12 days", "Sentinel-1 revisit; cloud-proof"],
            ].map(([n, l]) => (
              <div key={l} className="glow-card p-5">
                <p className="font-heading text-3xl font-bold text-water">{n}</p>
                <p className="mt-1 text-sm text-ink-muted">{l}</p>
              </div>
            ))}
          </div>
        </motion.section>

        {/* WHAT OTHERS DO */}
        <motion.section {...fade} className="space-y-5">
          <div>
            <p className="font-mono text-[11px] tracking-[0.25em] text-water uppercase">What others do</p>
            <h2 className="font-heading text-3xl font-semibold">Strong systems, with a last-mile gap</h2>
            <p className="mt-1 max-w-3xl text-sm text-ink-muted">
              We build on these systems, not against them. Our live discharge data comes from GloFAS itself.
            </p>
          </div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {OTHERS.map((o) => (
              <div key={o.who} className="glow-card lift flex flex-col gap-2 p-5">
                <h3 className="font-heading text-lg font-semibold">{o.who}</h3>
                <p className="text-sm text-ink-muted">{o.what}</p>
                <p className="text-sm"><span className="font-semibold text-risk-normal">Strength · </span>{o.strength}</p>
                <p className="text-sm"><span className="font-semibold text-risk-warning">Gap · </span>{o.gap}</p>
              </div>
            ))}
          </div>
        </motion.section>

        {/* WHAT WE DO */}
        <motion.section {...fade} className="space-y-5">
          <div>
            <p className="font-mono text-[11px] tracking-[0.25em] text-water uppercase">What we do</p>
            <h2 className="font-heading text-3xl font-semibold">Six things, done together, in one free tool</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {WE.map((w, i) => (
              <div key={w.t} className="glow-card p-5">
                <span className="font-mono text-xs text-water">0{i + 1}</span>
                <h3 className="mt-1 font-heading text-lg font-semibold">{w.t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-ink-muted">{w.d}</p>
              </div>
            ))}
          </div>
        </motion.section>

        {/* COMPARISON */}
        <motion.section {...fade} className="space-y-4">
          <div>
            <p className="font-mono text-[11px] tracking-[0.25em] text-water uppercase">Side by side</p>
            <h2 className="font-heading text-3xl font-semibold">Where Smart River Eye fits</h2>
          </div>
          <div className="glow-card overflow-x-auto p-2">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-hairline font-mono text-[11px] text-ink-muted uppercase">
                  <th className="px-3 py-2">Capability</th>
                  {COLS.map((c) => (
                    <th key={c} className={`px-3 py-2 text-center ${c === "Smart River Eye" ? "text-water" : ""}`}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {COMPARE.map(([cap, ...vals]) => (
                  <tr key={cap} className="border-b border-hairline last:border-0">
                    <td className="px-3 py-2">{cap}</td>
                    {vals.map((v, i) => (
                      <td key={i} className={`px-3 py-2 text-center ${i === vals.length - 1 ? "bg-water/5" : ""}`}><Cell v={v} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-3 pt-2 pb-1 text-xs text-ink-muted">✓ yes · ◐ partial · — not offered. This is our assessment of public-facing features as used by NGOs, not a judgement of scientific quality.</p>
          </div>
        </motion.section>

        {/* WHO IT'S FOR + CTA */}
        <motion.section {...fade} className="grid gap-4 md:grid-cols-3">
          {[
            ["NGOs & relief workers", "Check river risk, print a bulletin, brief a field team, with no GIS skills needed."],
            ["District authorities", "One screen for all major rivers, with thresholds tied to return-period flows and Urdu messages ready to send."],
            ["Communities", "Plain-language Urdu alerts and voice messages, and an assistant that answers safety questions."],
          ].map(([t, d]) => (
            <div key={t} className="glow-card p-5">
              <h3 className="font-heading text-lg font-semibold">{t}</h3>
              <p className="mt-1 text-sm text-ink-muted">{d}</p>
            </div>
          ))}
          <div className="flex flex-wrap gap-3 md:col-span-3">
            <Link href="/monitor" className="rounded-lg bg-water px-5 py-3 text-sm font-semibold text-white">Open the live monitor →</Link>
            <Link href="/analyze" className="rounded-lg border border-hairline bg-surface px-5 py-3 text-sm font-semibold text-ink-primary">Try the AI on an image</Link>
            <Link href="/evidence" className="rounded-lg border border-hairline bg-surface px-5 py-3 text-sm font-semibold text-ink-primary">See the evidence</Link>
          </div>
        </motion.section>
      </main>
      <MissionFooter mock={false} />
    </div>
  );
}
