import { NextResponse } from "next/server";

/**
 * Real WhatsApp delivery for Smart River Eye alerts.
 *
 * Channels, tried in order:
 *  1. Meta WhatsApp Cloud API: needs WHATSAPP_TOKEN + WHATSAPP_PHONE_NUMBER_ID in Vercel env.
 *     Protected by ALERTS_OPERATOR_KEY so the public cannot use the account as a spam relay.
 *     Optional WHATSAPP_TEMPLATE_NAME / WHATSAPP_TEMPLATE_LANG for business-initiated template sends.
 *  2. CallMeBot: free gateway; each recipient activates once and gets a personal API key,
 *     so it can only ever message the key's owner (safe without an operator key).
 *
 * Statuses are honest: "accepted" means the provider accepted the request, never "delivered".
 */
export const dynamic = "force-dynamic";

type Delivery = { channel: string; status: "accepted" | "failed" | "skipped"; provider_message_id: string | null; error_text: string | null };

const env = (k: string) => (process.env[k] || "").trim();
const metaConfigured = () => Boolean(env("WHATSAPP_TOKEN") && env("WHATSAPP_PHONE_NUMBER_ID"));

export async function GET() {
  return NextResponse.json({
    meta_configured: metaConfigured(),
    operator_key_required: Boolean(env("ALERTS_OPERATOR_KEY")),
    callmebot_env_key: Boolean(env("CALLMEBOT_API_KEY")),
    template: env("WHATSAPP_TEMPLATE_NAME") || null,
  });
}

async function sendMeta(phone: string, text: string): Promise<Delivery> {
  const token = env("WHATSAPP_TOKEN");
  const phoneId = env("WHATSAPP_PHONE_NUMBER_ID");
  const ver = env("WHATSAPP_API_VERSION") || "v21.0";
  const tpl = env("WHATSAPP_TEMPLATE_NAME");
  const to = phone.replace(/^\+/, "");
  const body = tpl
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: tpl,
          language: { code: env("WHATSAPP_TEMPLATE_LANG") || "en_US" },
          ...(tpl === "hello_world" ? {} : { components: [{ type: "body", parameters: [{ type: "text", text: text.slice(0, 1000) }] }] }),
        },
      }
    : { messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { preview_url: false, body: text } };
  try {
    const r = await fetch(`https://graph.facebook.com/${ver}/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const j = await r.json().catch(() => null);
    if (r.ok && j?.messages?.[0]?.id) return { channel: "meta_whatsapp", status: "accepted", provider_message_id: String(j.messages[0].id), error_text: null };
    const e = j?.error;
    const hint =
      e?.code === 131030 ? " (number not in your Meta test-recipient list)" :
      e?.code === 131047 || e?.code === 131026 ? " (outside the 24 h window: set WHATSAPP_TEMPLATE_NAME to an approved template)" :
      e?.code === 190 ? " (access token expired: generate a new one in Meta)" : "";
    return { channel: "meta_whatsapp", status: "failed", provider_message_id: null, error_text: `Meta ${r.status}: ${e?.message || "rejected"}${hint}`.slice(0, 300) };
  } catch (err) {
    return { channel: "meta_whatsapp", status: "failed", provider_message_id: null, error_text: `Meta network error: ${String(err)}`.slice(0, 300) };
  }
}

async function sendCallMeBot(phone: string, text: string, apikey: string): Promise<Delivery> {
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(phone)}&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(apikey)}`;
  try {
    const r = await fetch(url, { cache: "no-store" });
    const t = (await r.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const low = t.toLowerCase();
    const ok = r.ok && !low.includes("error") && !low.includes("invalid") && (low.includes("queued") || low.includes("sent") || low.includes("success"));
    return ok
      ? { channel: "callmebot", status: "accepted", provider_message_id: "callmebot-queued", error_text: null }
      : { channel: "callmebot", status: "failed", provider_message_id: null, error_text: `CallMeBot: ${t.slice(0, 220) || `HTTP ${r.status}`}` };
  } catch (err) {
    return { channel: "callmebot", status: "failed", provider_message_id: null, error_text: `CallMeBot network error: ${String(err)}`.slice(0, 300) };
  }
}

export async function POST(req: Request) {
  let b: { phone?: string; text?: string; callmebot_apikey?: string; operator_key?: string };
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const phone = String(b.phone || "").replace(/[\s-]/g, "");
  const text = String(b.text || "").trim();
  if (!/^\+\d{8,15}$/.test(phone)) return NextResponse.json({ error: "phone must be E.164, e.g. +923001234567" }, { status: 400 });
  if (!text || text.length > 1500) return NextResponse.json({ error: "text must be 1–1500 characters" }, { status: 400 });

  const deliveries: Delivery[] = [];

  // 1) Meta WhatsApp Cloud API (operator-protected)
  if (!metaConfigured()) {
    deliveries.push({ channel: "meta_whatsapp", status: "skipped", provider_message_id: null, error_text: "Not configured: add WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID in Vercel" });
  } else if (!env("ALERTS_OPERATOR_KEY")) {
    deliveries.push({ channel: "meta_whatsapp", status: "skipped", provider_message_id: null, error_text: "Set ALERTS_OPERATOR_KEY in Vercel to enable Meta sending safely" });
  } else if ((b.operator_key || "").trim() !== env("ALERTS_OPERATOR_KEY")) {
    deliveries.push({ channel: "meta_whatsapp", status: "skipped", provider_message_id: null, error_text: "Operator key missing or wrong" });
  } else {
    deliveries.push(await sendMeta(phone, text));
  }

  // 2) CallMeBot (only if Meta did not accept)
  const metaOk = deliveries[0]?.status === "accepted";
  const key = (b.callmebot_apikey || "").trim() || (env("CALLMEBOT_PHONE") === phone ? env("CALLMEBOT_API_KEY") : "");
  if (metaOk) {
    deliveries.push({ channel: "callmebot", status: "skipped", provider_message_id: null, error_text: "Not needed: Meta accepted the message" });
  } else if (!key) {
    deliveries.push({ channel: "callmebot", status: "skipped", provider_message_id: null, error_text: "No CallMeBot key for this number (recipient must activate CallMeBot once)" });
  } else {
    deliveries.push(await sendCallMeBot(phone, text, key));
  }

  return NextResponse.json({ phone, sent: deliveries.some((d) => d.status === "accepted"), deliveries });
}
