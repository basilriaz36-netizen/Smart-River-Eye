import { Suspense } from "react";
import { BulletinView } from "@/components/bulletin/bulletin-view";

export const metadata = { title: "Flood bulletin · Smart River Eye" };

export default function BulletinPage() {
  return (
    <Suspense fallback={null}>
      <BulletinView />
    </Suspense>
  );
}
