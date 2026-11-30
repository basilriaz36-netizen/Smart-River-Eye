import fs from "node:fs";
import path from "node:path";
import { type RiskConfig } from "@/lib/risk";
import {
  type LandingDataBundle,
  type MetricsData,
  type ReadLogData,
  type SiteItem,
  type TimelineResponse,
  buildFromRawExport,
} from "@/lib/sre-api";

function readExportJson<T>(filename: string): T {
  const filePath = path.join(process.cwd(), "public", "export", filename);
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T;
}

function loadBuiltStaticExport() {
  const readLog = readExportJson<ReadLogData>("read_log.json");
  const sites = readExportJson<Parameters<typeof buildFromRawExport>[0]["sites"]>("sites.json");
  const scenes = readExportJson<Parameters<typeof buildFromRawExport>[0]["scenes"]>("scenes.json");
  const forecasts = readExportJson<Parameters<typeof buildFromRawExport>[0]["forecasts"]>("forecasts.json");
  const riskConfig = readExportJson<RiskConfig>("risk_config.json");
  const metrics = readExportJson<MetricsData>("metrics.json");

  return buildFromRawExport({
    readLog,
    sites,
    scenes,
    forecasts,
    riskConfig,
    metrics,
  });
}

export function loadInitialLandingBundle(): LandingDataBundle {
  const built = loadBuiltStaticExport();
  return {
    mock: built.mock,
    sites: built.sites,
    redRiverTimeline: built.timelines["redrivernorth"] || Object.values(built.timelines)[0],
    riskConfig: built.riskConfig,
    metrics: built.metrics,
  };
}

import { type EvidenceBundle, buildStaticEvidence } from "@/lib/evidence";

export interface InitialLiveBundle {
  mock: boolean;
  sites: SiteItem[];
  timelines: Record<string, TimelineResponse>;
  riskConfig: RiskConfig;
}

export function loadInitialLiveBundle(): InitialLiveBundle {
  const built = loadBuiltStaticExport();
  return {
    mock: built.mock,
    sites: built.sites,
    timelines: built.timelines,
    riskConfig: built.riskConfig,
  };
}

export function loadInitialEvidenceBundle(): EvidenceBundle {
  const readLog = readExportJson<ReadLogData>("read_log.json");
  const sites = readExportJson<Parameters<typeof buildFromRawExport>[0]["sites"]>("sites.json");
  const scenes = readExportJson<Parameters<typeof buildFromRawExport>[0]["scenes"]>("scenes.json");
  const forecasts = readExportJson<Parameters<typeof buildFromRawExport>[0]["forecasts"]>("forecasts.json");
  const riskConfig = readExportJson<RiskConfig>("risk_config.json");
  const metrics = readExportJson<MetricsData>("metrics.json");
  const built = buildFromRawExport({ readLog, sites, scenes, forecasts, riskConfig, metrics });
  return buildStaticEvidence(readLog, metrics, built.sites, built.timelines);
}
