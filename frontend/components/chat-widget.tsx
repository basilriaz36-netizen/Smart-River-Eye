"use client";

import { FormEvent, useState } from "react";
import { API_URL } from "@/lib/api";

const FALLBACK =
  "I can't reach the advisory service. If you are in floodwater, move to higher ground and do not walk or drive through it. Follow NDMA and local authority instructions. This tool complements official warnings from the Flood Forecasting Division; it does not replace them.";

export function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([
    {
      role: "assistant",
      text: "Ask about the current flood extent, the forecast, or what an alert means. Reply follows the language you write in.",
    },
  ]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const message = text.trim();
    if (!message) return;
    setText("");
    setMessages((current) => [...current, { role: "user", text: message }]);
    try {
      const response = await fetch(`${API_URL}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      if (!response.ok) throw new Error("unreachable");
      const body = (await response.json()) as { reply: string };
      setMessages((current) => [...current, { role: "assistant", text: body.reply }]);
    } catch {
      setMessages((current) => [...current, { role: "assistant", text: FALLBACK }]);
    }
  }

  return (
    <div className="fixed bottom-4 right-4 z-20 w-[min(100%-2rem,22rem)]">
      {open ? (
        <div className="mb-3 flex h-96 flex-col rounded-3xl border border-line bg-[#0c1e2a] shadow-2xl">
          <div className="border-b border-line px-4 py-3 text-sm">River Eye chat</div>
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
            {messages.map((item, index) => (
              <p key={index} className={item.role === "user" ? "text-right text-tide" : "text-foam"}>
                {item.text}
              </p>
            ))}
          </div>
          <form className="flex gap-2 border-t border-line p-3" onSubmit={onSubmit}>
            <input
              className="flex-1 rounded-2xl border border-line bg-ink px-3 py-2 text-sm"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Ask in English or Urdu"
            />
            <button className="rounded-2xl bg-tide px-3 text-sm text-ink" type="submit">
              Send
            </button>
          </form>
        </div>
      ) : null}
      <button className="ml-auto block rounded-full bg-tide px-4 py-2 text-sm text-ink" onClick={() => setOpen((value) => !value)} type="button">
        {open ? "Close chat" : "Ask River Eye"}
      </button>
    </div>
  );
}
