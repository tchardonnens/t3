'use client'
import { useEffect, useState } from "react";
import { Toaster } from "react-hot-toast";
import { Bounds, fetchSites, MapSite } from "../lib/sites";
import { Site } from "../types/sites";
import Explore from "./explore";
import Planner from "./form";
import MapView, { Focus } from "./mapbox";

type Mode = 'explore' | 'plan';

export default function App() {
  const [mode, setMode] = useState<Mode>('explore');
  const [sites, setSites] = useState<MapSite[]>([]);
  const [types, setTypes] = useState<string[]>(['museum', 'monument', 'garden', 'illustrium']);
  const [selected, setSelected] = useState<number | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [trip, setTrip] = useState<{ stops: Site[], selected: number | null }>({ stops: [], selected: null });

  useEffect(() => { fetchSites().then(setSites).catch(console.error); }, []);

  return (
    <div className="flex h-[100dvh] flex-col-reverse lg:grid lg:grid-cols-[400px_1fr]">
      <Toaster toastOptions={{ className: '!text-sm !rounded-md !shadow-sm !border !border-black/10' }} />
      <aside className="flex h-[55dvh] flex-col overflow-hidden border-t border-black/10 lg:h-auto lg:border-r lg:border-t-0">
        <header className="flex items-center justify-between px-5 pb-3 pt-5">
          <p className="text-base font-semibold tracking-tight">T3 <span className="font-normal text-black/50">Cultural France</span></p>
          <div className="flex rounded-md border border-black/15 p-0.5 text-xs font-medium" role="tablist">
            {(['explore', 'plan'] as Mode[]).map(m => (
              <button key={m} role="tab" aria-selected={mode === m} onClick={() => setMode(m)}
                className={`rounded-[5px] px-3 py-1 ${mode === m ? 'bg-black text-white' : 'text-black/60 hover:text-black'}`}>
                {m === 'explore' ? 'Explore' : 'Plan a trip'}
              </button>
            ))}
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {mode === 'explore'
            ? <Explore sites={sites} types={types} setTypes={setTypes} bounds={bounds} selected={selected} setSelected={setSelected} setFocus={setFocus} />
            : <Planner onShow={(stops, sel) => setTrip({ stops, selected: sel })} />}
        </div>
        <footer className="border-t border-black/10 px-5 py-3 text-[11px] leading-snug text-black/50">
          Data: Ministère de la Culture, <a className="underline hover:text-black" href="https://www.data.gouv.fr/datasets/base-des-lieux-culturels-ouverts">Base des lieux culturels ouverts</a>,{" "}
          <a className="underline hover:text-black" href="https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1">Fréquentation des musées de France</a>.
          {" "}By <a className="underline hover:text-black" href="https://thomascdnns.com">Thomas Chardonnens</a>.
        </footer>
      </aside>
      <main className="min-h-0 flex-1">
        <MapView
          mode={mode}
          sites={sites}
          types={types}
          selected={selected}
          onSelect={setSelected}
          onBounds={setBounds}
          focus={focus}
          trip={trip.stops}
          tripSelected={trip.selected}
        />
      </main>
    </div>
  );
}
