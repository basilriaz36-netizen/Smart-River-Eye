"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { PhoneQr } from "@/components/ui/phone-qr";
import { Activity, CloudRain, FileText, History, Satellite, ShieldCheck } from "lucide-react";

const FEATURES = [
  { href: "/monitor", icon: Activity, title: "Live River Monitor", tag: "LIVE DATA", tagColor: "#16803D", text: "Real-time discharge and rainfall for the Indus, Kabul, Jhelum and Chenab, a national risk map, and replays of the 2010, 2014 and 2022 floods." },
  { href: "/analyze", icon: Satellite, title: "Analyze Your Image", tag: "ON-DEVICE AI", tagColor: "#0C6196", text: "Upload a satellite image and get water extent, flood risk and confidence in seconds. Includes 20 held-out test images and a live accuracy benchmark." },
  { href: "/simulate", icon: CloudRain, title: "Flood Simulator", tag: "SIMULATED", tagColor: "#A87800", text: "Control rain, drainage and water level yourself, and watch the risk engine, river gauge and bilingual voice alerts react hour by hour." },
  { href: "/bulletin", icon: FileText, title: "Official Bulletin", tag: "PDF", tagColor: "#2180BA", text: "A one-page English + Urdu flood bulletin with recommended actions for district control rooms and NGOs, printable in one click." },
  { href: "/live", icon: History, title: "Radar Replay", tag: "REPLAY", tagColor: "#7C3AED", text: "Step through Sentinel-1 passes with AI water masks, before/after comparison and a what-if storm swell." },
  { href: "/evidence", icon: ShieldCheck, title: "Evidence & Honesty", tag: "VERIFIED", tagColor: "#D6580C", text: "Train/validation/test metrics on unseen regions, baselines, training curves and plainly stated limitations." },
];

const STEPS = [
  { n: "01", t: "Observe", d: "Sentinel-1 radar sees through monsoon cloud, day and night. GloFAS tracks river discharge." },
  { n: "02", t: "Detect", d: "The LightUNet deep-learning model maps every water pixel. It runs in your browser." },
  { n: "03", t: "Score", d: "One transparent formula combines extent or discharge anomaly, trend and rainfall into a risk score from 0 to 100." },
  { n: "04", t: "Warn", d: "English + Urdu WhatsApp alerts, voice alerts and printable bulletins reach NGOs and communities." },
];

export function FeatureHub() {
  return (
    <section id="features" className="relative mx-auto max-w-7xl space-y-12 px-4 py-20 sm:px-6 lg:px-8">
      <div className="space-y-3 text-center">
        <p className="font-mono text-[11px] tracking-[0.25em] text-water uppercase">What you can do here</p>
        <h2 className="font-heading text-3xl font-semibold sm:text-5xl">
          From a satellite pixel to a <span className="text-gradient-river">life-saving warning</span>
        </h2>
        <p className="mx-auto max-w-2xl text-sm text-ink-muted sm:text-base">
          Every screen is labelled LIVE, AI, SIMULATED or REPLAY, so you always know what you&apos;re looking at.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f, i) => (
          <motion.div
            key={f.href}
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.5, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
          >
            <Link href={f.href} className="glow-card lift group block h-full p-5">
              <div className="flex items-center justify-between">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-water/20 bg-water/[0.07] text-water transition-colors group-hover:bg-water group-hover:text-white" aria-hidden="true"><f.icon size={20} strokeWidth={1.7} /></span>
                <span className="rounded-full border px-2 py-0.5 font-mono text-[10px] tracking-wider" style={{ color: f.tagColor, borderColor: `${f.tagColor}66` }}>
                  {f.tag}
                </span>
              </div>
              <h3 className="mt-4 font-heading text-lg font-semibold text-ink-primary group-hover:text-water">{f.title} →</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">{f.text}</p>
            </Link>
          </motion.div>
        ))}
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="glow-card p-5">
          <p className="mb-4 font-mono text-[11px] tracking-[0.2em] text-water uppercase">How it works</p>
          <ol className="grid gap-4 sm:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.n} className="relative">
                <span className="font-mono text-2xl font-bold text-gradient-river">{s.n}</span>
                {i < STEPS.length - 1 && <span aria-hidden="true" className="absolute top-4 right-0 hidden h-px w-1/3 bg-gradient-to-r from-water/60 to-transparent sm:block" />}
                <p className="mt-1 font-heading font-semibold text-ink-primary">{s.t}</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-muted">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
        <PhoneQr />
      </div>
    </section>
  );
}
