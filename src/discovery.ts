import { publicationForm, type Professional } from './professional';
import { database, element } from './supabase';

type Listing = Professional & {id: string; name: string; role: string; idea: string};

function directory() {
    let listings: Listing[] = [];
    function publish() {
        window.dispatchEvent(new CustomEvent('emprein:listings', { detail: listings }));
    }
    const status = element('directoryStatus');
    const more = element<HTMLButtonElement>('directoryMore');
    let owner: string | null = null;
    let cursor: string | null = null;
    let revision = 0;
    async function page() {
        if (!owner) return;
        const request = ++revision;
        more.disabled = true;
        status.textContent = 'Cargando perfiles…';
        const { data, error } = await database().rpc('emprein_discover_v2', { after_id: cursor });
        if (request !== revision) return;
        more.disabled = false;
        if (error) {
            more.hidden = false;
            more.textContent = 'Reintentar';
            status.textContent = 'No pudimos cargar los perfiles.';
            return;
        }
        const profiles = data as Listing[];
        listings.push(...profiles);
        publish();
        cursor = profiles.at(-1)?.id ?? cursor;
        more.hidden = profiles.length < 25;
        more.textContent = 'Ver más perfiles';
        status.textContent = '';
    }
    function refresh() {
        revision++;
        cursor = null;

        more.hidden = true;
        listings = [];
        if (owner) void page();
        else status.textContent = '';
    }
    window.addEventListener('emprein:identity', event => {
        owner = (event as CustomEvent<string | null>).detail;
        listings = [];
        publish();
        refresh();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
    more.addEventListener('click', () => void page());
}

export function startDiscovery() {
    if (document.getElementById('publicationForm')) publicationForm();
    if (document.getElementById('directoryStatus')) directory();
}
