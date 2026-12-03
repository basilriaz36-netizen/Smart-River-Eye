"use client";

import { useEffect, useMemo, useState } from "react";
import { Brain, Database, Download, ExternalLink, FolderGit2, Server, TestTube2, Monitor as MonitorIcon } from "lucide-react";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";

const REPO = "https://github.com/basilriaz36-netizen/Smart-River-Eye";
const tree = (p: string) => `${REPO}/tree/master/${p}`;
const blob = (p: string) => `${REPO}/blob/master/${p}`;

type Link = { label: string; path: string; note: string; dir?: boolean };
const GROUPS: { title: string; icon: typeof Server; intro: string; links: Link[] }[] = [
  {
    title: "Backend API (FastAPI + SQLite)",
    icon: Server,
    intro: "Python service that stores scenes, computes risk, runs forecasts and dispatches alerts.",
    links: [
      { label: "backend/", path: "backend", note: "Whole backend folder", dir: true },
      { label: "main.py", path: "backend/main.py", note: "App entry point, router wiring, CORS, startup" },
      { label: "database.py", path: "backend/database.py", note: "SQLAlchemy engine and session" },
      { label: "models/tables.py", path: "backend/models/tables.py", note: "Database schema (all tables below)" },
      { label: "models/schemas.py", path: "backend/models/schemas.py", note: "Pydantic request / response models" },
      { label: "routers/", path: "backend/routers", note: "REST endpoints: alerts, forecast, ingest, readings, rainfall, chat, health", dir: true },
      { label: "services/risk.py", path: "backend/services/risk.py", note: "Risk formula: 0.60 extent + 0.25 trend + 0.15 rain" },
      { label: "services/forecast_service.py", path: "backend/services/forecast_service.py", note: "Water-extent forecast with uncertainty band" },
      { label: "services/alert_dispatch.py", path: "backend/services/alert_dispatch.py", note: "WhatsApp chain: Meta Cloud API → CallMeBot → log" },
      { label: "services/inference.py", path: "backend/services/inference.py", note: "Server-side model inference" },
    ],
  },
  {
    title: "Machine learning",
    icon: Brain,
    intro: "Training, calibration and sample generation for the LightUNet v2 flood segmentation model.",
    links: [
      { label: "ml/scripts/train_lightunet.py", path: "ml/scripts/train_lightunet.py", note: "Model, data loader and training loop" },
      { label: "ml/scripts/calibrate_v2.py", path: "ml/scripts/calibrate_v2.py", note: "Threshold calibration on held-out chips" },
      { label: "ml/scripts/make_samples_50.py", path: "ml/scripts/make_samples_50.py", note: "Builds the 50 risk-sorted test images on /analyze" },
      { label: "ml/scripts/download_etci.py", path: "ml/scripts/download_etci.py", note: "Dataset download (ETCI 2021, Sentinel-1)" },
      { label: "metrics_v2.json", path: "frontend/public/models/metrics_v2.json", note: "Published test / validation / calibration metrics" },
    ],
  },
  {
    title: "Web app (Next.js)",
    icon: MonitorIcon,
    intro: "The site you are using. The model runs in the browser with ONNX Runtime Web.",
    links: [
      { label: "frontend/app/", path: "frontend/app", note: "Pages and API routes", dir: true },
      { label: "lib/flood-ai.ts", path: "frontend/lib/flood-ai.ts", note: "In-browser inference and overlays" },
      { label: "lib/risk.ts", path: "frontend/lib/risk.ts", note: "Same risk formula as the backend" },
      { label: "lib/hydro.ts", path: "frontend/lib/hydro.ts", note: "Live GloFAS river discharge (Open-Meteo)" },
      { label: "api/hydro/route.ts", path: "frontend/app/api/hydro/route.ts", note: "Cached proxy for live river data" },
      { label: "api/whatsapp/send/route.ts", path: "frontend/app/api/whatsapp/send/route.ts", note: "Real WhatsApp sending route" },
    ],
  },
  {
    title: "Tests",
    icon: TestTube2,
    intro: "Pytest suite for the API, the risk formula and alert delivery.",
    links: [
      { label: "backend/tests/", path: "backend/tests", note: "All backend tests", dir: true },
      { label: "test_risk_golden.py", path: "backend/tests/test_risk_golden.py", note: "Golden values for the risk formula" },
      { label: "test_whatsapp_alerts.py", path: "backend/tests/test_whatsapp_alerts.py", note: "Alert dispatch chain" },
    ],
  },
];

interface Col { name: string; type: string; pk: boolean }
interface Table { name: string; columns: Col[]; count: number; rows: Record<string, unknown>[] }
interface Db { file: string; source: string; description: string; size_kb: number; tables: Table[] }
interface Snapshot { generated_at: string; databases: Db[] }

function cell(v: unknown) {
  if (v === null || v === undefined) return <span className="text-ink-muted/60">null</span>;
  if (typeof v === "number") return Number.isInteger(v) ? v : v.toFixed(3);
  return String(v);
}

export function SystemView() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [err, setErr] = useState(false);
  const [dbIdx, setDbIdx] = useState(0);
  const [tname, setTname] = useState<string>("");

  useEffect(() => {
    fetch("/db/snapshot.json")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: Snapshot) => {
        setSnap(j);
        const first = j.databases[0]?.tables.find((t) => t.count > 0);
        if (first) setTname(first.name);
      })
      .catch(() => setErr(true));
  }, []);

  const db = snap?.databases[dbIdx];
  const table = useMemo(() => db?.tables.find((t) => t.name === tname) ?? db?.tables[0], [db, tname]);

  return (
    <div className="flex min-h-screen flex-col">
      <MissionNav />
      <main className="mx-auto w-full max-w-7xl flex-1 space-y-8 px-4 pt-20 pb-16 sm:px-6 lg:px-8">
        <header className="space-y-3">
          <p className="font-mono text-[11px] tracking-[0.2em] text-water uppercase">For reviewers</p>
          <h1 className="font-heading text-3xl font-semibold text-ink-primary sm:text-4xl">Source code &amp; database</h1>
          <p className="max-w-3xl text-ink-muted">
            Everything behind this site is open. Use the links to read the backend, model and web code on GitHub, or browse
            the project database right here. Phone numbers and keys are masked in the public copy.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <a href={REPO} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-water px-4 py-2 text-sm font-semibold text-void hover:brightness-110">
              <FolderGit2 size={16} aria-hidden="true" /> Open the GitHub repository
            </a>
            <a href={tree("backend")} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-hairline px-4 py-2 text-sm text-ink-primary hover:border-water/50">
              <Server size={16} aria-hidden="true" /> Backend code
            </a>
            <a href="#database" className="inline-flex items-center gap-2 rounded-lg border border-hairline px-4 py-2 text-sm text-ink-primary hover:border-water/50">
              <Database size={16} aria-hidden="true" /> Browse the database
            </a>
          </div>
        </header>

        <section className="grid gap-5 md:grid-cols-2">
          {GROUPS.map((g) => (
            <div key={g.title} className="glow-card space-y-3 p-5">
              <div className="flex items-center gap-2">
                <g.icon size={18} strokeWidth={1.75} className="text-water" aria-hidden="true" />
                <h2 className="font-heading text-lg font-semibold text-ink-primary">{g.title}</h2>
              </div>
              <p className="text-sm text-ink-muted">{g.intro}</p>
              <ul className="divide-y divide-hairline">
                {g.links.map((l) => (
                  <li key={l.path}>
                    <a href={l.dir ? tree(l.path) : blob(l.path)} target="_blank" rel="noreferrer" className="group flex items-start justify-between gap-3 py-2">
                      <span>
                        <span className="font-mono text-[13px] text-ink-primary group-hover:text-water">{l.label}</span>
                        <span className="block text-xs text-ink-muted">{l.note}</span>
                      </span>
                      <ExternalLink size={14} className="mt-1 shrink-0 text-ink-muted group-hover:text-water" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>

        <section id="database" className="glow-card scroll-mt-24 space-y-4 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Database size={18} strokeWidth={1.75} className="text-water" aria-hidden="true" />
                <h2 className="font-heading text-xl font-semibold text-ink-primary">Database browser (SQLite)</h2>
              </div>
              <p className="mt-1 max-w-3xl text-sm text-ink-muted">
                Read-only snapshot of the backend database. Schema lives in{" "}
                <a href={blob("backend/models/tables.py")} target="_blank" rel="noreferrer" className="font-mono text-water underline underline-offset-2">
                  backend/models/tables.py
                </a>
                . Download the file and open it in any SQLite viewer (e.g. DB Browser for SQLite).
                {snap && <> Snapshot taken {new Date(snap.generated_at).toLocaleString()}.</>}
              </p>
            </div>
            {snap && (
              <div className="flex flex-wrap gap-2">
                {snap.databases.map((d) => (
                  <a key={d.file} href={`/db/${d.file}`} download className="inline-flex items-center gap-1.5 rounded-lg border border-hairline px-3 py-2 text-xs text-ink-primary hover:border-water/50">
                    <Download size={14} aria-hidden="true" /> {d.file} ({d.size_kb} KB)
                  </a>
                ))}
                <a href="/db/snapshot.json" target="_blank" className="inline-flex items-center gap-1.5 rounded-lg border border-hairline px-3 py-2 text-xs text-ink-primary hover:border-water/50">
                  JSON
                </a>
              </div>
            )}
          </div>

          {err && <p className="text-sm text-risk-danger">The database snapshot could not be loaded.</p>}
          {!snap && !err && <p className="text-sm text-ink-muted">Loading snapshot…</p>}

          {snap && db && (
            <>
              <div className="flex flex-wrap gap-2">
                {snap.databases.map((d, i) => (
                  <button
                    key={d.file}
                    type="button"
                    onClick={() => {
                      setDbIdx(i);
                      setTname(d.tables.find((t) => t.count > 0)?.name ?? d.tables[0]?.name ?? "");
                    }}
                    className={`rounded-full border px-3 py-1 text-xs ${i === dbIdx ? "border-water bg-water/10 font-semibold text-ink-primary" : "border-hairline text-ink-muted"}`}
                  >
                    {d.description}
                  </button>
                ))}
              </div>
              <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
                <nav aria-label="Tables" className="flex gap-1 overflow-x-auto lg:flex-col">
                  {db.tables.map((t) => (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => setTname(t.name)}
                      className={`flex shrink-0 items-center justify-between gap-3 rounded-lg px-3 py-1.5 text-left font-mono text-xs ${table?.name === t.name ? "bg-water/15 text-ink-primary" : "text-ink-muted hover:bg-black/[0.03]"}`}
                    >
                      {t.name}
                      <span className="text-[10px]">{t.count}</span>
                    </button>
                  ))}
                </nav>
                {table && (
                  <div className="min-w-0 space-y-3">
                    <div className="flex flex-wrap gap-1.5">
                      {table.columns.map((c) => (
                        <span key={c.name} className="rounded border border-hairline px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                          {c.pk && <span className="text-water">PK </span>}
                          <b className="text-ink-primary">{c.name}</b> {c.type.toLowerCase()}
                        </span>
                      ))}
                    </div>
                    {table.count === 0 ? (
                      <p className="text-sm text-ink-muted">This table is empty in the snapshot.</p>
                    ) : (
                      <div className="max-h-[460px] overflow-auto rounded-lg border border-hairline">
                        <table className="w-full text-left font-mono text-[11px]">
                          <thead className="sticky top-0 bg-[var(--panel,#f6f8fa)]">
                            <tr>
                              {table.columns.map((c) => (
                                <th key={c.name} className="border-b border-hairline px-2 py-1.5 whitespace-nowrap text-ink-muted">
                                  {c.name}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {table.rows.map((r, i) => (
                              <tr key={i} className="odd:bg-black/[0.02]">
                                {table.columns.map((c) => (
                                  <td key={c.name} className="max-w-[260px] truncate px-2 py-1 whitespace-nowrap text-ink-primary" title={String(r[c.name] ?? "")}>
                                    {cell(r[c.name])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {table.count > table.rows.length && (
                      <p className="text-xs text-ink-muted">Showing the first {table.rows.length} of {table.count} rows. Download the .db file for all rows.</p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </main>
      <MissionFooter />
    </div>
  );
}
