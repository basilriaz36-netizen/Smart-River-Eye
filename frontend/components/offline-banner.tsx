"use client";

import { useEffect, useState } from "react";

export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  const [stamp, setStamp] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      setOffline(!navigator.onLine);
      setStamp(localStorage.getItem("sre-last-reading-at"));
    };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (!offline) return null;
  return (
    <div className="rounded-2xl border border-amber/50 bg-amber/15 px-4 py-3 text-sm">
      Offline — showing data from {stamp ? new Date(stamp).toLocaleString() : "the last cached view"}.
    </div>
  );
}
