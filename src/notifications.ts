import type { RealtimeChannel } from '@supabase/supabase-js';
import { database, supabase } from './supabase';
import './notifications.css';

type Notice = {
    token: string; actor: string; name: string; kind: 'message' | 'interest' | 'match';
    occurred_at: string; unread: boolean; message_id: string | null;
};
const descriptions = {
    interest: 'marcó «Me interesa» en tu perfil.',
    match: 'y vos hicieron match. Abrí el chat.',
    message: 'te envió un mensaje.'
};
const icons = {
    interest: 'M20.4 5.6a5.5 5.5 0 0 0-7.8 0l-.6.6-.6-.6a5.5 5.5 0 0 0-7.8 7.8L12 21l8.4-7.6a5.5 5.5 0 0 0 0-7.8Z',
    match: 'M4 12l5 5L20 6M2 17l3 3m8 0 9-10',
    message: 'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-6 4V6a2 2 0 0 1 2-2ZM7 9h10M7 13h6',
    bell: 'M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8ZM10 20a2.3 2.3 0 0 0 4 0M12 2v1'
};
function icon(key: keyof typeof icons) {
    return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[key] + '"/></svg>';
}
function age(iso: string) {
    const time = new Date(iso);
    const minutes = Math.max(0, Math.floor((Date.now() - time.getTime()) / 60000));
    if (minutes < 1) return 'Ahora';
    if (minutes < 60) return 'Hace ' + minutes + ' min';
    if (minutes < 1440) return 'Hace ' + Math.floor(minutes / 60) + ' h';
    return time.toLocaleDateString('es-AR', { day:'numeric', month:'short', year:'numeric' });
}

export function startNotifications() {
    if (!supabase) return;
    const host = document.createElement('div');
    host.id = 'activityBell';
    host.hidden = true;
    host.setAttribute('data-no-pageswipe', '');
    host.setAttribute('data-no-i18n', '');
    host.innerHTML = `
        <button class="bell-trigger" aria-controls="noticePanel" aria-expanded="false" aria-label="Notificaciones">
            ${icon('bell')}<span class="bell-count" hidden></span>
        </button>
        <section id="noticePanel" aria-labelledby="noticeTitle" hidden>
            <header><h2 id="noticeTitle">Notificaciones</h2><button class="bell-close" aria-label="Cerrar notificaciones">×</button></header>
            <div class="bell-tools">
                <button class="bell-filter" aria-pressed="false">Sin leer</button>
                <button class="bell-read">Marcar todas como leídas</button>
            </div>
            <p class="bell-status" role="status"></p>
            <div class="bell-list"></div>
        </section>`;
    document.body.append(host);
    const trigger = host.querySelector<HTMLButtonElement>('.bell-trigger')!;
    const panel = host.querySelector<HTMLElement>('#noticePanel')!;
    const count = host.querySelector<HTMLElement>('.bell-count')!;
    const status = host.querySelector<HTMLElement>('.bell-status')!;
    const list = host.querySelector<HTMLElement>('.bell-list')!;
    const filter = host.querySelector<HTMLButtonElement>('.bell-filter')!;
    const all = host.querySelector<HTMLButtonElement>('.bell-read')!;
    let owner: string | null = null;
    let channel: RealtimeChannel | null = null;
    let items: Notice[] = [];
    let unreadOnly = false;
    let error = '';
    let revision = 0;
    let busy = false;
    let loading = false;
    let repeat = false;
    let visibleMessage: string | null = null;

    function render() {
        const pending = items.filter(item => item.unread);
        const senders = pending.filter(item => item.kind === 'message').map(item => item.actor);
        window.dispatchEvent(new CustomEvent('emprein:unread-chats', {detail: senders}));
        count.textContent = pending.length > 99 ? '99+' : String(pending.length);
        count.hidden = !pending.length;
        trigger.setAttribute('aria-label', 'Notificaciones, ' + pending.length + ' sin leer');
        if (panel.hidden) return;
        all.disabled = !pending.length || busy;
        filter.setAttribute('aria-pressed', String(unreadOnly));
        const rows = unreadOnly ? pending : items;
        status.textContent = error || (rows.length ? '' : loading ? 'Cargando…' :
            unreadOnly ? 'Estás al día. No quedan avisos sin leer.' : 'Acá vas a ver tus mensajes, intereses y matches nuevos.');
        const focused = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.token : '';
        list.replaceChildren(...rows.map(item => {
            const row = document.createElement('button');
            row.className = 'bell-row ' + item.kind + (item.unread ? ' unread' : '');
            row.dataset.token = item.token;
            row.innerHTML = '<span class="bell-icon">' + icon(item.kind) + '</span><span><strong></strong><span></span><time></time></span>';
            row.querySelector('strong')!.textContent = item.name;
            row.querySelector('strong + span')!.textContent = ' ' + descriptions[item.kind];
            const when = row.querySelector('time')!;
            when.dateTime = item.occurred_at;
            when.textContent = age(item.occurred_at) + (item.unread ? ' · Sin leer' : '');
            row.onclick = async () => {
                if (busy || !owner) return;
                const current = owner;
                if (item.unread) await mark([item.token]);
                if (owner !== current) return;
                const base = new URL(document.querySelector<HTMLAnchorElement>('#sidebarProfileName')!.href);
                const target = new URL(item.kind === 'interest' ? 'matches.html' : 'mensajes.html', base);
                if (item.kind === 'interest') target.searchParams.set('vista','recibidos');
                else target.searchParams.set('persona', item.actor);
                location.assign(target.href);
            };
            return row;
        }));
        if (focused) Array.from(list.querySelectorAll('button')).find(el => el.dataset.token === focused)?.focus({preventScroll:true});
    }

    async function mark(tokens: string[]) {
        if (!owner || busy || !tokens.length) return;
        const id = owner;
        if (loading) { revision++; loading = false; repeat = true; }
        busy = true;
        all.disabled = true;
        const result = await database().rpc('emprein_read_notifications', {tokens});
        if (owner !== id) return;
        busy = false;
        error = result.error ? 'No se pudo guardar la lectura. Volvé a intentar.' : '';
        if (!result.error) {
            const seen = new Set(tokens);
            for (const item of items) if (seen.has(item.token)) item.unread = false;
        }
        render();
        if (repeat && !loading) void refresh();
    }

    function markVisible() {
        if (document.hidden || !visibleMessage || busy) return;
        const item = items.find(n => n.unread && n.message_id === visibleMessage);
        if (item) void mark([item.token]);
    }

    async function refresh() {
        if (!owner || document.hidden) return;
        if (busy || loading) { repeat = true; return; }
        const request = ++revision;
        repeat = false;
        loading = true;
        const result = await database().rpc('emprein_notification_feed');
        if (request !== revision) return;
        loading = false;
        if (busy) { repeat = true; return; }
        error = result.error ? 'No pudimos cargar las notificaciones. Reintentando…' : '';
        if (!result.error) items = result.data as Notice[];
        render();
        if (!result.error) markVisible();
        if (repeat) void refresh();
    }

    function open(value: boolean) {
        panel.hidden = !value;
        trigger.setAttribute('aria-expanded', String(value));
        if (value) {
            void refresh();
            render();
            list.scrollTop = 0;
        }
    }
    trigger.onclick = () => open(Boolean(panel.hidden));
    host.querySelector<HTMLButtonElement>('.bell-close')!.onclick = () => { open(false); trigger.focus(); };
    filter.onclick = () => { unreadOnly = !unreadOnly; render(); list.scrollTop = 0; };
    all.onclick = () => void mark(items.filter(n => n.unread).map(n => n.token));
    document.addEventListener('pointerdown', e => { if (!panel.hidden && !host.contains(e.target as Node)) open(false); });
    document.addEventListener('keydown', e => {
        if (!panel.hidden && e.key === 'Escape') { open(false); trigger.focus(); }
    });
    window.addEventListener('emprein:visible-message', e => {
        visibleMessage = (e as CustomEvent<string | null>).detail;
        markVisible();
    });
    window.addEventListener('emprein:identity', e => {
        const id = (e as CustomEvent<string | null>).detail;
        owner = id;
        revision++;
        busy = loading = repeat = unreadOnly = false;
        visibleMessage = null;
        items = [];
        error = '';
        list.replaceChildren();
        open(false);
        host.hidden = !id;
        render();
        if (channel) void database().removeChannel(channel);
        channel = null;
        if (!id) return;
        void refresh();
        channel = database().channel('notifications-' + id)
            .on('postgres_changes', {event:'INSERT',schema:'public',table:'emprein_notifications',filter:'recipient=eq.' + id}, () => void refresh())
            .on('postgres_changes', {event:'UPDATE',schema:'public',table:'emprein_notifications',filter:'recipient=eq.' + id}, () => void refresh())
            .on('postgres_changes', {event:'UPDATE',schema:'public',table:'emprein_messages',filter:'recipient_id=eq.' + id}, () => void refresh())
            .subscribe(state => { if (state === 'SUBSCRIBED') void refresh(); });
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
    window.addEventListener('pageshow', e => { if (e.persisted) void refresh(); });
    window.setInterval(() => void refresh(), 20000);
}
