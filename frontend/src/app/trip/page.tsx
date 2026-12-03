import { Suspense } from "react";
import type { Metadata } from "next";
import { TripApp } from "@/components/trip/TripApp";
import { FullScreenLoader } from "@/components/ui/Spinner";

export const metadata: Metadata = { title: "Mi viaje" };

/** Una sola página estática: el viaje y la pestaña llegan por la URL (?id=&tab=). */
export default function TripPage() {
  return (
    <Suspense fallback={<FullScreenLoader />}>
      <TripApp />
    </Suspense>
  );
}
