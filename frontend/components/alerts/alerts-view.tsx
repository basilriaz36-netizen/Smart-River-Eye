"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { MissionNav } from "@/components/mission-nav";
import { MissionFooter } from "@/components/mission-footer";
import { useAppShell } from "@/components/providers";
import { normalizePkPhone } from "@/lib/phone";
import {
  type AlertPreviewResponse,
  type AlertsConfigResponse,
  type HonestDeliveryStatus,
  type SiteAlertRecord,
  type SiteItem,
  type SubscriberRecord,
  createSubscriber,
  deleteSubscriber,
  fetchAlertPreviews,
  fetchAlertsConfig,
  fetchSiteAlerts,
  fetchSites,
  fetchSubscribers,
  riskDisplayLabel,
  sendTestWhatsApp,
  broadcastToSubscribers,
} from "@/lib/sre-api";
import { getCallMeBotKey, getOperatorKey, setCallMeBotKey, setOperatorKey, waLink } from "@/lib/whatsapp";
import { MessageCircle, Send } from "lucide-react";
import { type RiskLevel } from "@/lib/risk";

function deliveryBadgeClass(st: HonestDeliveryStatus | string): string {
  if (st === "accepted") return "border-risk-low/45 bg-risk-low/12 text-risk-low";
  if (st === "failed") return "border-risk-danger/45 bg-risk-danger/12 text-risk-danger";
  if (st === "ready") return "border-water/45 bg-water/10 text-water";
  if (st === "skipped") return "border-hairline bg-black/[0.03] text-ink-muted";
  return "border-risk-watch/45 bg-risk-watch/12 text-risk-watch";
}

function channelDisplay(ch: string): string {
  if (ch === "meta_whatsapp") return "Meta WhatsApp Cloud";
  if (ch === "callmebot" || ch === "whatsapp_callmebot") return "CallMeBot WhatsApp";
  if (ch === "log_preview" || ch === "preview") return "On-screen Log Preview";
  if (ch === "whatsapp_click") return "WhatsApp one-tap send";
  return "WhatsApp Chain";
}

export function AlertsView({
  initialSites,
  initialMock,
}: {
  initialSites: SiteItem[];
  initialMock: boolean;
}) {
  const { forceStatic } = useAppShell();
  const [sites, setSites] = useState<SiteItem[]>(initialSites);
  const [mock, setMock] = useState<boolean>(initialMock);
  const [alertsCfg, setAlertsCfg] = useState<AlertsConfigResponse | null>(null);

  // (1) Subscribe form state
  const [name, setName] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [language, setLanguage] = useState<"en" | "ur">("en");
  const [channel, setChannel] = useState<"meta_whatsapp" | "callmebot">("meta_whatsapp");
  const [callmebotKey, setCallmebotKey] = useState("");
  const [subSiteId, setSubSiteId] = useState<string>("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // (2) Subscribers list
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [subsLoading, setSubsLoading] = useState(true);

  // (3) Bilingual message previews per risk level
  const [previewSiteId, setPreviewSiteId] = useState<string>("redrivernorth");
  const [previewData, setPreviewData] = useState<AlertPreviewResponse | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<string>("warning");
  const [previewLang, setPreviewLang] = useState<"en" | "ur">("en");

  // (4) Alert history with expandable per-recipient delivery rows
  const [history, setHistory] = useState<SiteAlertRecord[]>([]);
  const [expandedAlertIds, setExpandedAlertIds] = useState<Set<number>>(new Set());

  // (5) Send test message panel
  const [testPhone, setTestPhone] = useState("0300 1234567");
  const [testLang, setTestLang] = useState<"en" | "ur">("en");
  const [sendingTest, setSendingTest] = useState(false);
  const [testResultNote, setTestResultNote] = useState<string | null>(null);
  const [testKey, setTestKey] = useState("");
  const [opKey, setOpKey] = useState("");
  const [testLink, setTestLink] = useState<string | null>(null);
  const [broadcasting, setBroadcasting] = useState(false);
  useEffect(() => {
    setOpKey(getOperatorKey());
  }, []);

  // Live Pakistani phone normalisation preview
  const phoneNorm = useMemo(() => normalizePkPhone(phoneInput), [phoneInput]);

  const refreshData = useCallback(async () => {
    setSubsLoading(true);
    try {
      const [sitesRes, cfgRes, subsRes, histRes, prevRes] = await Promise.all([
        fetchSites(),
        fetchAlertsConfig(),
        fetchSubscribers(),
        fetchSiteAlerts(undefined, 40),
        fetchAlertPreviews(previewSiteId),
      ]);
      setSites(sitesRes.sites);
      setMock(sitesRes.mock);
      setAlertsCfg(cfgRes);
      setSubscribers(subsRes);
      setHistory(histRes);
      setPreviewData(prevRes);
    } finally {
      setSubsLoading(false);
    }
  }, [previewSiteId]);

  useEffect(() => {
    refreshData().catch(() => undefined);
  }, [refreshData, forceStatic]);

  const handleSubscribe = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!name.trim()) {
      setFormError("Please enter the subscriber's name.");
      return;
    }
    if (!phoneNorm.ok) {
      setFormError(phoneNorm.error);
      return;
    }
    if (!consent) {
      setFormError("Please tick the consent checkbox before subscribing.");
      return;
    }

    try {
      setSubmitting(true);
      const created = await createSubscriber({
        name: name.trim(),
        phone: phoneInput,
        language,
        preferred_channel: channel,
        callmebot_apikey: channel === "callmebot" ? callmebotKey.trim() : undefined,
        site_id: subSiteId || null,
        consent: true,
      });
      setSubscribers((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setTestPhone(created.phone);
      setName("");
      setPhoneInput("");
      setCallmebotKey("");
      setConsent(false);
      setFormSuccess(`Subscribed ${created.name} as ${created.phone} (${created.language.toUpperCase()}).`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save subscriber");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveSubscriber = async (id: number) => {
    await deleteSubscriber(id);
    setSubscribers((prev) => prev.filter((s) => s.id !== id));
  };

  const handleSendTest = async () => {
    setTestResultNote(null);
    const norm = normalizePkPhone(testPhone);
    if (!norm.ok) {
      setTestResultNote(`Validation error: ${norm.error}`);
      return;
    }
    try {
      setSendingTest(true);
      if (testKey.trim()) setCallMeBotKey(norm.e164, testKey);
      setOperatorKey(opKey.trim());
      setTestLink(null);
      const rec = await sendTestWhatsApp({
        phone: testPhone,
        name: "Test recipient",
        language: testLang,
        site_id: previewSiteId,
        site_name: sites.find((x) => x.site_id === previewSiteId)?.name,
        callmebot_apikey: testKey.trim() || getCallMeBotKey(norm.e164),
      });
      const click = rec.deliveries.find((d) => d.channel === "whatsapp_click" && d.status === "ready");
      if (click?.provider_message_id) setTestLink(click.provider_message_id);
      setHistory((prev) => [rec, ...prev.filter((a) => a.id !== rec.id)]);
      setExpandedAlertIds((prev) => new Set(prev).add(rec.id));
      const ok = rec.deliveries.find((d) => d.status === "accepted");
      setTestResultNote(
        ok
          ? `Sent to ${rec.normalized_phone || norm.e164} via ${channelDisplay(ok.channel)} (accepted by provider). Check WhatsApp on that phone.`
          : `No automatic channel is set up for ${rec.normalized_phone || norm.e164} yet. Use the green button to send it from WhatsApp now, or add this number's CallMeBot key for automatic delivery.`,
      );
    } catch (err) {
      setTestResultNote(err instanceof Error ? err.message : "Test dispatch failed");
    } finally {
      setSendingTest(false);
    }
  };

  const handleBroadcast = async () => {
    if (!activeTemplate || !subscribers.length) return;
    setBroadcasting(true);
    try {
      const rec = await broadcastToSubscribers(
        subscribers,
        (sub) => (sub.language === "ur" ? activeTemplate.ur : activeTemplate.en),
        { site_id: previewSiteId, level: String(activeTemplate.level), score: activeTemplate.example_score },
      );
      setHistory((prev) => [rec, ...prev]);
      setExpandedAlertIds((prev) => new Set(prev).add(rec.id));
    } finally {
      setBroadcasting(false);
    }
  };

  const toggleExpand = (id: number) => {
    setExpandedAlertIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const activeTemplate = useMemo(() => {
    if (!previewData?.items?.length) return null;
    return (
      previewData.items.find((it) => it.level === selectedLevel) || previewData.items[0]
    );
  }, [previewData, selectedLevel]);

  return (
    <div className="flex min-h-screen flex-col bg-void text-ink-primary">
      <MissionNav />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 pt-20 pb-14 sm:px-6 lg:px-8">
        {/* Header + Honest Test-Mode Pre-Approved Numbers Notice */}
        <div className="space-y-3">
          <div className="font-mono text-xs tracking-[0.15em] text-water uppercase">
            Bilingual WhatsApp Dispatch &amp; Fallback Log
          </div>
          <h1 className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
            Community Flood Alerts &amp; Delivery Audit
          </h1>

          <div
            role="note"
            className="mc-panel flex flex-col gap-2 rounded-2xl border-risk-watch/40 bg-risk-watch/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="text-xs leading-relaxed text-ink-primary">
              <strong className="font-mono text-risk-watch">HOW DELIVERY WORKS:</strong>{" "}
              Messages go out automatically through <strong>CallMeBot</strong> (each subscriber
              activates once and pastes their personal key) or the <strong>Meta WhatsApp Cloud
              API</strong> (when configured on the server). For anyone else, a one-tap{" "}
              <strong>WhatsApp</strong> button opens the alert pre-filled so you can press Send.
              Statuses are honest: &ldquo;accepted&rdquo; means the provider took the message.
            </div>
            {alertsCfg && (
              <div className="flex shrink-0 flex-wrap gap-1.5 font-mono text-[10px]">
                <span
                  className={`rounded border px-2 py-0.5 ${
                    alertsCfg.meta_configured
                      ? "border-risk-low/40 text-risk-low"
                      : "border-hairline text-ink-muted"
                  }`}
                >
                  META: {alertsCfg.meta_configured ? "READY" : "NO KEY"}
                </span>
                <span
                  className={`rounded border px-2 py-0.5 ${
                    alertsCfg.callmebot_configured
                      ? "border-risk-low/40 text-risk-low"
                      : "border-hairline text-ink-muted"
                  }`}
                >
                  CALLMEBOT: {alertsCfg.callmebot_configured ? "READY" : "NO KEY"}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Row 1: (1) Subscribe Form + (5) Send Test Message & (2) Subscribers Table */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* (1) Subscribe Form */}
          <section
            aria-labelledby="subscribe-heading"
            className="mc-panel rounded-2xl p-5 sm:p-6 lg:col-span-5"
          >
            <h2 id="subscribe-heading" className="font-heading text-lg font-semibold text-ink-primary">
              1. Subscribe for Flood Extent Alerts
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Pakistani mobile numbers are normalised to ITU-T E.164 automatically.
            </p>

            <form onSubmit={handleSubscribe} className="mt-4 space-y-4 text-xs" noValidate>
              <div>
                <label htmlFor="sub-name" className="block font-medium text-ink-primary">
                  Full name
                </label>
                <input
                  id="sub-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Ayesha Khan"
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-void px-3 py-2 text-xs text-ink-primary focus:border-water focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="sub-phone" className="block font-medium text-ink-primary">
                  Pakistani mobile (`03XX...`, `+92 3XX...`, `0092...`)
                </label>
                <input
                  id="sub-phone"
                  type="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="0300 1234567"
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-void px-3 py-2 font-mono text-xs text-ink-primary focus:border-water focus:outline-none"
                />
                {/* Live E.164 normalisation preview */}
                <div className="mt-1.5 font-mono text-[11px]" aria-live="polite">
                  {phoneInput.trim() === "" ? (
                    <span className="text-ink-muted">E.164 result will appear here as you type.</span>
                  ) : phoneNorm.ok ? (
                    <span className="text-risk-low">
                      Normalised E.164: <strong>{phoneNorm.e164}</strong>
                    </span>
                  ) : (
                    <span className="text-risk-warning">{phoneNorm.error}</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sub-lang" className="block font-medium text-ink-primary">
                    Alert language
                  </label>
                  <select
                    id="sub-lang"
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as "en" | "ur")}
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-void px-3 py-2 text-xs text-ink-primary focus:border-water focus:outline-none"
                  >
                    <option value="en">English</option>
                    <option value="ur">اردو (Urdu)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="sub-channel" className="block font-medium text-ink-primary">
                    Primary channel
                  </label>
                  <select
                    id="sub-channel"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as "meta_whatsapp" | "callmebot")}
                    className="mt-1.5 w-full rounded-xl border border-hairline bg-void px-3 py-2 text-xs text-ink-primary focus:border-water focus:outline-none"
                  >
                    <option value="meta_whatsapp">Meta WhatsApp</option>
                    <option value="callmebot">CallMeBot</option>
                  </select>
                </div>
              </div>

              {/* CallMeBot API key + 3-step activation instructions */}
              {channel === "callmebot" && (
                <div className="space-y-2.5 rounded-xl border border-water/35 bg-water/[0.06] p-3.5">
                  <div>
                    <label htmlFor="sub-cmb-key" className="block font-medium text-water">
                      CallMeBot API key
                    </label>
                    <input
                      id="sub-cmb-key"
                      type="text"
                      value={callmebotKey}
                      onChange={(e) => setCallmebotKey(e.target.value)}
                      placeholder="e.g. 123456"
                      className="mt-1 w-full rounded-lg border border-hairline bg-void px-2.5 py-1.5 font-mono text-xs text-ink-primary focus:border-water focus:outline-none"
                    />
                  </div>
                  <div className="text-[11px] leading-relaxed text-ink-muted">
                    <div className="font-mono font-semibold text-ink-primary">
                      3-Step CallMeBot Activation:
                    </div>
                    <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                      <li>
                        Save <span className="font-mono text-ink-primary">+34 644 51 95 23</span> in
                        your phone contacts (if it has changed, use the number shown on{" "}
                        <a href="https://www.callmebot.com/blog/free-api-whatsapp-messages/" target="_blank" rel="noreferrer" className="text-water underline">callmebot.com</a>).
                      </li>
                      <li>
                        Send{" "}
                        <code className="rounded bg-void px-1 font-mono text-water">
                          I allow callmebot to send me messages
                        </code>{" "}
                        via WhatsApp to that contact.
                      </li>
                      <li>Paste the numeric API key CallMeBot replies with into the box above.</li>
                    </ol>
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="sub-site" className="block font-medium text-ink-primary">
                  Monitored region
                </label>
                <select
                  id="sub-site"
                  value={subSiteId}
                  onChange={(e) => setSubSiteId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-hairline bg-void px-3 py-2 text-xs text-ink-primary focus:border-water focus:outline-none"
                >
                  <option value="">All monitored flood regions</option>
                  {sites.map((s) => (
                    <option key={s.site_id} value={s.site_id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-start gap-2.5 rounded-xl border border-hairline bg-void/60 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#0C6196]"
                />
                <span className="leading-relaxed text-ink-muted">
                  I agree to receive Smart River Eye flood-replay and storm-simulation WhatsApp
                  alerts on this phone number, and understand these messages are a research
                  prototype rather than official NDMA warnings.
                </span>
              </label>

              {formError && (
                <div
                  role="alert"
                  className="rounded-lg border border-risk-danger/40 bg-risk-danger/10 px-3 py-2 font-mono text-[11px] text-risk-danger"
                >
                  {formError}
                </div>
              )}
              {formSuccess && (
                <div
                  role="status"
                  className="rounded-lg border border-risk-low/40 bg-risk-low/10 px-3 py-2 font-mono text-[11px] text-risk-low"
                >
                  ✓ {formSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-water py-2.5 font-heading text-xs font-bold text-void shadow-water-glow hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-water disabled:opacity-50"
              >
                {submitting ? "Adding subscriber…" : "Subscribe"}
              </button>
            </form>
          </section>

          {/* Right column: (2) Subscribers Table + (5) Send Test Message */}
          <div className="flex flex-col gap-6 lg:col-span-7">
            {/* (2) Subscribers Table */}
            <section
              aria-labelledby="subscribers-heading"
              className="mc-panel flex-1 rounded-2xl p-5 sm:p-6"
            >
              <div className="flex items-center justify-between border-b border-hairline pb-3">
                <h2
                  id="subscribers-heading"
                  className="font-heading text-lg font-semibold text-ink-primary"
                >
                  2. Active Subscribers ({subscribers.length})
                </h2>
                <button
                  type="button"
                  onClick={handleBroadcast}
                  disabled={broadcasting || !subscribers.length || !activeTemplate}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1FA855] px-3 py-1.5 font-heading text-[11px] font-semibold text-white hover:brightness-110 disabled:opacity-40"
                  title="Sends the selected risk-level template (section 3) to every subscriber in their language"
                >
                  <Send size={13} strokeWidth={2} aria-hidden="true" />
                  {broadcasting ? "Sending…" : `Send ${activeTemplate ? riskDisplayLabel(activeTemplate.level as RiskLevel) : ""} alert to all`}
                </button>
              </div>

              {subscribers.length === 0 ? (
                <div className="py-10 text-center font-mono text-xs text-ink-muted">
                  No active subscribers yet. Add a number using the form on the left.
                </div>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-hairline font-mono text-[10px] text-ink-muted uppercase">
                        <th className="py-2 pr-3">Name</th>
                        <th className="py-2 pr-3">Phone (E.164)</th>
                        <th className="py-2 pr-3">Lang</th>
                        <th className="py-2 pr-3">Channel</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {subscribers.map((sub) => (
                        <tr key={sub.id}>
                          <td className="py-2.5 pr-3 font-medium text-ink-primary">{sub.name}</td>
                          <td className="py-2.5 pr-3 font-mono tabular-nums text-water">
                            {sub.phone}
                          </td>
                          <td className="py-2.5 pr-3 font-mono uppercase text-ink-muted">
                            {sub.language === "ur" ? "UR (اردو)" : "EN"}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[11px] text-ink-muted">
                            {channelDisplay(sub.preferred_channel)}
                          </td>
                          <td className="space-x-1.5 whitespace-nowrap py-2.5 text-right">
                            {activeTemplate && (
                              <a
                                href={waLink(sub.phone, sub.language === "ur" ? activeTemplate.ur : activeTemplate.en)}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Send alert to ${sub.name} on WhatsApp`}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#1FA855]/50 bg-[#1FA855]/10 px-2.5 py-1 font-mono text-[11px] text-[#127A3C] hover:bg-[#1FA855]/20"
                              >
                                <MessageCircle size={12} strokeWidth={2} aria-hidden="true" /> WhatsApp
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveSubscriber(sub.id)}
                              aria-label={`Remove subscriber ${sub.name}`}
                              className="rounded-lg border border-risk-danger/40 bg-risk-danger/10 px-2.5 py-1 font-mono text-[11px] text-risk-danger hover:bg-risk-danger/20"
                            >
                              Remove
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* (5) Send Test Message */}
            <section
              aria-labelledby="test-msg-heading"
              className="mc-panel rounded-2xl p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="test-msg-heading"
                    className="font-heading text-lg font-semibold text-ink-primary"
                  >
                    5. Send Test Message
                  </h2>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    Tries Meta WhatsApp → CallMeBot automatically, and always gives a one-tap WhatsApp send.
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <input
                  type="tel"
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  aria-label="Test recipient phone number"
                  placeholder="0300 1234567"
                  className="flex-1 rounded-xl border border-hairline bg-void px-3 py-2 font-mono text-xs text-ink-primary focus:border-water focus:outline-none"
                />
                <select
                  value={testLang}
                  onChange={(e) => setTestLang(e.target.value as "en" | "ur")}
                  aria-label="Test message language"
                  className="rounded-xl border border-hairline bg-void px-3 py-2 font-mono text-xs text-ink-primary focus:border-water focus:outline-none"
                >
                  <option value="en">English</option>
                  <option value="ur">اردو (Urdu)</option>
                </select>
                <button
                  type="button"
                  disabled={sendingTest}
                  onClick={handleSendTest}
                  className="rounded-xl border border-water/50 bg-water/15 px-4 py-2 font-heading text-xs font-semibold text-water hover:bg-water/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-water disabled:opacity-50"
                >
                  {sendingTest ? "Sending…" : "Send test message"}
                </button>
              </div>

              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block text-[11px] text-ink-muted">
                  CallMeBot key for this number (optional, enables automatic send)
                  <input
                    value={testKey}
                    onChange={(e) => setTestKey(e.target.value)}
                    placeholder="e.g. 123456"
                    className="mt-1 w-full rounded-lg border border-hairline bg-void px-2.5 py-1.5 font-mono text-xs text-ink-primary focus:border-water focus:outline-none"
                  />
                </label>
                {alertsCfg?.meta_configured && (
                  <label className="block text-[11px] text-ink-muted">
                    Operator key (Meta WhatsApp, kept in this browser)
                    <input
                      type="password"
                      value={opKey}
                      onChange={(e) => setOpKey(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-hairline bg-void px-2.5 py-1.5 font-mono text-xs text-ink-primary focus:border-water focus:outline-none"
                    />
                  </label>
                )}
              </div>

              {testResultNote && (
                <div
                  role="status"
                  className="mt-3 flex flex-col gap-2 rounded-lg border border-hairline bg-void/80 px-3 py-2.5 text-xs text-ink-primary sm:flex-row sm:items-center sm:justify-between"
                >
                  <span>{testResultNote}</span>
                  {testLink && (
                    <a
                      href={testLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1FA855] px-3 py-2 font-heading text-xs font-semibold text-white hover:brightness-110"
                    >
                      <MessageCircle size={14} strokeWidth={2} aria-hidden="true" /> Open in WhatsApp
                    </a>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>

        {/* Row 2: (3) Message Preview in English and Urdu for Each Risk Level */}
        <section
          aria-labelledby="preview-heading"
          className="mc-panel rounded-2xl p-5 sm:p-6"
        >
          <div className="flex flex-col gap-3 border-b border-hairline pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="preview-heading" className="font-heading text-lg font-semibold text-ink-primary">
                3. Message Templates by Risk Level (English &amp; Urdu)
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Every message states water extent (% of valid land area) and carries an explicit{" "}
                <span className="font-mono text-water">[REPLAY]</span> or{" "}
                <span className="font-mono text-risk-warning">[SIMULATED]</span> tag.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={previewSiteId}
                onChange={(e) => setPreviewSiteId(e.target.value)}
                aria-label="Preview template site"
                className="rounded-lg border border-hairline bg-void px-2.5 py-1.5 font-mono text-xs text-ink-primary focus:border-water focus:outline-none"
              >
                {sites.map((s) => (
                  <option key={s.site_id} value={s.site_id}>
                    {s.name}
                  </option>
                ))}
              </select>

              {/* Language switcher */}
              <div className="inline-flex rounded-lg border border-hairline bg-void p-0.5 font-mono text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewLang("en")}
                  aria-pressed={previewLang === "en"}
                  className={`rounded-md px-3 py-1 transition-colors ${
                    previewLang === "en" ? "bg-water text-void font-bold" : "text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewLang("ur")}
                  aria-pressed={previewLang === "ur"}
                  className={`rounded-md px-3 py-1 transition-colors ${
                    previewLang === "ur" ? "bg-water text-void font-bold" : "text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  اردو (Urdu)
                </button>
              </div>
            </div>
          </div>

          {/* Risk level tabs */}
          <div role="tablist" aria-label="Risk levels" className="mt-4 flex flex-wrap gap-2">
            {(["normal", "watch", "warning", "danger"] as RiskLevel[]).map((lv) => {
              const active = selectedLevel === lv;
              const label = riskDisplayLabel(lv);
              return (
                <button
                  key={lv}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedLevel(lv)}
                  className={`rounded-lg border px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                    active
                      ? "border-water bg-water/15 text-water"
                      : "border-hairline bg-void/70 text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {activeTemplate && (
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {/* Highlighted active language bubble */}
              <div className="rounded-2xl border border-hairline bg-[#EFEAE2] p-4">
                <div className="mb-2 flex items-center justify-between font-mono text-[10px] text-[#54656F]">
                  <span>ACTIVE PREVIEW ({previewLang.toUpperCase()})</span>
                  <span>SCORE EXAMPLE: {activeTemplate.example_score.toFixed(1)}/100</span>
                </div>
                <div
                  dir={previewLang === "ur" ? "rtl" : "ltr"}
                  lang={previewLang}
                  className={`rounded-xl rounded-tl-sm bg-[#D9FDD3] p-4 text-[#111B21] shadow-sm ${
                    previewLang === "ur"
                      ? "font-urdu text-sm leading-[2.2] text-right"
                      : "whitespace-pre-line font-sans text-xs leading-relaxed text-left"
                  }`}
                >
                  {previewLang === "ur" ? activeTemplate.ur : activeTemplate.en}
                </div>
              </div>

              {/* Companion side-by-side translation so examiners can compare EN & UR simultaneously */}
              <div className="rounded-2xl border border-hairline bg-[#EFEAE2] p-4">
                <div className="mb-2 flex items-center justify-between font-mono text-[10px] text-[#54656F]">
                  <span>
                    COMPANION ({previewLang === "ur" ? "ENGLISH LTR" : "URDU RTL · اردو"})
                  </span>
                  <span>BILINGUAL PARITY</span>
                </div>
                <div
                  dir={previewLang === "ur" ? "ltr" : "rtl"}
                  lang={previewLang === "ur" ? "en" : "ur"}
                  className={`rounded-xl rounded-tr-sm bg-white p-4 text-[#111B21] shadow-sm ${
                    previewLang === "ur"
                      ? "whitespace-pre-line font-sans text-xs leading-relaxed text-left"
                      : "font-urdu text-sm leading-[2.2] text-right"
                  }`}
                >
                  {previewLang === "ur" ? activeTemplate.en : activeTemplate.ur}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Row 3: (4) Alert History with Expandable Per-Recipient Delivery Status */}
        <section
          aria-labelledby="history-heading"
          className="mc-panel rounded-2xl p-5 sm:p-6"
        >
          <div className="flex items-center justify-between border-b border-hairline pb-3">
            <div>
              <h2 id="history-heading" className="font-heading text-lg font-semibold text-ink-primary">
                4. Alert Dispatch History ({history.length})
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Honest provider statuses only: <code className="font-mono">queued</code>,{" "}
                <code className="font-mono text-risk-low">accepted</code>,{" "}
                <code className="font-mono text-risk-danger">failed</code> — never &ldquo;delivered&rdquo;.
              </p>
            </div>
          </div>

          {history.length === 0 ? (
            <div className="py-10 text-center font-mono text-xs text-ink-muted">
              No alerts recorded yet. Click &ldquo;Send test message&rdquo; above or unleash a storm in /live.
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {history.map((al) => {
                const isOpen = expandedAlertIds.has(al.id);
                return (
                  <div
                    key={al.id}
                    className="overflow-hidden rounded-xl border border-hairline bg-void/70"
                  >
                    <button
                      type="button"
                      onClick={() => toggleExpand(al.id)}
                      aria-expanded={isOpen}
                      className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-black/[0.02]"
                    >
                      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                            al.simulated
                              ? "border-risk-warning/50 bg-risk-warning/15 text-risk-warning"
                              : "border-water/40 bg-water/12 text-water"
                          }`}
                        >
                          {al.simulated ? "SIMULATED" : "REPLAY"}
                        </span>
                        <span className="font-semibold uppercase text-ink-primary">
                          {al.site_id} · {al.level}
                        </span>
                        <span className="tabular-nums text-ink-muted">
                          (score {Math.round(al.risk_score)}/100)
                        </span>
                      </div>

                      <div className="flex items-center gap-3 font-mono text-[11px] text-ink-muted">
                        <span>{al.deliveries.length} delivery steps</span>
                        <span className="tabular-nums">
                          {al.created_at ? al.created_at.replace("T", " ").slice(0, 19) : ""}
                        </span>
                        <span className="text-water">{isOpen ? "▾" : "▸"}</span>
                      </div>
                    </button>

                    {isOpen && (
                      <div className="space-y-3 border-t border-hairline bg-black/[0.02] px-4 py-3.5">
                        <pre className="whitespace-pre-wrap rounded-lg border border-hairline bg-void p-3 font-sans text-xs leading-relaxed text-ink-primary">
                          {al.message}
                        </pre>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left font-mono text-[11px]">
                            <thead>
                              <tr className="border-b border-hairline text-[10px] text-ink-muted uppercase">
                                <th className="py-1.5 pr-3">Recipient</th>
                                <th className="py-1.5 pr-3">Provider / Channel</th>
                                <th className="py-1.5 pr-3">Status</th>
                                <th className="py-1.5">Detail / Provider Note</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.05]">
                              {al.deliveries.map((d) => (
                                <tr key={d.id}>
                                  <td className="py-2 pr-3 text-ink-primary">
                                    {d.recipient_name ||
                                      (d.subscriber_id === 0
                                        ? "On-screen preview"
                                        : `Subscriber #${d.subscriber_id}`)}
                                    {d.recipient_phone && (
                                      <span className="ml-1.5 text-ink-muted">
                                        ({d.recipient_phone})
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-2 pr-3 text-ink-muted">
                                    {channelDisplay(d.channel)}
                                  </td>
                                  <td className="py-2 pr-3">
                                    <span
                                      className={`inline-block rounded border px-2 py-0.5 text-[10px] font-semibold ${deliveryBadgeClass(d.status)}`}
                                    >
                                      {d.status}
                                    </span>
                                  </td>
                                  <td className="py-2 text-ink-muted">
                                    {d.provider_message_id?.startsWith("https://wa.me/") ? (
                                      d.status === "ready" ? (
                                        <a href={d.provider_message_id} target="_blank" rel="noreferrer" className="font-semibold text-[#127A3C] underline">
                                          Open WhatsApp to send →
                                        </a>
                                      ) : (
                                        "Not needed"
                                      )
                                    ) : (
                                      d.error_text || d.provider_message_id || "—"
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <MissionFooter mock={mock} />
    </div>
  );
}
