import { Compass } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <div className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-brand-50 text-brand-500">
          <Compass className="h-10 w-10" strokeWidth={1.8} />
        </div>
        <h1 className="mt-4 text-3xl font-bold">Esta ruta no existe</h1>
        <p className="mt-2 text-ink-400">Parece que nos perdimos en el camino.</p>
        <Link href="/trips/" className="mt-6 inline-flex h-11 items-center rounded-2xl bg-brand-500 px-5 font-semibold text-white">
          Volver a mis viajes
        </Link>
      </div>
    </div>
  );
}
