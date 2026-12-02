"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** "Scan to open on your phone": encodes the live site URL so visitors can try the app themselves. */
export function PhoneQr({ path = "/", label = "Scan to try it on your phone" }: { path?: string; label?: string }) {
  const [svg, setSvg] = useState<string>("");
  const [url, setUrl] = useState("");
  useEffect(() => {
    const origin = window.location.origin.includes("localhost") ? "https://smart-river-eye.vercel.app" : window.location.origin;
    const u = `${origin}${path}`;
    setUrl(u);
    QRCode.toString(u, { type: "svg", margin: 1, color: { dark: "#04101C", light: "#FFFFFF" }, errorCorrectionLevel: "M" })
      .then(setSvg)
      .catch(() => setSvg(""));
  }, [path]);
  if (!svg) return null;
  return (
    <div className="glow-card flex items-center gap-4 p-4">
      <div className="h-28 w-28 shrink-0 overflow-hidden rounded-lg bg-white p-1" dangerouslySetInnerHTML={{ __html: svg }} />
      <div>
        <p className="font-heading text-base font-semibold text-ink-primary">{label}</p>
        <p className="mt-1 break-all font-mono text-[11px] text-water">{url.replace(/^https?:\/\//, "")}</p>
        <p className="mt-1 text-xs text-ink-muted">Works on any phone browser: live monitor, simulator and on-device AI.</p>
      </div>
    </div>
  );
}
