import { LiveConsole } from "@/components/live/live-console";
import { loadInitialLiveBundle } from "@/lib/static-bundle.server";

export default function LiveRoutePage({
  searchParams,
}: {
  searchParams?: { site?: string };
}) {
  const initialBundle = loadInitialLiveBundle();
  const initialSiteId =
    typeof searchParams?.site === "string" && searchParams.site
      ? searchParams.site
      : "redrivernorth";

  return <LiveConsole initialBundle={initialBundle} initialSiteId={initialSiteId} />;
}
