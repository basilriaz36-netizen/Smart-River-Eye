"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { FeatureHub } from "@/components/landing/feature-hub";
import { RadarHero } from "@/components/landing/radar-hero";
import { ChapterBeforeAfter } from "@/components/landing/chapter-before-after";
import { ChapterTimelapse } from "@/components/landing/chapter-timelapse";
import { ChapterRiskSandbox } from "@/components/landing/chapter-risk-sandbox";
import { ChapterWhatsApp } from "@/components/landing/chapter-whatsapp";
import { ChapterHonesty } from "@/components/landing/chapter-honesty";
import { type LandingDataBundle, fetchLandingBundle } from "@/lib/sre-api";

const CHAPTER_TRANSITION = {
  initial: { opacity: 0, y: 18 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, amount: 0.18 },
  transition: { type: "spring" as const, stiffness: 120, damping: 22 },
};

export function LandingExperience({ initialBundle }: { initialBundle: LandingDataBundle }) {
  const [bundle, setBundle] = useState<LandingDataBundle>(initialBundle);

  useEffect(() => {
    let active = true;
    fetchLandingBundle()
      .then((fresh) => {
        if (active) setBundle(fresh);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const scenes = bundle.redRiverTimeline.scenes;
  const peakScene = useMemo(() => {
    if (!scenes.length) return null;
    return scenes.reduce((best, s) => (s.water_pct > best.water_pct ? s : best), scenes[0]);
  }, [scenes]);

  const totalPasses = useMemo(
    () => bundle.sites.reduce((sum, s) => sum + s.n_scenes, 0),
    [bundle.sites],
  );

  return (
    <div className="min-h-screen bg-void text-ink-primary selection:bg-water/30 selection:text-ink-primary">
      <MissionNav />

      <main>
        <div className="theme-dark bg-void">
          <RadarHero scenes={scenes} mock={bundle.mock} />
        </div>

        <FeatureHub />

        <div className="theme-dark bg-void">
        {peakScene && (
          <motion.div {...CHAPTER_TRANSITION}>
            <ChapterBeforeAfter scene={peakScene} />
          </motion.div>
        )}

        <motion.div {...CHAPTER_TRANSITION}>
          <ChapterTimelapse scenes={scenes} />
        </motion.div>

        <motion.div {...CHAPTER_TRANSITION}>
          <ChapterRiskSandbox riskConfig={bundle.riskConfig} />
        </motion.div>

        <motion.div {...CHAPTER_TRANSITION}>
          <ChapterWhatsApp />
        </motion.div>

        <motion.div {...CHAPTER_TRANSITION}>
          <ChapterHonesty
            metrics={bundle.metrics}
            siteCount={bundle.sites.length}
            totalPasses={totalPasses}
            mock={bundle.mock}
          />
        </motion.div>
        </div>
      </main>

      <MissionFooter mock={bundle.mock} />
    </div>
  );
}
