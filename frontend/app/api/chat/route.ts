import { NextResponse } from "next/server";
import { SYSTEM_PROMPT } from "@/lib/assistant-kb";

// Optional LLM backend. Set GROQ_API_KEY (free at console.groq.com) in Vercel env to enable.
// Without it this returns 501 and the browser assistant answers from its offline knowledge base.
export async function POST(req: Request) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return NextResponse.json({ error: "llm_not_configured" }, { status: 501 });
  let body: { message?: string; history?: { role: string; text: string }[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "bad_json" }, { status: 400 });
  }
  const message = (body.message ?? "").slice(0, 1000);
  if (!message) return NextResponse.json({ error: "empty" }, { status: 400 });
  const history = (body.history ?? []).slice(-6).map((m) => ({
    role: m.role === "user" ? "user" : "assistant",
    content: String(m.text).slice(0, 1000),
  }));
  try {
    const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.LLM_MODEL || "llama-3.3-70b-versatile",
        temperature: 0.3,
        max_tokens: 350,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...history, { role: "user", content: message }],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) return NextResponse.json({ error: "llm_error" }, { status: 502 });
    const j = await r.json();
    const reply = j.choices?.[0]?.message?.content?.trim();
    return reply ? NextResponse.json({ reply }) : NextResponse.json({ error: "empty_reply" }, { status: 502 });
  } catch {
    return NextResponse.json({ error: "llm_unreachable" }, { status: 502 });
  }
}
