"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SUGGESTIONS, URDU_SAFETY, isUrdu, matchKb, mostlyUrdu } from "@/lib/assistant-kb";
import { STATIONS, fetchHydro } from "@/lib/hydro";

interface Msg {
  role: "user" | "assistant";
  text: string;
  link?: { href: string; label: string };
  source?: string;
}

const LEVELS = (s: number) => (s >= 75 ? "DANGER" : s >= 55 ? "WARNING" : s >= 30 ? "WATCH" : "NORMAL");

async function liveAnswer(q: string): Promise<Msg | null> {
  const t = q.toLowerCase();
  if (!/(risk|level|discharge|now|current|today|live)/.test(t)) return null;
  const st = STATIONS.find((s) => t.includes(s.id) || t.includes(s.river.toLowerCase().split(" ")[0]));
  if (!st) return null;
  try {
    const s = await fetchHydro(st);
    return {
      role: "assistant",
      source: "live · GloFAS via Open-Meteo",
      text: `${st.river} at ${st.name}: discharge ${Math.round(s.today).toLocaleString()} m³/s (${Math.round((s.today / Math.max(1, s.qNormalToday)) * 100)}% of seasonal normal). The 7-day forecast peak is ${Math.round(s.peakNext7).toLocaleString()} m³/s on ${s.peakNext7Date}. Rain: ${s.rainPast24.toFixed(1)} mm in the last 24 h, ${s.rainNext48.toFixed(1)} mm forecast over the next 48 h. Hydrometric risk is ${s.score.toFixed(0)}/100 (${LEVELS(s.score)}).`,
      link: { href: "/monitor", label: "Open Monitor" },
    };
  } catch {
    return null;
  }
}

async function metricsAnswer(q: string): Promise<Msg | null> {
  if (!/(accura|iou|f1|precision|recall|metric|performance|score of the model|how good)/i.test(q)) return null;
  try {
    const m = await fetch("/models/metrics_v2.json").then((r) => r.json());
    const p = (x: number) => `${(x * 100).toFixed(1)}%`;
    return {
      role: "assistant",
      source: "metrics_v2.json",
      text: `LightUNet v2 water segmentation (pixel level). Train IoU ${p(m.train.iou)}, validation (Florence) IoU ${p(m.val.iou)}, zero-shot test (Bangladesh, never seen) IoU ${p(m.test.iou)}, F1 ${p(m.test.f1)}, precision ${p(m.test.precision)}, recall ${p(m.test.recall)}. The VV radar-threshold baseline gets IoU ${p(m.baseline_vv_threshold.iou)} on the same test set, and "predict all dry" gets 0%. The mean per-image water % error on the test set is ${m.test_chip_water_pct_mae.toFixed(1)} percentage points.`,
      link: { href: "/evidence", label: "See evidence" },
    };
  } catch {
    return null;
  }
}

export function Assistant() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      role: "assistant",
      text: "Assalam-o-Alaikum! I'm the Smart River Eye assistant. Ask me about live river risk, the AI model, how to read the maps, or flood safety. English or اردو.",
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, open]);

  if (pathname === "/dashboard") return null; // legacy page has its own widget

  async function ask(q: string) {
    const message = q.trim();
    if (!message || busy) return;
    setText("");
    setMsgs((m) => [...m, { role: "user", text: message }]);
    setBusy(true);
    let reply: Msg | null = null;
    try {
      // 1) LLM if configured on the server
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history: msgs.slice(-6) }),
      });
      if (r.ok) {
        const b = (await r.json()) as { reply?: string };
        if (b.reply) reply = { role: "assistant", text: b.reply, source: "LLM (grounded)" };
      }
    } catch {
      /* offline */
    }
    if (!reply) reply = await liveAnswer(message);
    if (!reply) reply = await metricsAnswer(message);
    if (!reply && mostlyUrdu(message)) reply = { role: "assistant", text: URDU_SAFETY, source: "offline knowledge base" };
    if (!reply) {
      const k = matchKb(message);
      reply = k
        ? { role: "assistant", text: k.answer, link: k.link, source: "offline knowledge base" }
        : {
            role: "assistant",
            text: "I can answer questions about live river risk (try “Indus risk now”), the AI model and its accuracy, the risk formula, uploading images, the simulator, alerts, and flood safety.",
          };
    }
    setMsgs((m) => [...m, reply!]);
    setBusy(false);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    ask(text);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Close assistant" : "Open assistant"}
        className="no-print fixed right-4 bottom-4 z-50 flex h-14 w-14 items-center justify-center rounded-full border border-water/50 bg-surface shadow-water-glow transition-transform hover:scale-105"
      >
        {open ? (
          <span className="text-xl text-water">×</span>
        ) : (
          <svg viewBox="0 0 24 24" className="h-6 w-6 text-water" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M4 5h16v11H8l-4 4z" strokeLinejoin="round" />
            <path d="M8 10h8M8 13h5" strokeLinecap="round" />
          </svg>
        )}
      </button>
      {open && (
        <div className="no-print fixed right-4 bottom-20 z-50 flex h-[min(34rem,calc(100vh-7rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-hairline bg-surface/95 shadow-2xl backdrop-blur-md">
          <div className="flex items-center gap-2 border-b border-hairline px-4 py-3">
            <span className="h-2 w-2 rounded-full bg-risk-normal shadow-[0_0_8px_#16803D]" />
            <p className="font-heading text-sm font-semibold text-ink-primary">River Eye Assistant</p>
            <span className="ml-auto font-mono text-[10px] text-ink-muted">free · grounded</span>
          </div>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {msgs.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
                <div
                  dir={mostlyUrdu(m.text) ? "rtl" : "ltr"}
                  className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm ${m.role === "user" ? "bg-water/15 text-ink-primary" : "border border-hairline bg-void/60 text-ink-primary"} ${mostlyUrdu(m.text) ? "font-urdu leading-loose" : ""}`}
                >
                  {m.text}
                  {m.link && (
                    <Link href={m.link.href} onClick={() => setOpen(false)} className="mt-1 block text-xs text-water underline">
                      {m.link.label} →
                    </Link>
                  )}
                  {m.source && <p className="mt-1 font-mono text-[9px] text-ink-muted">{m.source}</p>}
                </div>
              </div>
            ))}
            {busy && <p className="font-mono text-xs text-ink-muted">thinking…</p>}
            <div ref={endRef} />
          </div>
          <div className="flex gap-1.5 overflow-x-auto px-3 pb-2 [scrollbar-width:none]">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => ask(s)} className={`shrink-0 rounded-full border border-hairline px-2.5 py-1 text-[11px] text-ink-muted hover:border-water/50 hover:text-ink-primary ${isUrdu(s) ? "font-urdu" : ""}`}>
                {s}
              </button>
            ))}
          </div>
          <form onSubmit={onSubmit} className="flex gap-2 border-t border-hairline p-3">
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask anything… / سوال پوچھیں" className="flex-1 rounded-lg border border-hairline bg-void px-3 py-2 text-sm text-ink-primary placeholder:text-ink-muted" />
            <button type="submit" disabled={busy} className="rounded-lg bg-water px-3 py-2 text-sm font-semibold text-void disabled:opacity-50">
              Send
            </button>
          </form>
        </div>
      )}
    </>
  );
}
