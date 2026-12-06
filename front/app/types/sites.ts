export type Site = {
  id: number;
  name: string;
  lat: number;
  lng: number;
  type: string;
  postcode: string;
  region: string;
  department: string;
  city: string;
  address: string;
  website: string;
  description: string;
  image: string;
  image_credit: string;
  visitors: number;
  wikidata: string;
  wikipedia: string;
  summary: string;
  labels: string[] | null;
  hours: string;
  access: string[] | null;
  station: string;
  station_km: number;
  events?: SiteEvent[];
  nearby?: NearbyPlace[];
};

export type SiteEvent = { title: string; start: string; end: string; url: string; image: string };

export type NearbyPlace = { kind: 'restaurant' | 'hotel'; name: string; lat: number; lng: number; website: string; km: number };
