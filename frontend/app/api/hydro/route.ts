import { NextResponse } from "next/server";
import { hydroUrls, mergeFlood } from "@/lib/hydro";

/**
 * Shared, cached proxy for Open-Meteo (GloFAS discharge + rainfall).
 * Every visitor reads the same cached copy, so a room full of phones on one Wi-Fi
 * cannot trip the free API's rate limit.
 *  - 6-year discharge history: cached 7 days (it only feeds climatology)
 *  - recent 60 days + 30-day forecast and rainfall: cached 15 min (replays: 7 days)
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const lat = Number(u.searchParams.get("lat"));
  const lon = Number(u.searchParams.get("lon"));
  const asOf = u.searchParams.get("asOf") ?? undefined;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return NextResponse.json({ error: "bad coordinates" }, { status: 400 });
  if (asOf && !/^\d{4}-\d{2}-\d{2}$/.test(asOf)) return NextResponse.json({ error: "bad asOf" }, { status: 400 });

  const { histUrl, recentUrl, rainUrl } = hydroUrls(Math.round(lat * 1000) / 1000, Math.round(lon * 1000) / 1000, asOf);
  const ttl = asOf ? 604800 : 900;
  try {
    const [hr, fr, rr] = await Promise.all([
      fetch(histUrl, { next: { revalidate: 604800 } }),
      fetch(recentUrl, { next: { revalidate: ttl } }),
      fetch(rainUrl, { next: { revalidate: ttl } }),
    ]);
    if (!hr.ok || !fr.ok || !rr.ok)
      return NextResponse.json({ error: `upstream ${hr.status}/${fr.status}/${rr.status}` }, { status: 502 });
    const body = { flood: mergeFlood(await hr.json(), await fr.json()), rain: await rr.json(), cachedAt: new Date().toISOString() };
    return NextResponse.json(body, {
      headers: { "Cache-Control": `public, s-maxage=${ttl}, stale-while-revalidate=86400` },
    });
  } catch {
    return NextResponse.json({ error: "upstream unreachable" }, { status: 502 });
  }
}
