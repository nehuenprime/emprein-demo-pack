import { database } from './supabase';
import { renderProfessional, type Professional } from './professional';
import { showPhoto } from './photos';

declare const settings: { match: boolean };
declare const PAGES_DIR: string;
declare function showToast(title: string, message: string, action?: { label: string; onClick(): void }): void;

type Connection = {
    id: string; name: string; role: string; idea: string; location: string;
    matched_at: string | null; contacted: boolean;
};
let owner: string | null = null;
let rows: Connection[] = [];
type Incoming = Professional & Pick<Connection, 'id' | 'name' | 'role' | 'idea'>;
let incoming: Incoming[] = [];
let incomingError = '';
let revision = 0;
let loading = false;
let writing = false;
let status = '';
let lastNotice = '';

function emit() {
    window.dispatchEvent(new CustomEvent('emprein:connections', { detail: { rows, incoming, incomingError, status, writing } }));
}

function notify() {
    if (!owner) return;
    const newest = rows.find(row => row.matched_at);
    if (!newest?.matched_at || newest.matched_at === lastNotice) return;
    const key = 'emprein:lastMatch:' + owner;
    let previous = lastNotice;
    try { previous = localStorage.getItem(key) || previous; } catch { /* solo en memoria */ }
    if (previous && previous >= newest.matched_at) return;
    lastNotice = newest.matched_at;
    try { localStorage.setItem(key, lastNotice); } catch { /* solo en memoria */ }
    if (!settings.match) return;
    const count = rows.filter(row => row.matched_at && row.matched_at > previous).length;
    if (count > 1) {
        showToast('¡Nuevos matches!', 'Tenés ' + count + ' nuevas conexiones.', {
            label: 'Ver matches', onClick: () => { location.href = PAGES_DIR + 'matches.html'; }
        });
    } else {
        showToast('¡Es un match!', 'A vos y a ' + newest.name + ' les interesa conectar.', {
            label: 'Abrir chat', onClick: () => { location.href = PAGES_DIR + 'mensajes.html?persona=' + encodeURIComponent(newest.id); }
        });
    }
}

async function refresh() {
    if (!owner || writing || loading) return;
    loading = true;
    const request = ++revision;
    const [{ data, error }, received] = await Promise.all([
        database().rpc('emprein_connections'),
        document.getElementById('incomingCount') ? database().rpc('emprein_received_interests') : null
    ]);
    if (request !== revision) return;
    loading = false;
    const message = error ? 'No se pudieron actualizar las conexiones. Reintentando…' : '';
    const nextError = received?.error ? 'No pudimos cargar los intereses recibidos. Revisá la migración de Les interesás.' : '';
    const nextIncoming = (received?.data ?? []) as Incoming[];
    const changed = incomingError !== nextError || JSON.stringify(nextIncoming) !== JSON.stringify(incoming)
        || status !== message || (!error && JSON.stringify(data) !== JSON.stringify(rows));
    incoming = nextIncoming;
    incomingError = nextError;
    status = message;
    if (!error) rows = data as Connection[];
    if (changed) emit();
    if (!error) notify();
}

export function connectionState(id: string) {
    const row = rows.find(item => item.id === id);
    return row ? (row.matched_at ? 'matched' : 'pending') : null;
}

export async function setInterest(id: string, interested: boolean, accepting = false) {
    if (!owner || writing) return false;
    const request = ++revision;
    writing = true;
    loading = false;
    emit();
    const { data, error } = accepting
        ? await database().rpc('emprein_accept_interest', { peer: id })
        : await database().rpc('emprein_interest', { peer: id, interested });
    if (request !== revision) return false;
    writing = false;
    emit();
    if (error) {
        showToast('No se guardó el cambio', 'Volvé a intentarlo en unos segundos.');
        return false;
    }
    if (data === 'publish') {
        showToast('Publicá tu perfil', 'Para recibir interés de otras personas, activá tu perfil en Descubrir.', {
            label: 'Mi perfil', onClick: () => { location.href = PAGES_DIR + 'perfil.html#proTitle'; }
        });
        return false;
    }
    if (accepting && (data === 'withdrawn' || data === 'unavailable')) {
        showToast('Interés no disponible', 'Esta solicitud ya no está disponible.');
        void refresh();
        return false;
    }
    if (data === 'unavailable') {
        showToast('Perfil no disponible', 'Esta persona dejó de aparecer en Descubrir.');
        return true;
    }
    if (accepting && data === 'matched') {
        incoming = incoming.filter(row => row.id !== id);
        emit();
        await refresh();
        return request + 1 === revision;
    }
    if (data === 'pending') showToast('Interés enviado', 'Si también le interesás, se va a crear un match.');
    if (data === 'removed') {
        showToast(connectionState(id) === 'matched' ? 'Match eliminado' : 'Interés retirado', 'El historial de mensajes se conserva.');
        rows = rows.filter(row => row.id !== id);
        emit();
    }
    void refresh();
    return true;
}

export function startConnections() {
    Object.assign(window, { empreinConnections: { setInterest, showPhoto, renderProfessional } });
    const hint = document.querySelector<HTMLElement>('.swipe-hint');
    if (hint) {
        const note = document.createElement('p');
        note.className = 'swipe-hint interest-privacy';
        note.textContent = 'Al marcar «Me interesa» en un perfil real, esa persona podrá verlo en Matches.';
        hint.after(note);
    }
    window.addEventListener('emprein:identity', event => {
        if (owner) {
            const toast = document.getElementById('toast');
            toast?.classList.remove('show');
            toast?.querySelector('.toast-action')?.remove();
        }
        owner = (event as CustomEvent<string | null>).detail;
        revision++;
        rows = [];
        incoming = [];
        incomingError = '';
        loading = writing = false;
        lastNotice = '';
        status = owner ? 'Cargando conexiones…' : '';
        emit();
        if (owner) void refresh();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
    window.addEventListener('pageshow', e => { if (e.persisted) void refresh(); });
    window.setInterval(() => { if (!document.hidden) void refresh(); }, 15000);
}
