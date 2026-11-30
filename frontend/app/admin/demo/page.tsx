"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiGet, apiPost, type DemoStatus } from "@/lib/api";

const SCENARIOS = [
  ["calm", "Calm"],
  ["rising", "Rising extent"],
  ["rapid_onset", "Rapid onset"],
  ["connectivity_loss", "Connectivity loss"],
] as const;

export default function DemoPage() {
  const [status, setStatus] = useState<DemoStatus | null>(null);
  const [speed, setSpeed] = useState(1);
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");

  async function refresh() {
    setStatus(await apiGet<DemoStatus>("/demo/status"));
  }

  useEffect(() => {
    refresh().catch((error: Error) => setNote(error.message));
    const timer = window.setInterval(() => {
      refresh().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  async function run(path: string, body?: unknown) {
    try {
      await apiPost(path, body);
      setNote("Command sent.");
      await refresh();
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Request failed");
    }
  }

  return (
    <main className="control-room min-h-screen px-4 py-6 text-[#f6ead8]">
      <div className="mx-auto flex max-w-5xl flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[#6a4a32] pb-4">
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-[#e7b07a]">Control room</p>
            <h1 className="font-display text-4xl">Demonstration panel</h1>
          </div>
          <Link className="text-sm text-[#e7b07a]" href="/dashboard">
            Back to public desk
          </Link>
        </header>

        <section className="grid gap-3 rounded-3xl border border-[#6a4a32] bg-[#24180f]/80 p-5 sm:grid-cols-4">
          <Stat label="Mode" value={status?.mode ?? "—"} />
          <Stat label="Link" value={status?.link ?? "—"} />
          <Stat label="Index" value={String(status?.index ?? "—")} />
          <Stat label="Last scene" value={status?.last_source_id ?? "—"} />
        </section>

        <section className="rounded-3xl border border-[#6a4a32] p-5">
          <h2 className="text-sm uppercase tracking-[0.18em] text-[#e7b07a]">Holdout replay</h2>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="copper" onClick={() => run("/demo/replay/start", { speed, start_offset: 0 })}>
              Start
            </Button>
            <Button variant="ghost" onClick={() => run("/demo/replay/pause")}>
              Pause
            </Button>
            <Button variant="ghost" onClick={() => run("/demo/replay/reset")}>
              Reset
            </Button>
            <label className="text-sm">
              Speed {speed.toFixed(1)}
              <input
                className="ml-2 align-middle"
                max={8}
                min={0.5}
                onChange={(event) => setSpeed(Number(event.target.value))}
                step={0.5}
                type="range"
                value={speed}
              />
            </label>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {(status?.moments || []).map((moment) => (
              <button
                className="rounded-full border border-[#6a4a32] px-3 py-1 text-xs"
                key={moment.source_id}
                onClick={() => run("/demo/replay/jump", { source_id: moment.source_id })}
                type="button"
              >
                {moment.timestamp?.slice(0, 10) || moment.source_id}
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-[#6a4a32] p-5">
          <h2 className="text-sm uppercase tracking-[0.18em] text-[#e7b07a]">Scenario injection</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {SCENARIOS.map(([name, label]) => (
              <Button key={name} variant="ghost" onClick={() => run("/demo/scenario", { name })}>
                {label}
              </Button>
            ))}
          </div>
        </section>

        <section className="rounded-3xl border border-[#6a4a32] p-5">
          <h2 className="text-sm uppercase tracking-[0.18em] text-[#e7b07a]">Live stream (X-factor)</h2>
          <p className="mt-2 text-sm text-[#d8c2aa]">
            Phone / IP camera via HTTP snapshot. Proves source-agnostic ingestion; the trained flood
            model remains SAR-based. Optical frames are duplicated into VV/VH slots and tagged
            <code className="text-[#f6ead8]"> source_type=stream</code> — never claim they are Sentinel-1.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-xl bg-black/40 p-3 text-xs text-[#f6ead8]">
            {`python simulator/stream.py --url http://PHONE:8080/shot.jpg --api http://localhost:8000`}
          </pre>
        </section>

        <section className="rounded-3xl border border-[#6a4a32] p-5">
          <h2 className="text-sm uppercase tracking-[0.18em] text-[#e7b07a]">Test alert</h2>
          <form
            className="mt-4 flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              run("/demo/test-alert", { phone });
            }}
          >
            <Input className="max-w-xs border-[#6a4a32]" onChange={(event) => setPhone(event.target.value)} placeholder="03xx phone number" value={phone} />
            <Button type="submit" variant="copper">
              Send test alert
            </Button>
          </form>
          <p className="mt-3 text-sm text-[#d8c2aa]">{note || status?.error || "Gateway dry-runs until SMS_GATEWAY_URL is set."}</p>
        </section>
      </div>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs uppercase tracking-[0.16em] text-[#b89372]">{label}</p>
      <p className="mt-1 truncate text-lg">{value}</p>
    </div>
  );
}
