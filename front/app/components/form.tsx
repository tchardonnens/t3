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

const input = "w-full p-3 rounded-xl bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 focus:outline-none focus:ring-2 focus:ring-violet-500";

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
      if (result.TSP.length === 0) throw new Error(`No ${PLACE_TYPES[type].label.toLowerCase()} found around ${location}`);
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
    toast.promise(search(), {
      loading: 'Planning your trip…',
      success: 'Your trip is ready',
      error: (err) => err.message,
    }).finally(() => setLoading(false));
  }

  const sites = plan?.TSP[day] ?? [];

  return (
    <>
      <Toaster />
      <form onSubmit={submit} className="mx-auto w-full max-w-4xl px-6">
        <div className="grid gap-4 md:grid-cols-[1fr_8rem] rounded-2xl bg-white dark:bg-stone-900 p-6 shadow-sm border border-stone-200 dark:border-stone-800">
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="location">Where?</label>
            <input id="location" list="location-suggestions" value={location} onChange={e => setLocation(e.target.value)}
              placeholder="A city, department or region: Lyon, Finistère, Occitanie…" autoComplete="off" className={input} required />
            <datalist id="location-suggestions">
              {suggestions.map(s => <option key={s} value={s} />)}
            </datalist>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1" htmlFor="days">Days</label>
            <input id="days" type="number" min={1} max={MAX_DAYS} value={days} onChange={e => setDays(e.target.value)} className={input} required />
          </div>
          <fieldset className="md:col-span-2">
            <legend className="block text-sm font-medium mb-2">What do you want to see?</legend>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {Object.values(PlaceType).map(t => (
                <label key={t} title={PLACE_TYPES[t].hint}
                  className={`cursor-pointer rounded-xl border p-3 text-center transition ${type === t
                    ? 'border-violet-600 bg-violet-50 dark:bg-violet-950 ring-1 ring-violet-600'
                    : 'border-stone-300 dark:border-stone-700 hover:border-stone-500'}`}>
                  <input type="radio" name="type" value={t} checked={type === t} onChange={() => setType(t)} className="sr-only" />
                  <span className="text-2xl block">{PLACE_TYPES[t].icon}</span>
                  <span className="text-sm font-medium">{PLACE_TYPES[t].label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button type="submit" disabled={loading}
            className="md:col-span-2 rounded-xl bg-violet-700 hover:bg-violet-800 disabled:opacity-60 text-white font-semibold p-3">
            {loading ? 'Planning…' : 'Plan my trip →'}
          </button>
        </div>
      </form>

      {plan && (
        <section className="mx-auto w-full max-w-7xl px-6 mt-10">
          <h2 className="text-2xl font-bold">
            {plan.TSP.length} {plan.TSP.length > 1 ? 'days' : 'day'} in {plan.Location}
            <span className="font-normal text-stone-500"> · {PLACE_TYPES[plan.Types as PlaceType]?.label ?? plan.Types}</span>
          </h2>
          {plan.TSP.length < plan.Days && (
            <p className="text-sm text-stone-500 mt-1">We found enough places for {plan.TSP.length} of your {plan.Days} days.</p>
          )}
          <div className="flex gap-2 mt-4 overflow-x-auto" role="tablist">
            {plan.TSP.map((d, i) => (
              <button key={i} role="tab" aria-selected={day === i} onClick={() => { setDay(i); setSelected(null); }}
                className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium border ${day === i
                  ? 'bg-stone-900 text-white border-stone-900 dark:bg-white dark:text-stone-900'
                  : 'border-stone-300 dark:border-stone-700'}`}>
                Day {i + 1} · {d.length} {d.length > 1 ? 'stops' : 'stop'}
              </button>
            ))}
          </div>

          <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-6 mt-6 mb-10">
            <ol className="flex flex-col gap-4">
              {sites.map((site, i) => (
                <SiteCard key={site.id} site={site} index={i} active={selected === i} onSelect={() => setSelected(i)} />
              ))}
            </ol>
            <div className="lg:sticky lg:top-6 h-[60vh] lg:h-[80vh]">
              <MapboxMap key={day} points={sites} selected={selected} onSelect={setSelected} />
            </div>
          </div>
        </section>
      )}
    </>
  );
}

function SiteCard({ site, index, active, onSelect }: { site: Site, index: number, active: boolean, onSelect: () => void }) {
  const place = [site.address, [site.postcode, site.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return (
    <li onClick={onSelect}
      className={`flex gap-4 rounded-2xl border bg-white dark:bg-stone-900 p-4 cursor-pointer transition ${active
        ? 'border-violet-600 ring-1 ring-violet-600' : 'border-stone-200 dark:border-stone-800 hover:border-stone-400'}`}>
      <span className="shrink-0 grid place-items-center h-8 w-8 rounded-full bg-violet-700 text-white font-bold">{index + 1}</span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold text-lg leading-tight">{site.name}</h3>
        <p className="text-sm text-stone-500 mt-0.5">📍 {place}</p>
        {site.visitors > 0 && (
          <p className="text-xs mt-1 inline-block rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100 px-2 py-0.5">
            {formatVisitors(site.visitors)} visitors a year
          </p>
        )}
        {site.image && (
          <figure className="mt-3">
            <img src={site.image.replace(/^http:/, 'https:')} alt={site.name} loading="lazy" className="w-full max-h-56 object-cover rounded-xl"
              onError={e => { (e.currentTarget.parentElement as HTMLElement).hidden = true; }} />
            {site.image_credit && <figcaption className="text-xs text-stone-500 mt-1">{site.image_credit}</figcaption>}
          </figure>
        )}
        {site.description && (
          <details className="mt-2 text-sm text-stone-700 dark:text-stone-300 group">
            <summary className="list-none cursor-pointer">
              <span className="line-clamp-3 group-open:line-clamp-none">{site.description}</span>
              <span className="text-violet-700 dark:text-violet-400 group-open:hidden">Read more</span>
            </summary>
          </details>
        )}
        {site.website && (
          <a href={site.website} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()}
            className="text-sm text-violet-700 dark:text-violet-400 underline mt-2 inline-block">
            {hostname(site.website)} ↗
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
