/**
 * Client helpers for real WhatsApp delivery (see app/api/whatsapp/send/route.ts).
 * Per-subscriber CallMeBot keys and the operator key stay in this browser only.
 */

export interface WaDelivery {
  channel: string;
  status: string;
  provider_message_id: string | null;
  error_text: string | null;
}

export interface WaConfig {
  meta_configured: boolean;
  operator_key_required: boolean;
  callmebot_env_key: boolean;
  template: string | null;
}

/** wa.me click-to-send link: opens WhatsApp with the alert pre-filled for this number. */
export function waLink(phoneE164: string, text: string) {
  return `https://wa.me/${phoneE164.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

const KEY_STORE = "sre_callmebot_keys";
const OP_STORE = "sre_operator_key";

function readJson<T>(k: string, fallback: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function getCallMeBotKey(phoneE164: string): string {
  return readJson<Record<string, string>>(KEY_STORE, {})[phoneE164] || "";
}

export function setCallMeBotKey(phoneE164: string, key: string) {
  try {
    const all = readJson<Record<string, string>>(KEY_STORE, {});
    if (key.trim()) all[phoneE164] = key.trim();
    else delete all[phoneE164];
    localStorage.setItem(KEY_STORE, JSON.stringify(all));
  } catch {
    /* storage unavailable */
  }
}

export function getOperatorKey(): string {
  try {
    return localStorage.getItem(OP_STORE) || "";
  } catch {
    return "";
  }
}

export function setOperatorKey(k: string) {
  try {
    if (k) localStorage.setItem(OP_STORE, k);
    else localStorage.removeItem(OP_STORE);
  } catch {
    /* storage unavailable */
  }
}

export async function fetchWaConfig(): Promise<WaConfig | null> {
  try {
    const r = await fetch("/api/whatsapp/send", { cache: "no-store" });
    return r.ok ? ((await r.json()) as WaConfig) : null;
  } catch {
    return null;
  }
}

/** Send through the server route; always appends a click-to-send fallback row. */
export async function sendWhatsApp(phoneE164: string, text: string, callmebotKey?: string): Promise<{ sent: boolean; deliveries: WaDelivery[] }> {
  let deliveries: WaDelivery[] = [];
  let sent = false;
  try {
    const r = await fetch("/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: phoneE164, text, callmebot_apikey: callmebotKey || getCallMeBotKey(phoneE164), operator_key: getOperatorKey() }),
    });
    const j = await r.json();
    if (r.ok) {
      deliveries = j.deliveries;
      sent = Boolean(j.sent);
    } else {
      deliveries = [{ channel: "meta_whatsapp", status: "failed", provider_message_id: null, error_text: j.error || `HTTP ${r.status}` }];
    }
  } catch (e) {
    deliveries = [{ channel: "meta_whatsapp", status: "failed", provider_message_id: null, error_text: `Send route unreachable: ${String(e)}` }];
  }
  deliveries.push({
    channel: "whatsapp_click",
    status: sent ? "skipped" : "ready",
    provider_message_id: waLink(phoneE164, text),
    error_text: sent ? null : "Tap to open WhatsApp with this alert pre-filled, then press Send",
  });
  return { sent, deliveries };
}

export function testAlertText(lang: "en" | "ur", site: string) {
  return lang === "ur"
    ? `✅ سمارٹ ریور آئی: آزمائشی پیغام۔\nآپ کا واٹس ایپ کامیابی سے منسلک ہو گیا ہے۔ ${site} کے لیے سیلاب کی وارننگز اسی نمبر پر موصول ہوں گی۔\nیہ تحقیقی نمونہ ہے؛ سرکاری ہدایات کے لیے NDMA / PDMA سے رجوع کریں۔`
    : `✅ Smart River Eye test alert\nYour WhatsApp is connected. Flood warnings for ${site} will arrive on this number.\nResearch prototype: always follow NDMA / PDMA official guidance.`;
}
