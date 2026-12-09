import { database, element } from './supabase';

type Listing = {id: string; name: string; role: string; idea: string; skills: string};

function publicationForm() {
    const skills = element<HTMLInputElement>('publicationSkills');
    const visible = element<HTMLInputElement>('publicationVisible');
    const button = element<HTMLButtonElement>('publicationSave');
    const status = element('publicationStatus');
    let owner: string | null = null;
    let loaded = false;
    async function load(id: string) {
        button.disabled = true;
        const { data, error } = await database().from('emprein_profiles')
            .select('skills,discoverable').eq('id', id).single();
        if (id !== owner) return;
        loaded = !error;
        if (error) {
            status.textContent = 'No pudimos cargar la publicación.';
            button.textContent = 'Reintentar';
        } else {
            skills.value = data.skills;
            visible.checked = data.discoverable;
            button.textContent = 'Guardar publicación';
            status.textContent = visible.checked ? 'Tu perfil está publicado.' : 'Tu perfil está oculto.';
        }
        button.disabled = false;
    }
    window.addEventListener('emprein:identity', event => {
        owner = (event as CustomEvent<string | null>).detail;
        loaded = false;
        skills.value = '';
        visible.checked = false;
        status.textContent = '';
        button.disabled = true;
        if (owner) void load(owner);
    });
    element('publicationForm').addEventListener('submit', async event => {
        event.preventDefault();
        const id = owner;
        if (!id || button.disabled) return;
        if (!loaded) { await load(id); return; }
        const published = visible.checked;
        button.disabled = true;
        const { error } = await database().from('emprein_profiles')
            .update({ skills: skills.value.trim(), discoverable: published }).eq('id', id).select('id').single();
        if (id !== owner) return;
        button.disabled = false;
        status.textContent = error ? 'No pudimos guardar. Volvé a intentar.' :
            published ? 'Tu perfil está publicado.' : 'Tu perfil está oculto.';
    });
}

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
        const { data, error } = await database().rpc('emprein_discover', { after_id: cursor });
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
