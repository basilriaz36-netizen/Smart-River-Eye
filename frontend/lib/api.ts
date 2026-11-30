export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export const DEFAULT_LAT = Number(process.env.NEXT_PUBLIC_DEFAULT_LAT || 25.275);
export const DEFAULT_LON = Number(process.env.NEXT_PUBLIC_DEFAULT_LON || 92.14);

export type Reading = {
  id: number;
  timestamp: string;
  flood_extent_percentage: number;
  source_type: string;
  source_id: string;
  event_id: string | null;
  created_at: string;
  preview_url: string | null;
  vv_url: string | null;
};

export type Forecast = {
  id: number;
  created_at: string;
  horizon_step: number;
  flood_extent_percentage: number;
  lower_bound: number;
  upper_bound: number;
  method: string;
};

export type AlertItem = {
  id: number;
  created_at: string;
  severity: string;
  message: string;
  status: string;
  channel: string;
  delivery_status: string;
  recipient: string;
};

export type Rainfall = {
  available: boolean;
  lat?: number;
  lon?: number;
  time?: string;
  precipitation_mm?: number | null;
  rain_mm?: number | null;
  weather_code?: number;
  hourly_time?: string[];
  hourly_precipitation_mm?: number[];
  detail?: string;
};

export type DemoStatus = {
  running: boolean;
  paused: boolean;
  index: number;
  speed: number;
  link: string;
  mode: string;
  last_source_id: string | null;
  error: string | null;
  moments?: { source_id: string; timestamp: string | null; chip_id: string }[];
};

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `${path} returned ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export function mediaUrl(path: string | null): string | null {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `${API_URL}${path}`;
}
