import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PLACE_TYPES, PlaceType } from "../enums/place-type";
import { ACCESS, Bounds, boundsOf, dateRange, distance, formatVisitors, googleMaps, hostname, inBounds, inPlace, LABELS, MapSite, openStatus, photo, Place, placesOf, rank, siteQuery, weekHours } from "../lib/sites";
import { usePrefetchSite } from "../lib/use-prefetch";
import { NearbyPlace, SiteEvent } from "../types/sites";
import Photo from "./photo";
import { Focus } from "./mapbox";
import { Refine } from "./app";

type Props = {
  sites: MapSite[];
  visible: MapSite[];
  types: string[];
  setTypes: (t: string[]) => void;
  refine: Refine[];
  setRefine: (r: Refine[]) => void;
  bounds: Bounds | null;
  selected: number | null;
  setSelected: (id: number | null) => void;
  setFocus: (f: Focus) => void;
};

const KIND_LABEL = { city: 'City', department: 'Department', region: 'Region' };
const REFINE: Record<Refine, string> = { open: 'Open now', unesco: 'UNESCO', wheelchair: 'Step-free' };
const LIST_SIZE = 60;
const CHIP = 'shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-150 motion-safe:active:scale-95';

export default function Explore({ sites, visible, types, setTypes, refine, setRefine, bounds, selected, setSelected, setFocus }: Props) {
  const [query, setQuery] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const [open, setOpen] = useState(false);
  const places = useMemo(() => placesOf(sites), [sites]);
  const prefetch = usePrefetchSite();

  const placeHits = rank(places, query, p => p.name, p => p.count, 5);
  const siteHits = rank(sites, query, s => s.name, s => s.visitors, 6);

  const choosePlace = (p: Place) => {
    setPlace(p);
    setQuery('');
    setOpen(false);
    setSelected(null);
    setFocus({ bounds: boundsOf(sites.filter(s => inPlace(s, p))) });
  };
  const chooseSite = (s: MapSite) => {
    setQuery('');
    setOpen(false);
    setSelected(s.id);
    setFocus({ center: [s.lng, s.lat] });
  };
  const clearPlace = () => {
    setPlace(null);
    setFocus({ france: true });
  };

  const shown = visible.filter(s => place ? inPlace(s, place) : !bounds || inBounds(s, bounds));

  return (
    <div>
      <div className="relative px-5">
        <div className="flex h-10 items-center gap-2 rounded-lg border border-black/15 px-2.5 focus-within:border-primary focus-within:ring-1 focus-within:ring-primary">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 text-black/40" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          {place && (
            <span className="flex shrink-0 items-center gap-1 rounded bg-black px-2 py-0.5 text-xs font-medium text-white">
              {place.name}
              <button onClick={clearPlace} aria-label={`Clear ${place.name}`} className="text-white/70 hover:text-white">×</button>
            </span>
          )}
          <input
            value={query}
            onChange={e => { setQuery(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            onKeyDown={e => {
              if (e.key === 'Enter') { if (placeHits[0]) choosePlace(placeHits[0]); else if (siteHits[0]) chooseSite(siteHits[0]); }
              if (e.key === 'Backspace' && !query && place) clearPlace();
            }}
            placeholder={place ? `Search in ${place.name}` : 'Search a place, a city, a region…'}
            className="min-w-0 flex-1 bg-transparent text-sm placeholder:text-black/40 focus:outline-none"
            aria-label="Search"
          />
        </div>
        {open && (placeHits.length > 0 || siteHits.length > 0) && (
          <div className="absolute inset-x-5 top-11 z-10 origin-top overflow-hidden rounded-lg border border-black/10 bg-white py-1 shadow-lg motion-safe:animate-drop-in">
            {placeHits.map(p => (
              <button key={`${p.kind}:${p.name}`} onMouseDown={e => e.preventDefault()} onClick={() => choosePlace(p)}
                className="flex w-full items-baseline justify-between px-3 py-1.5 text-left hover:bg-black/[0.04]">
                <span className="font-medium">{p.name}</span>
                <span className="text-xs text-black/50">{KIND_LABEL[p.kind]} · {p.count}</span>
              </button>
            ))}
            {placeHits.length > 0 && siteHits.length > 0 && <div className="my-1 border-t border-black/10" />}
            {siteHits.map(s => (
              <button key={s.id} onMouseDown={e => e.preventDefault()} onClick={() => chooseSite(s)} onMouseEnter={() => prefetch(s)}
                className="block w-full px-3 py-1.5 text-left hover:bg-black/[0.04]">
                <span className="block truncate">{s.name}</span>
                <span className="text-xs text-black/50">{PLACE_TYPES[s.type as PlaceType]?.label} · {s.city}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex gap-1 overflow-x-auto px-5 pt-3">
        {Object.values(PlaceType).map(t => {
          const on = types.includes(t);
          return (
            <button key={t} aria-pressed={on} title={PLACE_TYPES[t].hint}
              onClick={() => setTypes(on ? (types.length > 1 ? types.filter(x => x !== t) : types) : [...types, t])}
              className={`${CHIP} ${on ? 'border-black bg-black text-white' : 'border-black/15 text-black/60 hover:border-black/30 hover:text-black'}`}>
              {PLACE_TYPES[t].label}
            </button>
          );
        })}
        <span className="mx-1 w-px shrink-0 bg-black/15" aria-hidden />
        {(Object.keys(REFINE) as Refine[]).map(r => {
          const on = refine.includes(r);
          return (
            <button key={r} aria-pressed={on} onClick={() => setRefine(on ? refine.filter(x => x !== r) : [...refine, r])}
              className={`${CHIP} ${on ? 'border-primary bg-primary text-white' : 'border-black/15 text-black/60 hover:border-black/30 hover:text-black'}`}>
              {REFINE[r]}
            </button>
          );
        })}
      </div>

      {selected !== null
        ? <Detail key={selected} id={selected} preview={sites.find(s => s.id === selected)} onBack={() => setSelected(null)} />
        : sites.length === 0 ? <ListSkeleton /> : (
          <div className="motion-safe:animate-fade-in">
            <p className="px-5 pb-1 pt-4 text-xs text-black/50">
              {`${shown.length.toLocaleString('en')} places ${place ? `in ${place.name}` : 'in this area'}${shown.length > LIST_SIZE ? ', most visited first' : ''}`}
            </p>
            {shown.length === 0 && <p className="px-5 py-8 text-center text-black/50">Nothing here with these filters. Zoom out or clear a filter.</p>}
            <ul className="divide-y divide-black/10">
              {shown.slice(0, LIST_SIZE).map((s, i) => (
                <li key={s.id} className="motion-safe:animate-fade-in" style={{ animationDelay: `${Math.min(i, 12) * 25}ms` }}>
                  <button onClick={() => chooseSite(s)} onMouseEnter={() => prefetch(s)} onFocus={() => prefetch(s)}
                    className="group flex w-full items-center gap-3 px-5 py-2.5 text-left transition-colors hover:bg-black/[0.03]">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium leading-snug transition-colors group-hover:text-primary">{s.name}</span>
                      <span className="text-xs text-black/55">
                        {PLACE_TYPES[s.type as PlaceType]?.label} · {s.city}{s.visitors > 0 && ` · ${formatVisitors(s.visitors)} visitors/yr`}
                        <OpenBadge site={s} />
                      </span>
                    </span>
                    <Thumb src={s.image} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
    </div>
  );
}

// Name, place and photo come from the list at once; the rest shows placeholders until it arrives.
function Detail({ id, preview, onBack }: { id: number, preview?: MapSite, onBack: () => void }) {
  const { data: site, isError } = useQuery(siteQuery(id));
  const shown = site ?? preview;
  const status = shown && openStatus(shown);
  const labels = (shown?.labels ?? []).filter(l => LABELS[l]);

  return (
    <article className="px-5 pb-8 pt-3 motion-safe:animate-slide-in">
      <button onClick={onBack} className="text-xs font-medium text-black/60 transition-colors hover:text-black">← Back to list</button>
      {!shown ? (isError ? <p className="mt-4 text-black/50">Could not load this place.</p> : <DetailSkeleton />) : (
        <>
          <Photo key={shown.id} src={shown.image} alt={shown.name} credit={site?.image_credit} />
          <p className="mt-4 text-xs font-medium uppercase tracking-wide text-primary">{PLACE_TYPES[shown.type as PlaceType]?.label.replace(/s$/, '')}</p>
          <h2 className="mt-1 text-lg font-semibold leading-snug">{shown.name}</h2>
          <p className="mt-1 text-black/60">{site ? [site.address, `${site.postcode} ${site.city}`].filter(Boolean).join(', ') : shown.city}</p>
          {shown.visitors > 0 && <p className="mt-0.5 text-black/60">{formatVisitors(shown.visitors)} visitors a year</p>}
          {labels.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1">
              {labels.map(l => <li key={l} className="rounded border border-black/15 px-1.5 py-0.5 text-[11px] font-medium text-black/70">{LABELS[l]}</li>)}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <a href={googleMaps(shown)} target="_blank" rel="noopener noreferrer"
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-white transition hover:opacity-90 motion-safe:active:scale-95">Open in Google Maps</a>
            <a href={`https://www.google.com/maps/dir/?api=1&destination=${shown.lat},${shown.lng}`} target="_blank" rel="noopener noreferrer"
              className="rounded-md border border-black/15 px-3 py-1.5 text-xs font-medium transition hover:border-black/40 motion-safe:active:scale-95">Directions</a>
            {site?.website && (
              <a href={site.website} target="_blank" rel="noopener noreferrer"
                className="rounded-md border border-black/15 px-3 py-1.5 text-xs font-medium transition hover:border-black/40 motion-safe:animate-fade-in motion-safe:active:scale-95">{hostname(site.website)}</a>
            )}
          </div>

          {(status || (shown.access?.length ?? 0) > 0 || (site?.station && site.station_km <= 15)) && (
            <dl className="mt-5 space-y-2.5 border-t border-black/10 pt-4 text-[13px]">
              {status && <Fact term="Hours"><Hours site={shown} status={status} /></Fact>}
              {(shown.access?.length ?? 0) > 0 && (
                <Fact term="Access">
                  <ul className="space-y-0.5">{shown.access!.map(a => ACCESS[a] && <li key={a}>{ACCESS[a]}</li>)}</ul>
                </Fact>
              )}
              {site?.station && site.station_km <= 15 && <Fact term="Train">{site.station} <span className="text-black/50">· {distance(site.station_km)}</span></Fact>}
            </dl>
          )}

          {!site && !isError && <TextSkeleton />}
          {site?.summary && (
            <Section title="About">
              <Prose text={site.summary} />
              <a href={site.wikipedia} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs font-medium text-primary hover:underline">From Wikipedia</a>
            </Section>
          )}
          {site?.description && (
            <Section title={site.summary ? 'Ministry of Culture notes (French)' : 'About'}>
              <Prose text={site.description} lines={site.summary ? 3 : 6} />
            </Section>
          )}

          {(site?.events?.length ?? 0) > 0 && <Events events={site!.events!} />}
          {(site?.nearby?.length ?? 0) > 0 && <Nearby places={site!.nearby!} />}
        </>
      )}
    </article>
  );
}

function Fact({ term, children }: { term: string, children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[4.5rem_1fr] gap-2">
      <dt className="text-black/50">{term}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Section({ title, children }: { title: string, children: React.ReactNode }) {
  return (
    <section className="mt-6 motion-safe:animate-fade-in">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-black/50">{title}</h3>
      {children}
    </section>
  );
}

// Long text, cut to a few lines with a fade until the reader asks for the rest.
function Prose({ text, lines = 5 }: { text: string, lines?: number }) {
  const [open, setOpen] = useState(false);
  const paragraphs = text.split(/\n+/).map(p => p.trim()).filter(Boolean);
  const long = text.length > lines * 60;
  return (
    <div>
      <div className={`relative space-y-2.5 text-[14px] leading-[1.65] text-black/75 ${!open && long ? 'overflow-hidden' : ''}`}
        style={!open && long ? { maxHeight: `${lines * 1.65}em` } : undefined}>
        {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
        {!open && long && <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white" />}
      </div>
      {long && (
        <button onClick={() => setOpen(!open)} className="mt-1 text-xs font-medium text-black/60 transition-colors hover:text-black">
          {open ? 'Show less' : 'Read more'}
        </button>
      )}
    </div>
  );
}

function Hours({ site, status }: { site: MapSite, status: { open: boolean, text: string } }) {
  const [open, setOpen] = useState(false);
  const week = weekHours(site);
  return (
    <div>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center gap-1 text-left">
        <span className={status.open ? 'font-medium text-primary' : 'font-medium'}>{status.text}</span>
        {week.length > 0 && <span className={`text-black/40 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden>▾</span>}
      </button>
      {open && (
        <ul className="mt-1.5 space-y-0.5 motion-safe:animate-fade-in">
          {week.map(d => (
            <li key={d.day} className={`grid grid-cols-[3.5rem_1fr] ${d.today ? 'font-medium' : 'text-black/65'}`}>
              <span>{d.day}</span><span>{d.text}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="pt-4" aria-busy aria-label="Loading places">
      <div className="skeleton mx-5 mb-3 h-3 w-40" />
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-t border-black/5 px-5 py-3">
          <div className="flex-1 space-y-2"><div className="skeleton h-3.5" style={{ width: `${55 + (i * 13) % 35}%` }} /><div className="skeleton h-2.5 w-1/3" /></div>
          <div className="skeleton h-12 w-12" />
        </div>
      ))}
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="mt-3" aria-busy aria-label="Loading">
      <div className="skeleton aspect-[16/10] w-full rounded-lg" />
      <div className="skeleton mt-4 h-3 w-20" />
      <div className="skeleton mt-2 h-5 w-3/4" />
      <div className="skeleton mt-2 h-3 w-1/2" />
      <TextSkeleton />
    </div>
  );
}

function TextSkeleton() {
  return (
    <div className="mt-6 space-y-2" aria-hidden>
      {[100, 96, 92, 60].map((w, i) => <div key={i} className="skeleton h-3" style={{ width: `${w}%` }} />)}
    </div>
  );
}

function Events({ events }: { events: SiteEvent[] }) {
  const [all, setAll] = useState(false);
  return (
    <section className="mt-6 motion-safe:animate-fade-in">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-black/50">On here</h3>
      <ul className="mt-2 divide-y divide-black/10">
        {(all ? events : events.slice(0, 4)).map((e, i) => (
          <li key={e.url} className="motion-safe:animate-fade-in" style={{ animationDelay: `${Math.max(0, i - 4) * 30}ms` }}>
            <a href={e.url} target="_blank" rel="noopener noreferrer" className="block py-2 transition-colors hover:text-primary">
              <span className="block font-medium leading-snug">{e.title}</span>
              <span className="text-xs text-black/55">{dateRange(e.start, e.end)}</span>
            </a>
          </li>
        ))}
      </ul>
      {events.length > 4 && !all && <button onClick={() => setAll(true)} className="text-xs font-medium text-primary hover:underline">{events.length - 4} more events</button>}
    </section>
  );
}

function Nearby({ places }: { places: NearbyPlace[] }) {
  return (
    <section className="mt-6 grid grid-cols-2 gap-4 motion-safe:animate-fade-in">
      {(['restaurant', 'hotel'] as const).map(kind => {
        const list = places.filter(p => p.kind === kind);
        return list.length > 0 && (
          <div key={kind}>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-black/50">{kind === 'restaurant' ? 'Eat nearby' : 'Stay nearby'}</h3>
            <ul className="mt-2 space-y-1.5 text-[13px]">
              {list.map(p => (
                <li key={p.name} className="leading-snug">
                  {p.website ? <a href={p.website} target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-primary">{p.name}</a> : p.name}
                  <span className="block text-xs text-black/50">{distance(p.km)}</span>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function OpenBadge({ site }: { site: MapSite }) {
  const status = openStatus(site);
  return status && <span className={status.open ? 'text-primary' : ''}> · {status.open ? 'Open' : 'Closed'}</span>;
}

function Thumb({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className="h-12 w-12 shrink-0 rounded bg-black/[0.05]" aria-hidden />;
  return <img src={photo(src, 160)} alt="" loading="lazy" onError={() => setFailed(true)} className="h-12 w-12 shrink-0 rounded object-cover" />;
}
