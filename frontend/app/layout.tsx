import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import {
  Inter,
  JetBrains_Mono,
  Noto_Nastaliq_Urdu,
  Space_Grotesk,
} from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { ServiceWorker } from "@/components/service-worker";
import { AppProviders } from "@/components/providers";
import { Assistant } from "@/components/assistant/assistant";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-heading",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const notoUrdu = Noto_Nastaliq_Urdu({
  subsets: ["arabic"],
  weight: ["400", "600"],
  variable: "--font-urdu",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Smart River Eye — Radar Flood Detection & Early Warning",
  description:
    "Sentinel-1 synthetic aperture radar flood extent detection, risk scoring, storm simulation, and bilingual WhatsApp alerts.",
  manifest: "/manifest.json",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#04101C",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${spaceGrotesk.variable} ${inter.variable} ${jetbrainsMono.variable} ${notoUrdu.variable} font-sans text-ink-primary antialiased`}
      >
        <div className="river-bg" aria-hidden="true" />
        <ServiceWorker />
        <AppProviders>
          {children}
          <Assistant />
        </AppProviders>
      </body>
    </html>
  );
}
