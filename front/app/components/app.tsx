'use client'
import { useMemo, useState } from "react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "react-hot-toast";
import { Bounds, fetchSites, isOpen, MapSite } from "../lib/sites";
import { Site } from "../types/sites";
import Explore from "./explore";
import Planner from "./form";
import MapView, { Focus } from "./mapbox";

type Mode = 'explore' | 'plan';
export type Refine = 'open' | 'unesco' | 'wheelchair';

const NO_SITES: MapSite[] = [];

export default function App() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } }));
  return (
    <QueryClientProvider client={client}>
      <Shell />
    </QueryClientProvider>
  );
}

function Shell() {
  const [mode, setMode] = useState<Mode>('explore');
  // The data changes once a day: an hour of freshness is plenty.
  const { data: sites = NO_SITES } = useQuery({ queryKey: ['sites'], queryFn: fetchSites, staleTime: 60 * 60 * 1000 });
  const [types, setTypes] = useState<string[]>(['museum', 'monument', 'garden', 'illustrium']);
  const [refine, setRefine] = useState<Refine[]>([]);
  // "Open now" is checked when a filter changes, not every minute.
  const visible = useMemo(() => {
    const now = new Date();
    return sites.filter(s => types.includes(s.type)
      && (!refine.includes('open') || isOpen(s, now))
      && (!refine.includes('unesco') || !!s.labels?.includes('unesco'))
      && (!refine.includes('wheelchair') || !!s.access?.includes('wheelchair')));
  }, [sites, types, refine]);
  const [selected, setSelected] = useState<number | null>(null);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [trip, setTrip] = useState<{ stops: Site[], selected: number | null }>({ stops: [], selected: null });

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
            ? <Explore sites={sites} visible={visible} types={types} setTypes={setTypes} refine={refine} setRefine={setRefine} bounds={bounds} selected={selected} setSelected={setSelected} setFocus={setFocus} />
            : <Planner onShow={(stops, sel) => setTrip({ stops, selected: sel })} />}
        </div>
        <footer className="border-t border-black/10 px-5 py-3 text-[11px] leading-snug text-black/50">
          Data: Ministère de la Culture (<a className="underline hover:text-black" href="https://www.data.gouv.fr/datasets/base-des-lieux-culturels-ouverts">places</a>, <a className="underline hover:text-black" href="https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1">visitors</a>),{" "}
          <a className="underline hover:text-black" href="https://www.wikidata.org">Wikidata</a>, <a className="underline hover:text-black" href="https://www.wikipedia.org">Wikipedia</a> (CC BY-SA),{" "}
          <a className="underline hover:text-black" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>,{" "}
          <a className="underline hover:text-black" href="https://acceslibre.beta.gouv.fr">acceslibre</a>, SNCF, <a className="underline hover:text-black" href="https://openagenda.com">OpenAgenda</a>,{" "}
          <a className="underline hover:text-black" href="https://www.datatourisme.fr">DATAtourisme</a>.
          {" "}By <a className="underline hover:text-black" href="https://thomascdnns.com">Thomas Chardonnens</a>.
        </footer>
      </aside>
      <main className="min-h-0 flex-1">
        <MapView
          mode={mode}
          sites={visible}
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
