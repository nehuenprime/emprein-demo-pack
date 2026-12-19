import { element } from './supabase';
import './filters.css';

const labels = { job: 'Rol', place: 'Ubicación', abilities: 'Habilidades', seeking: 'Busca' };
const special = Object.keys(labels) as (keyof typeof labels)[];
const empty = { scope: 'all', keywords: '', job: '', place: '', abilities: '', seeking: '' };
export type Criteria = typeof empty;
type Demo = {name:string; role:string; location:string; skills:string[]; idea:string;
    description:string; lookingFor:string; category:string; project:{name:string}};
const fold = (s: string) => s.toLowerCase().normalize('NFC').replace(/[áéíóúü]/g, c =>
    'aeiouu'['áéíóúü'.indexOf(c)]);
function includesWords(value: string, query: string) {
    const text = fold(value);
    return fold(query).split(/[,\s]+/).every(word => text.includes(word));
}

export function acceptsDemo(person: Demo, filters: Criteria) {
    const skills = person.skills.join(', ');
    return filters.scope !== 'real' && includesWords(person.role, filters.job)
        && includesWords(person.location, filters.place) && includesWords(skills, filters.abilities)
        && includesWords(person.lookingFor, filters.seeking)
        && includesWords([person.name,person.role,person.idea,person.description,person.location,
            skills,person.lookingFor,person.category,person.project.name].join(' '),filters.keywords);
}

export function setupFilters(update: (criteria: Criteria, delay: boolean) => void) {
    const form = element<HTMLFormElement>('peopleSearch');
    const toggle = element<HTMLButtonElement>('filterToggle');
    const options = element('peopleOptions');
    const clear = element('clearPeople');
    const chips = element('activeFilters');
    const key = 'emprein:people:filters';
    const field = (name: keyof Criteria) => form.elements.namedItem(name) as HTMLInputElement | RadioNodeList;
    const read = () => {
        const values = {...empty};
        for (const name of Object.keys(values) as (keyof Criteria)[]) values[name] = field(name).value.trim();
        return values;
    };
    function expand(value: boolean) {
        options.hidden = !value;
        toggle.setAttribute('aria-expanded', String(value));
    }
    function apply(delay = false) {
        const values = read();
        const filtered = special.filter(k => values[k]);
        const active = filtered.length > 0 || values.scope !== 'all';
        clear.hidden = !active && !values.keywords;
        toggle.classList.toggle('active', active);
        chips.replaceChildren();
        function chip(name: keyof Criteria, label: string) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label + ' ×';
            button.setAttribute('aria-label','Quitar ' + label);
            button.onclick = () => { field(name).value = empty[name]; apply(); toggle.focus(); };
            chips.append(button);
        }
        if (values.scope !== 'all') chip('scope', values.scope === 'real' ? 'Solo reales' : 'De prueba');
        for (const name of filtered) chip(name,labels[name] + ' · ' + values[name]);
        try { sessionStorage.setItem(key, JSON.stringify(values)); } catch { /* navegación privada */ }
        update(values, delay);
    }
    function restore() {
        let previous: Partial<Criteria> = {};
        try { previous = JSON.parse(sessionStorage.getItem(key) || '{}') || {}; } catch { /* sin preferencias */ }
        for (const name of Object.keys(empty) as (keyof Criteria)[]) {
            const value = previous[name];
            if (name === 'scope') field(name).value = value === 'demo' || value === 'real' ? value : 'all';
            else field(name).value = typeof value === 'string' ? value.slice(0,120) : '';
        }
        apply();
    }
    function reset() {
        form.reset();
        expand(false);
        apply();
    }
    toggle.onclick = () => expand(Boolean(options.hidden));
    element('resetPeople').onclick = clear.onclick = () => { reset(); toggle.focus(); };
    form.oninput = event => {
        const input = event.target as HTMLInputElement;
        if (!(event as InputEvent).isComposing) apply(input.type !== 'radio');
    };
    form.addEventListener('compositionend', () => apply(true));
    form.onsubmit = event => {
        event.preventDefault();
        expand(false);
        toggle.focus({preventScroll:true});
        form.scrollIntoView({block:'nearest'});
    };
    form.onkeydown = e => {
        if (e.key === 'Escape' && !options.hidden) { expand(false); toggle.focus(); }
    };
    window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
    restore();
    return reset;
}
