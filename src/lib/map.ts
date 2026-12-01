// Map part: the student types a postcode (or a place name); WebCraft looks it up once, now,
// and writes an OpenStreetMap map (no key needed) into the page.
//  UK postcodes: api.postcodes.io (free, no key). Other places: OpenStreetMap Nominatim (one search per click).

export interface Place { lat: number; lon: number; label: string }
export type MapZoom = 'street' | 'area' | 'town';

const UK_POSTCODE = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i;

export async function findPlace(query: string): Promise<Place | null> {
  const q = query.trim();
  if (!q) return null;
  if (UK_POSTCODE.test(q)) {
    const r = await fetch('https://api.postcodes.io/postcodes/' + encodeURIComponent(q.replace(/\s+/g, '')));
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('lookup failed');
    const j = await r.json();
    if (!j.result || typeof j.result.latitude !== 'number') return null;
    return { lat: j.result.latitude, lon: j.result.longitude, label: j.result.postcode };
  }
  const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q), { headers: { 'Accept-Language': 'en-GB' } });
  if (!r.ok) throw new Error('lookup failed');
  const j = await r.json();
  if (!Array.isArray(j) || !j.length) return null;
  return { lat: Number(j[0].lat), lon: Number(j[0].lon), label: q };
}

const ZOOMS: Record<MapZoom, [number, number, number]> = { street: [0.006, 0.0035, 17], area: [0.018, 0.01, 15], town: [0.06, 0.035, 13] };

export function mapUrls(p: Place, zoom: MapZoom): { embed: string; link: string } {
  const [dx, dy, z] = ZOOMS[zoom] || ZOOMS.street;
  const f = (n: number) => n.toFixed(5);
  return {
    embed: `https://www.openstreetmap.org/export/embed.html?bbox=${f(p.lon - dx)}%2C${f(p.lat - dy)}%2C${f(p.lon + dx)}%2C${f(p.lat + dy)}&layer=mapnik&marker=${f(p.lat)}%2C${f(p.lon)}`,
    link: `https://www.openstreetmap.org/?mlat=${f(p.lat)}&mlon=${f(p.lon)}#map=${z}/${f(p.lat)}/${f(p.lon)}`,
  };
}

/** The Map part before a place is chosen: the whole UK. */
export const MAP_BLOCK_HTML = '<figure class="map-wrap" data-place="" data-zoom="street"><iframe src="https://www.openstreetmap.org/export/embed.html?bbox=-8.65%2C49.86%2C1.77%2C60.86&amp;layer=mapnik" title="Map" loading="lazy"></iframe>'
  + '<figcaption><a href="https://www.openstreetmap.org/" target="_blank" rel="noopener">View a larger map</a></figcaption></figure>';

export const MAP_CSS = `.map-wrap { margin: 16px 0; }
.map-wrap iframe { display: block; width: 100%; height: 360px; border: 0; border-radius: 8px; }
.map-wrap figcaption { font-size: 0.9em; margin-top: 6px; }`;

export const GALLERY_HTML = '<div class="gallery"><img alt=""><img alt=""><img alt=""></div>';
export const GALLERY_CSS = `.gallery { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; margin: 16px 0; }
.gallery img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 8px; }`;
