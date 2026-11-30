import { AlertsView } from "@/components/alerts/alerts-view";
import { loadInitialLiveBundle } from "@/lib/static-bundle.server";

export default function AlertsRoutePage() {
  const initial = loadInitialLiveBundle();
  return <AlertsView initialSites={initial.sites} initialMock={initial.mock} />;
}
