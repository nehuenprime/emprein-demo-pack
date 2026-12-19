import { publicationForm, type Professional } from './professional';
import { database, element } from './supabase';
import { setupFilters, type Criteria } from './filters';

type Listing = Professional & {id: string; name: string; role: string; idea: string};

export let currentDirectory: {
    listings: Listing[]; filters: Criteria; loading: boolean; failed: boolean; authenticated: boolean
} | undefined;

function directory() {
    const status = element('directoryStatus');
    const more = element<HTMLButtonElement>('directoryMore');
    let owner: string | null = null;
    let revision = 0;
    let timer: number | undefined;
    let filters: Criteria;
    let listings: Listing[] = [];
    let cursor: string | null = null;

    function publish(loading: boolean, failed = false) {
        currentDirectory = {listings, filters, loading, failed, authenticated: Boolean(owner)};
        window.dispatchEvent(new CustomEvent('emprein:listings', {detail: currentDirectory}));
    }
    async function page() {
        if (!owner || filters.scope === 'demo') return;
        const request = ++revision;
        more.disabled = true;
        status.textContent = 'Buscando perfiles…';
        const { scope, ...terms } = filters;
        const query = Object.values(terms).some(Boolean)
            ? database().rpc('emprein_search_profiles', {after_id:cursor, ...terms})
            : database().rpc('emprein_discover_v2', {after_id:cursor});
        const {data,error} = await query;
        if (request !== revision) return;
        more.disabled = false;
        if (error) {
            more.hidden = false;
            more.textContent = 'Reintentar';
            status.textContent = error.code === 'PGRST202'
                ? 'Falta activar la búsqueda en Supabase.' : 'No pudimos cargar los perfiles reales.';
            publish(false,true);
            return;
        }
        const profiles = data as Listing[];
        listings.push(...profiles);
        cursor = profiles.at(-1)?.id ?? cursor;
        more.hidden = profiles.length < 25;
        more.textContent = 'Ver más perfiles';
        status.textContent = '';
        publish(false);
    }
    function refresh(next:Criteria,delay=false,keep=false) {
        revision++;
        window.clearTimeout(timer);
        filters = next;
        listings = [];
        cursor = null;
        more.hidden = true;
        const fetchReal = Boolean(owner) && next.scope !== 'demo';
        status.textContent = fetchReal ? 'Buscando perfiles…' : '';
        if (!keep || !fetchReal) publish(fetchReal);
        if (fetchReal) timer = window.setTimeout(page, delay ? 280 : 0);
    }
    const reset = setupFilters(refresh);
    window.addEventListener('emprein:identity', event => {
        const previous = owner;
        owner = (event as CustomEvent<string | null>).detail;
        if (previous && previous !== owner) reset();
        else refresh(filters);
    });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) refresh(filters, false, true);
    });
    more.addEventListener('click', () => void page());
}

export function startDiscovery() {
    if (document.getElementById('publicationForm')) publicationForm();
    if (document.getElementById('directoryStatus')) directory();
}
