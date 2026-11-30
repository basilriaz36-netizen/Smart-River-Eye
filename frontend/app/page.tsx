import { LandingExperience } from "@/components/landing/landing-experience";
import { loadInitialLandingBundle } from "@/lib/static-bundle.server";

export default function HomePage() {
  const initialBundle = loadInitialLandingBundle();
  return <LandingExperience initialBundle={initialBundle} />;
}
