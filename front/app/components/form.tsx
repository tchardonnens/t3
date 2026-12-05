'use client'
import React, { useEffect, useState } from "react";
import axios from "axios";
import toast, { Toaster } from "react-hot-toast";
import { TripPlan } from "../types/trip-plan";
import { Site } from "../types/sites";
import { PLACE_TYPES, PlaceType } from "../enums/place-type";
import MapboxMap from "./mapbox";

const API = 'https://api-t3.verycurious.xyz/api/v1';
const MAX_DAYS = 14;

const field = "h-9 w-full rounded-md border border-black/15 bg-white px-3 text-sm placeholder:text-black/40 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary";
const label = "mb-1.5 block text-xs font-medium text-black/60";

export default function Planner() {
  const [location, setLocation] = useState('')
  const [days, setDays] = useState('2')
  const [type, setType] = useState(PlaceType.MUSEUM);
  const [plan, setPlan] = useState<TripPlan | null>(null)
  const [day, setDay] = useState(0)
  const [selected, setSelected] = useState<number | null>(null)
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (location.length < 3) return;
    const timer = setTimeout(() => {
      axios.get(`${API}/locations`, { params: { q: location } })
        .then(r => setSuggestions(r.data.locations || []))
        .catch(console.error);
    }, 200);
    return () => clearTimeout(timer);
  }, [location]);

  const search = async () => {
    const n = Number(days);
    if (!location.trim()) throw new Error('Choose a place to visit');
    if (!Number.isInteger(n) || n < 1 || n > MAX_DAYS) throw new Error(`Choose between 1 and ${MAX_DAYS} days`);
    try {
      const response = await axios.post(`${API}/tsp`, { location: location.trim(), days: n, types: type });
      const result: TripPlan = response.data;
      result.TSP = result.TSP.filter(d => d && d.length > 0);
      if (result.TSP.length === 0) throw new Error(`No ${PLACE_TYPES[type].label.toLowerCase()} found in ${location}`);
      setPlan(result);
      setDay(0);
      setSelected(null);
    } catch (error: any) {
      throw new Error(error.response?.data?.message || error.message || "Something went wrong");
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    toast.promise(search(), { loading: 'Planning your trip…', success: 'Trip ready', error: (err) => err.message })
      .finally(() => setLoading(false));
  }

  const sites = plan?.TSP[day] ?? [];

  return (
    <div className="lg:grid lg:h-screen lg:grid-cols-[440px_1fr]">
      <Toaster toastOptions={{ className: '!text-sm !rounded-md !shadow-sm !border !border-black/10' }} />
      <aside className="flex flex-col lg:overflow-y-auto lg:border-r lg:border-black/10">
        <header className="px-6 pt-6">
          <p className="text-base font-semibold tracking-tight">T3 <span className="font-normal text-black/50">Tailored tours</span></p>
          <p className="mt-1 text-black/60">Day-by-day visits anywhere in France, from the Ministry of Culture&apos;s open data.</p>
        </header>

        <form onSubmit={submit} className="space-y-4 border-b border-black/10 px-6 py-5">
          <div className="grid grid-cols-[1fr_5rem] gap-3">
            <div>
              <label className={label} htmlFor="location">Where</label>
              <input id="location" list="location-suggestions" value={location} onChange={e => setLocation(e.target.value)}
                placeholder="City, department or region" autoComplete="off" className={field} required />
              <datalist id="location-suggestions">
                {suggestions.map(s => <option key={s} value={s} />)}
              </datalist>
            </div>
            <div>
              <label className={label} htmlFor="days">Days</label>
              <input id="days" type="number" min={1} max={MAX_DAYS} value={days} onChange={e => setDays(e.target.value)} className={field} required />
            </div>
          </div>
          <fieldset>
            <legend className={label}>What to see</legend>
            <div className="grid grid-cols-4 rounded-md border border-black/15 p-0.5">
              {Object.values(PlaceType).map(t => (
                <label key={t} title={PLACE_TYPES[t].hint}
                  className={`cursor-pointer rounded-[5px] py-1.5 text-center text-xs font-medium transition-colors ${type === t ? 'bg-black text-white' : 'text-black/70 hover:text-black'}`}>
                  <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
                  {PLACE_TYPES[t].label}
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" disabled={loading}
            className="h-9 w-full rounded-md bg-primary text-sm font-medium text-white hover:opacity-90 disabled:opacity-60">
            {loading ? 'Planning…' : 'Plan trip'}
          </button>
        </form>

        {plan ? (
          <section className="flex-1">
            <div className="px-6 pt-5">
              <h2 className="text-base font-semibold">{plan.Location}</h2>
              <p className="text-black/60">
                {PLACE_TYPES[plan.Types as PlaceType]?.label ?? plan.Types} · {plan.TSP.length} {plan.TSP.length > 1 ? 'days' : 'day'}
                {plan.TSP.length < plan.Days && ` (enough places for ${plan.TSP.length} of ${plan.Days})`}
              </p>
            </div>
            <nav className="mt-3 flex gap-5 overflow-x-auto border-b border-black/10 px-6" role="tablist">
              {plan.TSP.map((d, i) => (
                <button key={i} role="tab" aria-selected={day === i} onClick={() => { setDay(i); setSelected(null); }}
                  className={`-mb-px shrink-0 border-b-2 py-2 text-xs font-medium ${day === i ? 'border-primary text-black' : 'border-transparent text-black/50 hover:text-black'}`}>
                  Day {i + 1}
                </button>
              ))}
            </nav>
            <ol className="divide-y divide-black/10">
              {sites.map((site, i) => (
                <SiteItem key={site.id} site={site} index={i} active={selected === i} onSelect={() => setSelected(i)} />
              ))}
            </ol>
          </section>
        ) : (
          <p className="flex-1 px-6 py-5 text-black/60">
            Pick a city, a department or a region. Each day starts from the most visited place and follows the nearest next stop.
          </p>
        )}

        <footer className="px-6 py-5 text-xs text-black/50">
          Data: Ministère de la Culture, <a className="underline hover:text-black" href="https://www.data.gouv.fr/datasets/base-des-lieux-culturels-ouverts">Base des lieux culturels ouverts</a> and{" "}
          <a className="underline hover:text-black" href="https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1">Fréquentation des musées de France</a>.
          {" "}Made by <a className="underline hover:text-black" href="https://thomascdnns.com">Thomas Chardonnens</a>.
        </footer>
      </aside>

      <div className="h-[50vh] lg:h-screen">
        <MapboxMap key={plan ? `${plan.Location}-${plan.Types}-${day}` : 'france'} points={sites} selected={selected} onSelect={setSelected} />
      </div>
    </div>
  );
}

function SiteItem({ site, index, active, onSelect }: { site: Site, index: number, active: boolean, onSelect: () => void }) {
  const place = [site.address, site.city].filter(Boolean).join(', ');
  return (
    <li onClick={onSelect} className={`flex cursor-pointer gap-3 px-6 py-4 transition-colors ${active ? 'bg-black/[0.03]' : 'hover:bg-black/[0.02]'}`}>
      <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${active ? 'bg-primary text-white' : 'bg-black text-white'}`}>
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="font-medium leading-snug">{site.name}</h3>
            <p className="mt-0.5 text-xs text-black/60">
              {place}
              {site.visitors > 0 && <> · {formatVisitors(site.visitors)} visitors/yr</>}
            </p>
          </div>
          {site.image && (
            <img src={site.image.replace(/^http:/, 'https:')} alt="" title={site.image_credit} loading="lazy"
              className="h-14 w-14 shrink-0 rounded object-cover"
              onError={e => { e.currentTarget.hidden = true; }} />
          )}
        </div>
        {site.description && (
          <p className={`mt-2 text-[13px] leading-relaxed text-black/75 ${active ? '' : 'line-clamp-2'}`}>{site.description}</p>
        )}
        {site.website && (
          <a href={site.website} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
            className="mt-1.5 inline-block text-xs font-medium text-primary hover:underline">
            {hostname(site.website)}
          </a>
        )}
      </div>
    </li>
  );
}

function formatVisitors(n: number) {
  return new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

function hostname(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}
