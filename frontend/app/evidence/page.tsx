import { EvidenceView } from "@/components/evidence/evidence-view";
import { loadInitialEvidenceBundle } from "@/lib/static-bundle.server";

export default function EvidenceRoutePage() {
  const initialEvidence = loadInitialEvidenceBundle();
  return <EvidenceView initialEvidence={initialEvidence} />;
}
