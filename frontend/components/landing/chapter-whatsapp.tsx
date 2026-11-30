"use client";

import { useEffect, useState } from "react";
import { useReducedMotion } from "framer-motion";

const MESSAGES = {
  en: `[REPLAY] Smart River Eye — Bangladesh (Sylhet basin)
Risk level: DANGER (score 78.4/100)
Water extent: 17.0% of valid land area, 7d rain 142.0 mm (satellite pass 2017-03-26)
Note: Historical radar replay / what-if output, NOT a real-time river gauge. Follow NDMA / PDMA / local authority guidance.`,
  ur: `[REPLAY | سیٹلائٹ ری پلے] اسمارٹ ریور آئی — بنگلہ دیش (سلہٹ طاس)
خطرے کی سطح: شدید خطرہ (اسکور 78.4/100)
پانی کا پھیلاؤ: قابلِ پیمائش رقبے کا 17.0%، 7 روزہ بارش 142.0 ملی میٹر (پاس تاریخ 2017-03-26)
نوٹ: یہ سیٹلائٹ ری پلے ماڈل آؤٹ پٹ ہے، دریا کی براہِ راست پیمائش نہیں۔ این ڈی ایم اے / مقامی انتظامیہ کی ہدایات پر عمل کریں۔`,
};

export function ChapterWhatsApp() {
  const prefersReducedMotion = useReducedMotion();
  const [lang, setLang] = useState<"en" | "ur">("en");
  const fullText = MESSAGES[lang];
  const [charCount, setCharCount] = useState(fullText.length);

  useEffect(() => {
    if (prefersReducedMotion) {
      setCharCount(fullText.length);
      return;
    }
    setCharCount(0);
    const step = lang === "ur" ? 4 : 5;
    const id = window.setInterval(() => {
      setCharCount((prev) => {
        if (prev >= fullText.length) {
          window.clearInterval(id);
          return fullText.length;
        }
        return Math.min(fullText.length, prev + step);
      });
    }, 24);
    return () => window.clearInterval(id);
  }, [fullText, lang, prefersReducedMotion]);

  const visibleText = fullText.slice(0, charCount);
  const typingDone = charCount >= fullText.length;

  return (
    <section
      id="chapter-whatsapp"
      aria-labelledby="heading-whatsapp"
      className="border-t border-hairline bg-surface/35 py-20 sm:py-28"
    >
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
        <div className="lg:col-span-6">
          <div className="font-mono text-xs tracking-[0.16em] text-water uppercase">
            04 · Last-Mile Bilingual Dispatch
          </div>
          <h2
            id="heading-whatsapp"
            className="mt-2 font-heading text-3xl font-bold tracking-tight text-ink-primary sm:text-5xl"
          >
            It finds you where you already are.
          </h2>
          <p className="mt-4 max-w-lg text-sm leading-relaxed text-ink-muted sm:text-base">
            Residents do not check satellite portals during a monsoon night. Alerts route through Meta&apos;s WhatsApp Cloud API, fall back to CallMeBot, and render an on-screen preview if networks fail.
          </p>

          {/* Language toggle */}
          <div className="mt-6 inline-flex items-center rounded-xl border border-hairline bg-void p-1">
            <button
              type="button"
              onClick={() => setLang("en")}
              aria-pressed={lang === "en"}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-water ${
                lang === "en"
                  ? "bg-water text-void"
                  : "text-ink-muted hover:text-ink-primary"
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => setLang("ur")}
              aria-pressed={lang === "ur"}
              className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-water ${
                lang === "ur"
                  ? "bg-water text-void"
                  : "text-ink-muted hover:text-ink-primary"
              }`}
            >
              اردو (Urdu)
            </button>
          </div>

          <div className="mt-4 font-mono text-[11px] text-ink-muted">
            Pakistani numbers normalised automatically (`0300-1234567` → `+923001234567`).
          </div>
        </div>

        {/* Phone instrument mock-up */}
        <div className="flex justify-center lg:col-span-6">
          <div className="w-full max-w-[390px] rounded-[28px] border border-white/12 bg-[#070D14] p-3 shadow-2xl">
            {/* WhatsApp-style dark header */}
            <div className="flex items-center justify-between rounded-t-[20px] border-b border-hairline bg-[#0F1923] px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-risk-low/20 font-heading text-xs font-bold text-risk-low">
                  SRE
                </div>
                <div>
                  <div className="text-xs font-semibold text-ink-primary">
                    Smart River Eye Alert
                  </div>
                  <div className="font-mono text-[10px] text-risk-low">
                    Verified Demo Channel · +92 300 1234567
                  </div>
                </div>
              </div>
              <span className="rounded border border-hairline bg-void/70 px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                {lang.toUpperCase()}
              </span>
            </div>

            {/* Chat canvas */}
            <div className="min-h-[260px] rounded-b-[20px] bg-[#091018] p-4">
              <div
                dir={lang === "ur" ? "rtl" : "ltr"}
                lang={lang}
                className={`rounded-2xl rounded-tl-sm border border-risk-low/25 bg-[#10231F] p-3.5 text-ink-primary shadow-md ${
                  lang === "ur"
                    ? "font-urdu text-sm leading-[2.15] text-right"
                    : "whitespace-pre-line font-sans text-xs leading-relaxed text-left"
                }`}
              >
                {visibleText}
                {!typingDone && (
                  <span
                    aria-hidden="true"
                    className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse bg-water align-middle"
                  />
                )}
              </div>

              <div className="mt-3 flex items-center justify-between px-1 font-mono text-[10px] text-ink-muted">
                <span>CHAIN: META → CALLMEBOT → PREVIEW</span>
                <span className="text-risk-low">STATUS: ACCEPTED</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
