import { RegionsView } from "@/components/regions/regions-view";
import { loadInitialLiveBundle } from "@/lib/static-bundle.server";

export default function RegionsRoutePage() {
  const initialBundle = loadInitialLiveBundle();
  return <RegionsView initialBundle={initialBundle} />;
}
