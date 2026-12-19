import { showPhoto } from './photos';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { database, element, setupMessage, supabase } from './supabase';

type Contact = { id: string; name: string; role: string };
type Preview = Contact & { body: string };
type Message = { id: number; sender_id: string; body: string; created_at: string };
const contactPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const pageSize = 50;
const clock = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' });

export function startInbox() {
    if (!document.getElementById('realInbox')) return;
    const inbox = element('realInbox');
    const demo = element('demoInbox');
    const demoTab = element<HTMLButtonElement>('demoTab');
    const realTab = element<HTMLButtonElement>('realTab');
    const status = element('inboxStatus');
    const authLink = element<HTMLAnchorElement>('inboxAuthLink');
    const controls = element('inboxControls');
    const contactInput = element<HTMLInputElement>('contactCode');
    const contactForm = element<HTMLFormElement>('contactForm');
    const contactButton = element<HTMLButtonElement>('contactButton');
    const shareButton = element<HTMLButtonElement>('shareContact');
    const shareLink = element<HTMLInputElement>('shareLink');
    const list = element('realConversationList');
    const empty = element('realEmptyChat');
    const chat = element('realChat');
    const messagesBox = element('realChatMessages');
    const messageStatus = element('realMessageStatus');
    const older = element<HTMLButtonElement>('loadOlder');
    const form = element<HTMLFormElement>('realChatForm');
    const input = element<HTMLTextAreaElement>('realMessageInput');
    const send = element<HTMLButtonElement>('realSend');
    const params = new URLSearchParams(location.search);
    let ownId: string | null = null;
    let selected: Contact | null = null;
    let channel: RealtimeChannel | null = null;
    let messages = new Map<number, Message>();
    let revision = 0;
    let contactRequest = 0;
    let revealChat = false;
    let refreshing = false;
    let pending = false;

    function showMode(real: boolean) {
        demo.hidden = real;
        inbox.hidden = !real;
        demoTab.setAttribute('aria-pressed', String(!real));
        realTab.setAttribute('aria-pressed', String(real));
        if (real) void refresh();
    }

    function avatar(contact: Contact) {
        const node = document.createElement('span');
        node.className = 'peer-avatar';
        showPhoto(node, contact.id, contact.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase());
        return node;
    }

    let unreadChats = new Set<string>();
    function updateChatMarkers() {
        list.querySelectorAll<HTMLButtonElement>('button[data-peer]').forEach(button => {
            const marker = button.querySelector<HTMLElement>('.unread-badge')!;
            marker.hidden = !unreadChats.has(button.dataset.peer!);
        });
    }
    window.addEventListener('emprein:unread-chats', event => {
        unreadChats = new Set((event as CustomEvent<string[]>).detail);
        updateChatMarkers();
    });

    function renderInbox(rows: Preview[]) {
        const buttons = rows.map(contact => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'conversation-item' + (contact.id === selected?.id ? ' active' : '');
            const info = document.createElement('div');
            info.className = 'conversation-info';
            const name = document.createElement('strong');
            name.textContent = contact.name;
            const body = document.createElement('span');
            body.textContent = contact.body;
            info.append(name, body);
            button.dataset.peer = contact.id;
            const marker = document.createElement('span');
            marker.className = 'unread-badge';
            marker.textContent = 'Sin leer';
            button.append(avatar(contact), info, marker);
            button.addEventListener('click', () => {
                contactRequest++;
                contactButton.disabled = false;
                openChat(contact);
            });
            return button;
        });
        list.replaceChildren(...buttons);
        updateChatMarkers();
        if (!buttons.length) list.textContent = 'Todavía no hay conversaciones.';
    }

    // Solo dar por visto el aviso si el último mensaje recibido llegó a la pantalla.
    const reportVisible = (id: string | null) =>
        window.dispatchEvent(new CustomEvent('emprein:visible-message', {detail: id}));
    const observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (!messagesBox.contains(entry.target)) continue;
            reportVisible(entry.isIntersecting ? (entry.target as HTMLElement).dataset.received || null : null);
        }
    }, {rootMargin: matchMedia('(max-width: 700px)').matches ? '-60px 0px -80px 0px' : '0px'});

    function renderMessages(keepPosition: boolean) {
        const previousHeight = messagesBox.scrollHeight;
        const previousTop = messagesBox.scrollTop;
        const atBottom = previousHeight - previousTop - messagesBox.clientHeight < 80;
        const nodes = [...messages.values()].sort((a, b) => a.id - b.id).map(message => {
            const direction = message.sender_id === ownId ? 'sent' : 'received';
            const row = document.createElement('div');
            row.className = 'message-row ' + direction;
            if (direction === 'received') row.dataset.received = String(message.id);
            const bubble = document.createElement('div');
            bubble.className = 'message-bubble ' + direction;
            const time = document.createElement('small');
            time.textContent = clock.format(new Date(message.created_at));
            bubble.append(document.createTextNode(message.body), time);
            row.append(bubble);
            return row;
        });
        observer?.disconnect();
        reportVisible(null);
        messagesBox.replaceChildren(...nodes);
        const latest = nodes.filter(row => row.dataset.received).at(-1);
        if (latest) observer?.observe(latest);
        if (keepPosition) messagesBox.scrollTop = previousTop + messagesBox.scrollHeight - previousHeight;
        else if (atBottom) messagesBox.scrollTop = messagesBox.scrollHeight;
    }

    async function readMessages(id: string, peer: string, before?: number) {
        let query = database().from('emprein_messages').select('id,sender_id,body,created_at')
            .or(`and(sender_id.eq.${id},recipient_id.eq.${peer}),and(sender_id.eq.${peer},recipient_id.eq.${id})`)
            .order('id', { ascending: false }).limit(pageSize);
        if (before !== undefined) query = query.lt('id', before);
        const { data, error } = await query;
        if (error) throw error;
        return data as Message[];
    }

    async function refresh() {
        if (!ownId || inbox.hidden) return;
        if (refreshing) { pending = true; return; }
        refreshing = true;
        const id = ownId;
        const peer = selected?.id;
        const current = revision;
        try {
            const [previews, rows] = await Promise.all([
                database().rpc('emprein_inbox'),
                peer ? readMessages(id, peer) : Promise.resolve([])
            ]);
            if (current !== revision) return;
            if (previews.error) throw previews.error;
            renderInbox(previews.data as Preview[]);
            status.textContent = '';
            if (!peer) return;
            // Si se acumularon más mensajes que una página, se recarga la ventana
            // reciente y «Cargar anteriores» permite recuperar el resto en orden.
            if (rows.length === pageSize && messages.size && !rows.some(row => messages.has(row.id))) {
                messages.clear();
            }
            const firstLoad = !messages.size;
            let updated = false;
            for (const message of rows) {
                if (!messages.has(message.id)) updated = true;
                messages.set(message.id, message);
            }
            if (firstLoad) older.hidden = rows.length < pageSize;
            if (updated) renderMessages(false);
            if (revealChat && !chat.hidden && !inbox.hidden) {
                revealChat = false;
                chat.scrollIntoView({block: 'center'});
                messagesBox.scrollTop = messagesBox.scrollHeight;
            }
        } catch {
            if (current === revision) status.textContent = 'No pudimos actualizar los mensajes. Reintentando…';
        } finally {
            refreshing = false;
            if (pending) {
                pending = false;
                void refresh();
            }
        }
    }

    function openChat(contact: Contact) {
        revision++;
        selected = contact;
        revealChat = matchMedia('(max-width: 700px)').matches;
        messages = new Map();
        observer?.disconnect();
        reportVisible(null);
        messagesBox.replaceChildren();
        messageStatus.textContent = '';
        input.value = '';
        send.disabled = false;
        older.hidden = true;
        older.disabled = false;
        empty.hidden = true;
        chat.hidden = false;
        const person = chat.querySelector('.chat-person')!;
        person.querySelector('.peer-avatar')?.remove();
        person.prepend(avatar(contact));
        element('realChatName').textContent = contact.name;
        element('realChatRole').textContent = contact.role;
        void refresh();
    }

    async function findContact(rawCode: string) {
        let code = rawCode.trim();
        if (/^https?:\/\//i.test(code)) {
            try {
                code = new URL(code).searchParams.get('persona') ?? '';
            } catch {
                code = '';
            }
        }
        code = code.toLowerCase();
        if (!ownId || !contactPattern.test(code) || code === ownId) {
            element('contactStatus').textContent = 'Ingresá el enlace o código de otra persona.';
            return;
        }
        const request = ++contactRequest;
        contactButton.disabled = true;
        element('contactStatus').textContent = '';
        try {
            const { data, error } = await database().rpc('emprein_contact', { contact_id: code }).maybeSingle();
            if (request !== contactRequest) return;
            if (error) throw error;
            if (data) openChat(data as Contact);
            else element('contactStatus').textContent = 'No encontramos una cuenta activa con ese código.';
        } catch {
            if (request === contactRequest) element('contactStatus').textContent = 'No pudimos buscar la cuenta. Volvé a intentar.';
        } finally {
            if (request === contactRequest) contactButton.disabled = false;
        }
    }

    demoTab.addEventListener('click', () => showMode(false));
    realTab.addEventListener('click', () => showMode(true));
    contactForm.addEventListener('submit', event => {
        event.preventDefault();
        void findContact(contactInput.value);
    });
    shareButton.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(shareLink.value);
            element('contactStatus').textContent = 'Enlace copiado.';
        } catch {
            shareLink.select();
            element('contactStatus').textContent = 'Copiá el enlace seleccionado.';
        }
    });
    older.addEventListener('click', async () => {
        if (!ownId || !selected || !messages.size || older.disabled) return;
        const current = revision;
        const before = Math.min(...messages.keys());
        older.disabled = true;
        try {
            const rows = await readMessages(ownId, selected.id, before);
            if (current !== revision) return;
            for (const row of rows) messages.set(row.id, row);
            older.hidden = rows.length < pageSize;
            renderMessages(true);
        } catch {
            if (current === revision) messageStatus.textContent = 'No pudimos cargar los mensajes anteriores.';
        } finally {
            if (current === revision) older.disabled = false;
        }
    });
    form.addEventListener('submit', async event => {
        event.preventDefault();
        const body = input.value.trim();
        if (!ownId || !selected || !body || send.disabled) return;
        const current = revision;
        send.disabled = true;
        messageStatus.textContent = 'Enviando…';
        try {
            const { error } = await database().from('emprein_messages')
                .insert({ recipient_id: selected.id, body });
            if (error) throw error;
            if (current !== revision) return;
            if (input.value.trim() === body) input.value = '';
            messageStatus.textContent = 'Mensaje enviado.';
            messagesBox.scrollTop = messagesBox.scrollHeight;
            void refresh();
        } catch {
            if (current === revision) messageStatus.textContent = 'No pudimos confirmar el envío. Revisá la conversación antes de reintentar.';
        } finally {
            if (current === revision) send.disabled = false;
        }
    });
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault();
            form.requestSubmit();
        }
    });

    window.addEventListener('emprein:identity', event => {
        ownId = (event as CustomEvent<string | null>).detail;
        revision++;
        contactRequest++;
        selected = null;
        messages.clear();
        observer?.disconnect();
        reportVisible(null);
        messagesBox.replaceChildren();
        list.replaceChildren();
        input.value = '';
        contactInput.value = '';
        shareLink.value = '';
        contactButton.disabled = false;
        element('contactStatus').textContent = '';
        const person = chat.querySelector('.chat-person')!;
        person.querySelector('.peer-avatar')?.remove();
        element('realChatName').textContent = '';
        element('realChatRole').textContent = '';
        messageStatus.textContent = '';
        chat.hidden = true;
        empty.hidden = false;
        controls.hidden = !ownId;
        authLink.hidden = Boolean(ownId);
        if (channel && supabase) void supabase.removeChannel(channel);
        channel = null;
        if (!ownId || !supabase) {
            status.textContent = 'Iniciá sesión para conversar con otras personas.';
            return;
        }
        status.textContent = 'Cargando conversaciones…';
        const link = new URL(location.pathname, location.origin);
        link.searchParams.set('persona', ownId);
        shareLink.value = link.href;
        channel = supabase.channel('emprein-inbox-' + ownId)
            .on('postgres_changes', {
                event: 'INSERT', schema: 'public', table: 'emprein_messages', filter: 'recipient_id=eq.' + ownId
            }, () => void refresh())
            .on('postgres_changes', {
                event: 'INSERT', schema: 'public', table: 'emprein_messages', filter: 'sender_id=eq.' + ownId
            }, () => void refresh())
            .subscribe(state => { if (state === 'SUBSCRIBED') void refresh(); });
        const contact = params.get('persona');
        if (contact) void findContact(contact);
        if (!params.has('chat') && !params.has('demo')) showMode(true);
        else void refresh();
    });

    status.textContent = supabase ? 'Iniciá sesión para conversar con otras personas.' : setupMessage;
    authLink.hidden = !supabase;
    if (params.has('persona') || params.get('mode') === 'real') {
        if (params.has('persona')) authLink.href = 'perfil.html?persona=' + encodeURIComponent(params.get('persona')!);
        showMode(true);
    } else showMode(false);

    window.setInterval(() => { if (!document.hidden) void refresh(); }, 5000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh(); });
}
