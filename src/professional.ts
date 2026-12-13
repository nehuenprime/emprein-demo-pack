import { database, element } from './supabase';
import './professional.css';

const sections = {
    location: 'Ubicación', bio: 'Sobre mí', skills: 'Habilidades',
    looking_for: 'Qué busco', experience: 'Experiencia', education: 'Educación'
};
const networks = { linkedin: 'LinkedIn', github: 'GitHub', portfolio: 'Portafolio' };
type Network = keyof typeof networks;
type Field = keyof typeof sections | Network;
export type Professional = Record<Field, string>;
type Publication = Professional & { discoverable: boolean };
const fields = Object.keys({ ...sections, ...networks }) as Field[];
const columns = [...fields, 'discoverable'].join(',');
const input = (key: Field) =>
    element<HTMLInputElement | HTMLTextAreaElement>(key === 'skills' ? 'publicationSkills' : key);

function safeLink(key: Network, raw: string) {
    if (!raw || /[\s\\]/.test(raw)) return null;
    try {
        const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
        if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.includes('.')) return null;
        if (key === 'linkedin' && !/^(?:[a-z0-9-]+\.)*linkedin\.com$/i.test(url.hostname)) return null;
        if (key === 'github' && !/^(?:www\.)?github\.com$/i.test(url.hostname)) return null;
        if (key !== 'portfolio' && url.pathname === '/') return null;
        return url.href.length <= 500 ? url : null;
    } catch { return null; }
}

export function renderProfessional(root: HTMLElement, profile: Professional) {
    root.replaceChildren();
    root.classList.add('pro-summary');
    for (const key of Object.keys(sections) as (keyof typeof sections)[]) {
        const value = profile[key];
        if (!value) continue;
        const block = document.createElement('div');
        const title = document.createElement('h4');
        title.textContent = sections[key];
        block.append(title);
        if (key === 'skills') {
            const tags = Array.isArray(value) ? value : value.split(',');
            for (const skill of tags) {
                if (!skill.trim()) continue;
                const tag = document.createElement('span');
                tag.className = 'pro-tag';
                tag.textContent = skill.trim();
                block.append(tag);
            }
        } else {
            const text = document.createElement('p');
            text.textContent = value;
            block.append(text);
        }
        root.append(block);
    }
    const links = document.createElement('div');
    links.className = 'pro-links';
    for (const key of Object.keys(networks) as Network[]) {
        const url = safeLink(key, profile[key]);
        if (!url) continue;
        const a = document.createElement('a');
        a.href = url.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer nofollow ugc';
        a.textContent = networks[key] + (key === 'portfolio' ? ' · ' + url.hostname : '') + ' ↗';
        links.append(a);
    }
    if (links.childElementCount) root.append(links);
}

export function publicationForm() {
    const form = element<HTMLFormElement>('publicationForm');
    const panel = element<HTMLFieldSetElement>('proFields');
    const edit = element<HTMLButtonElement>('proEdit');
    const preview = element('proPreview');
    const status = element('publicationStatus');
    const visibility = element('proVisibility');
    const visible = element<HTMLInputElement>('publicationVisible');
    let owner: string | null = null;
    let saved: Publication | null = null;
    let revision = 0;

    function showProfile(data: Publication) {
        saved = data;
        form.hidden = true;
        edit.hidden = preview.hidden = visibility.hidden = false;
        edit.disabled = false;
        renderProfessional(preview, data);
        const empty = !preview.childElementCount;
        if (empty) preview.textContent = 'Sumá tu experiencia, estudios y enlaces para que otros conozcan tu trabajo.';
        edit.textContent = empty ? 'Completar perfil profesional' : 'Editar perfil profesional';
        visibility.textContent = data.discoverable ? 'Publicado en Descubrir' : 'Oculto en Descubrir';
        visibility.classList.toggle('published', data.discoverable);
    }

    async function load(id: string) {
        const request = ++revision;
        edit.disabled = true;
        status.textContent = 'Cargando perfil profesional…';
        const { data, error } = await database().from('emprein_profiles')
            .select(columns).eq('id', id).single<Publication>();
        if (request !== revision) return;
        if (error) {
            status.textContent = 'No pudimos cargar el perfil profesional.';
            edit.textContent = 'Reintentar';
            edit.disabled = false;
            return;
        }
        status.textContent = '';
        showProfile(data);
    }

    window.addEventListener('emprein:identity', event => {
        revision++;
        owner = (event as CustomEvent<string | null>).detail;
        saved = null;
        form.reset();
        form.hidden = visibility.hidden = preview.hidden = true;
        edit.hidden = false;
        edit.disabled = true;
        panel.disabled = false;
        preview.replaceChildren();
        status.textContent = '';
        if (owner) void load(owner);
    });
    edit.onclick = () => {
        if (!owner) return;
        if (!saved) { void load(owner); return; }
        for (const key of fields) input(key).value = saved[key];
        visible.checked = saved.discoverable;
        edit.hidden = preview.hidden = true;
        form.hidden = false;
        status.textContent = '';
        input('bio').focus();
    };
    element('proCancel').onclick = () => {
        if (saved) showProfile(saved);
        status.textContent = '';
        edit.focus();
    };
    form.onsubmit = async event => {
        event.preventDefault();
        if (!owner || !saved || panel.disabled) return;
        const values = {} as Professional;
        for (const key of fields) {
            const raw = input(key).value.trim();
            if (raw && key in networks) {
                const url = safeLink(key as Network, raw);
                if (!url) {
                    status.textContent = 'Revisá el enlace de ' + networks[key as Network] + '. Usá una dirección HTTPS válida.';
                    input(key).focus();
                    input(key).setCustomValidity(status.textContent);
                    input(key).reportValidity();
                    input(key).setCustomValidity('');
                    return;
                }
                values[key] = url.href;
            } else values[key] = raw;
        }
        const request = ++revision;
        panel.disabled = true;
        status.textContent = 'Guardando…';
        const { data, error } = await database().from('emprein_profiles')
            .update({ ...values, discoverable: visible.checked }).eq('id', owner)
            .select(columns).single<Publication>();
        if (request !== revision) return;
        panel.disabled = false;
        if (error) {
            status.textContent = 'No se guardaron los cambios. Volvé a intentar.';
            return;
        }
        showProfile(data);
        status.textContent = 'Cambios guardados.';
        edit.focus();
    };
}
