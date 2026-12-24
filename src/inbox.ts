import { setupMedia, attachment } from './chatMedia';
import { startPresence } from './chatPresence';
import { showPhoto } from './photos';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { database, element, setupMessage, supabase } from './supabase';

type Contact = { id: string; name: string; role: string };
type Preview = Contact & { body: string };
type Message = { id: number; sender_id: string; body: string; created_at: string; media_type:string|null; deleted_at:string|null };
const contactPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const pageSize = 50;
const clock = new Intl.DateTimeFormat('es-AR', { hour:'2-digit',minute:'2-digit',hourCycle:'h23' });

export function startInbox() {
    const typing = startPresence();
    if (!document.getElementById('realInbox')) return;
    const inbox = element('realInbox');
    const demo = element('demoInbox');
    const demoTab = element<HTMLButtonElement>('demoTab');
    const realTab = element<HTMLButtonElement>('realTab');
    const status = element('inboxStatus');
    const authLink = element<HTMLAnchorElement>('inboxAuthLink');
    const controls = element('inboxControls');
    const personName = element<HTMLInputElement>('personName');
    const results = element('personResults');
    const contactStatus = element('contactStatus');
    const morePeople = element<HTMLButtonElement>('morePeople');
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
    const layout = element('realLayout');
    const dialog = element<HTMLDialogElement>('newContact');
    const search = element<HTMLInputElement>('realSearch');
    const presence = controls.querySelector('.presence-toggle');
    if (presence) element('activitySlot').append(presence);
    let searchTimer: number | undefined;
    let searchVersion = 0;
    const pageLength = 10;
    function resetResults() {
        window.clearTimeout(searchTimer);
        searchVersion++;
        results.replaceChildren();
        results.scrollTop = 0;
        morePeople.hidden = true;
        contactStatus.textContent = 'Escribí al menos dos letras para buscar.';
    }
    function scheduleSearch() {
        resetResults();
        const term = personName.value.replace(/[,\s]+/g,' ').trim();
        if (term.length < 2) return;
        contactStatus.textContent = 'Buscando personas…';
        searchTimer = window.setTimeout(() => void searchPeople(term),250);
    }
    async function searchPeople(term:string) {
        if (!ownId || !dialog.open) return;
        const request = ++searchVersion;
        const offset = results.childElementCount;
        morePeople.disabled = true;
        contactStatus.textContent = 'Buscando personas…';
        const {data,error} = await database().rpc('emprein_chat_people',{search_name:term,skip_rows:offset});
        if (request !== searchVersion || !dialog.open) return;
        morePeople.disabled = false;
        morePeople.onclick = () => void searchPeople(term);
        if (error) {
            contactStatus.textContent = error.code === 'PGRST202'
                ? 'Falta activar el buscador en Supabase.' : 'No se pudo completar la búsqueda.';
            morePeople.hidden = false;
            morePeople.textContent = 'Reintentar';
            return;
        }
        const rows = data as (Contact & {location:string})[];
        const previous = results.lastElementChild;
        for (const person of rows.slice(0,pageLength)) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'conversation-item';
            const info = document.createElement('div');
            info.className = 'conversation-info';
            const name = document.createElement('strong');
            name.textContent = person.name;
            const details = document.createElement('span');
            details.textContent = [person.role,person.location].filter(Boolean).join(' · ') || 'Perfil de Emprein';
            info.append(name,details);
            button.append(avatar(person),info);
            button.onclick = () => {
                contactRequest++;
                search.value = '';
                filter(false);
                openChat(person);
                if (!matchMedia('(pointer: coarse)').matches) input.focus();
            };
            results.append(button);
        }
        if (previous && previous.nextElementSibling) (previous.nextElementSibling as HTMLElement).focus();
        morePeople.hidden = rows.length <= pageLength;
        morePeople.textContent = 'Ver más';
        contactStatus.textContent = results.childElementCount ? 'Elegí a quién escribirle.' : 'Sin coincidencias. Probá con otra parte del nombre.';
    }
    personName.oninput = scheduleSearch;
    personName.onkeydown = event => {
        if (event.key === 'ArrowDown' || event.key === 'Enter') {
            event.preventDefault();
            results.querySelector('button')?.focus();
        }
    };
    element('startContact').onclick = () => {
        contactRequest++;
        personName.value = '';
        resetResults();
        dialog.showModal();
        personName.focus();
    };
    element('closeContact').onclick = () => dialog.close();
    dialog.onclose = () => {
        personName.value = '';
        resetResults();
    };
    element('realBack').onclick = () => {
        const previous = selected?.id;
        revision++;
        clearMedia();
        selected = null;
        messages.clear();
        observer?.disconnect();
        reportVisible(null);
        messagesBox.replaceChildren();
        chat.hidden = true;
        empty.hidden = false;
        layout.classList.remove('view-chat');
        list.querySelector('.active')?.classList.remove('active');
        const last = list.querySelector<HTMLButtonElement>('button[data-peer="'+previous+'"]');
        (last && !last.hidden ? last : search).focus();
    };
    input.addEventListener('input', () => {
        input.style.height = 'auto';
        input.style.height = Math.min(112,input.scrollHeight+2)+'px';
    });
    let refreshing = false;
    let pending = false;

    const media = setupMedia();
    const state = document.createElement('span');
    state.id = 'peerState';
    element('realChatRole').after(state);
    let stateRequest = 0;
    async function checkStatus() {
        if (!selected || inbox.hidden || document.hidden) return;
        const ticket = ++stateRequest;
        const {data,error} = await database().rpc('emprein_peer_status',{peer:selected.id});
        if (ticket !== stateRequest) return;
        state.classList.toggle('online', Boolean(data));
        state.textContent = error ? 'Estado no disponible' : data === 'typing' ? 'Escribiendo…' : data === 'online' ? '● En línea' : 'Sin actividad visible';
    }
    window.setInterval(checkStatus, 3500);
    input.addEventListener('input', () => { if (selected && input.value.trim()) typing(selected.id); });
    function clearMedia(keepSending = false) {
        if (!keepSending || !media.sending) media.reset();
        stateRequest++;
        state.textContent = '';
        document.querySelector<HTMLDialogElement>('dialog.photo-view')?.close();
        messagesBox.querySelectorAll('audio').forEach(a => a.pause());
    }

    function showMode(real: boolean) {
        if (!real) clearMedia(true);

        demo.hidden = real;
        inbox.hidden = !real;
        demoTab.setAttribute('aria-pressed', String(!real));
        realTab.setAttribute('aria-pressed', String(real));
        if (real) { void checkStatus(); void refresh(); }
    }

    function avatar(contact: Contact) {
        const node = document.createElement('span');
        node.className = 'peer-avatar';
        showPhoto(node, contact.id, contact.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase());
        return node;
    }

    let unreadChats = new Set<string>();
    let unreadOnly = false;
    let lastList = '';
    const normalize = (s:string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const noResults = document.createElement('p');
    noResults.className = 'list-empty';
    function filter(value:boolean) {
        unreadOnly = value;
        element('realAll').setAttribute('aria-pressed',String(!value));
        element('realUnread').setAttribute('aria-pressed',String(value));
        updateChatMarkers();
    }
    search.oninput = () => updateChatMarkers();
    element('realAll').onclick = () => filter(false);
    element('realUnread').onclick = () => filter(true);
    function updateChatMarkers() {
        let total = 0;
        const q = normalize(search.value.trim());
        list.querySelectorAll<HTMLButtonElement>('button[data-peer]').forEach(button => {
            const marker = button.querySelector<HTMLElement>('.unread-badge')!;
            marker.hidden = !unreadChats.has(button.dataset.peer!);
            button.classList.toggle('has-unread', !marker.hidden);
            button.hidden = (unreadOnly && marker.hidden) || !button.dataset.search!.includes(q);
            if (!button.hidden) total++;
        });
        noResults.hidden = total>0;
        noResults.textContent = q ? 'Sin resultados para tu búsqueda.' : unreadOnly ? 'Estás al día.' : 'Usá Nuevo chat para empezar una conversación.';
    }
    window.addEventListener('emprein:unread-chats', event => {
        unreadChats = new Set((event as CustomEvent<string[]>).detail);
        updateChatMarkers();
    });

    function renderInbox(rows: Preview[]) {
        const signature = JSON.stringify([selected?.id,rows]);
        if (signature === lastList) return;
        lastList = signature;
        const focus = list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.peer : null;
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
            const role = document.createElement('em');
            role.textContent = contact.role;
            info.append(name,role,body);
            button.dataset.search = normalize(contact.name+' '+contact.role);
            button.dataset.peer = contact.id;
            const marker = document.createElement('span');
            marker.className = 'unread-badge';
            marker.textContent = 'Sin leer';
            button.append(avatar(contact), info, marker);
            button.addEventListener('click', () => {
                contactRequest++;
                openChat(contact);
            });
            return button;
        });
        list.replaceChildren(...buttons,noResults);
        updateChatMarkers();
        if (focus) buttons.find(b=>b.dataset.peer===focus)?.focus({preventScroll:true});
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
        const nodes:HTMLElement[] = [];
        let lastDay = '';
        const today = new Date();
        const yesterday = new Date();
        yesterday.setDate(today.getDate()-1);
        for (const message of [...messages.values()].sort((a,b)=>a.id-b.id)) {
            const date = new Date(message.created_at);
            if (lastDay !== date.toDateString()) {
                lastDay = date.toDateString();
                const label = document.createElement('div');
                label.className = 'chat-day';
                label.textContent = lastDay === today.toDateString() ? 'Hoy' : lastDay === yesterday.toDateString()
                    ? 'Ayer' : date.toLocaleDateString('es-AR',{day:'numeric',month:'short',year:'numeric'});
                nodes.push(label);
            }
            const direction = message.sender_id === ownId ? 'sent' : 'received';
            const existing = messagesBox.querySelector<HTMLElement>('[data-mid="'+message.id+'"]');
            if (existing && existing.dataset.removed === (message.deleted_at || '')) { nodes.push(existing); continue; }
            existing?.querySelector('audio')?.pause();
            if (existing) document.querySelector<HTMLDialogElement>('dialog.photo-view')?.close();
            const row = document.createElement('div');
            row.dataset.mid = String(message.id);
            row.dataset.removed = message.deleted_at || '';
            row.className = 'message-row ' + direction;
            if (direction === 'received' && !message.deleted_at) row.dataset.received = String(message.id);
            const bubble = document.createElement('div');
            bubble.className = 'message-bubble ' + direction;
            const time = document.createElement('small');
            time.title = new Date(message.created_at).toLocaleString('es-AR');
            time.textContent = clock.format(new Date(message.created_at));
            if (message.deleted_at) bubble.classList.add('removed');
            else if (message.media_type) bubble.append(attachment(message.id,message.media_type));
            if (!message.deleted_at && direction === 'sent') {
                const remove = document.createElement('button');
                remove.type = 'button';
                remove.title = 'Eliminar para ambos';
                remove.setAttribute('aria-label','Eliminar mensaje para ambos');
                remove.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/></svg>';
                remove.onclick = async () => {
                    if (!confirm('¿Eliminar este mensaje para ambos? No se puede deshacer.')) return;
                    const current = revision;
                    remove.disabled = true;
                    const {error} = await database().rpc('emprein_remove_message',{mid:message.id});
                    if (current !== revision) return;
                    if (error) {
                        remove.disabled = false;
                        messageStatus.textContent = 'No se pudo eliminar. Volvé a intentar.';
                        return;
                    }
                    markDeleted(message.id);
                    void refresh();
                };
                time.append(remove);
            }
            bubble.append(document.createTextNode(message.body), time);
            row.append(bubble);
            nodes.push(row);
        }
        observer?.disconnect();
        reportVisible(null);
        // Conservar el reproductor en curso al recibir nuevos mensajes.
        const keep = new Set(nodes);
        for (const old of [...messagesBox.children]) if (!keep.has(old as HTMLElement)) old.remove();
        nodes.forEach((node,i) => {
            const at = messagesBox.children[i];
            if (node !== at) messagesBox.insertBefore(node,at || null);
        });
        const latest = nodes.filter(row => row.dataset.received).at(-1);
        if (latest) observer?.observe(latest);
        if (keepPosition) messagesBox.scrollTop = previousTop + messagesBox.scrollHeight - previousHeight;
        else if (atBottom) messagesBox.scrollTop = messagesBox.scrollHeight;
    }

    function markDeleted(id:number) {
        const msg = messages.get(id);
        if (msg && !msg.deleted_at) {
            messages.set(id,{...msg,body:'Mensaje eliminado',media_type:null,deleted_at:new Date().toISOString()});
            renderMessages(false);
        }
    }

    async function readMessages(id: string, peer: string, before?: number) {
        let query = database().from('emprein_messages').select('id,sender_id,body,created_at,media_type,deleted_at')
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
                const previous = messages.get(message.id);
                if (previous?.deleted_at && !message.deleted_at) continue;
                if (!previous || previous.deleted_at !== message.deleted_at) updated = true;
                messages.set(message.id, message);
            }
            if (firstLoad) older.hidden = rows.length < pageSize;
            if (updated) renderMessages(false);
            messagesBox.classList.toggle('no-history',!messages.size);
            if (firstLoad && !chat.hidden && !inbox.hidden) {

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
        clearMedia();
        selected = contact;
        lastList = '';
        void checkStatus();
        if (dialog.open) dialog.close();
        layout.classList.add('view-chat');
        messagesBox.classList.remove('no-history');
        list.querySelectorAll<HTMLElement>('button[data-peer]').forEach(b=>b.classList.toggle('active',b.dataset.peer===contact.id));
        input.style.height = '';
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

    // Los accesos de Matches, Descubrir y los avisos mantienen el destinatario.
    async function findContact(id: string) {
        if (!ownId || !contactPattern.test(id) || id === ownId) return;
        const request = ++contactRequest;
        const {data,error} = await database().rpc('emprein_contact',{contact_id:id}).maybeSingle();
        if (request !== contactRequest) return;
        if (error || !data) {
            status.textContent = 'No pudimos abrir esta conversación.';
            return;
        }
        openChat(data as Contact);
    }

    demoTab.addEventListener('click', () => showMode(false));
    realTab.addEventListener('click', () => showMode(true));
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
        if (!ownId || !selected || (!body && !media.hasDraft) || send.disabled) return;
        const current = revision;
        media.lock(true);
        messageStatus.textContent = 'Enviando…';
        try {
            const { error } = media.hasDraft ? await media.send(selected.id,body)
                : await database().from('emprein_messages')
                .insert({ recipient_id: selected.id, body });
            if (error) throw error;
            if (current !== revision) return;
            media.reset();
            if (input.value.trim() === body) { input.value = ''; input.style.height = ''; }
            messageStatus.textContent = 'Mensaje enviado.';
            messagesBox.scrollTop = messagesBox.scrollHeight;
            void refresh();
        } catch {
            if (current === revision) messageStatus.textContent = 'No pudimos confirmar el envío. Revisá la conversación antes de reintentar.';
        } finally {
            if (current === revision) media.lock(false);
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
        clearMedia();
        selected = null;
        messages.clear();
        observer?.disconnect();
        reportVisible(null);
        messagesBox.replaceChildren();
        list.replaceChildren();
        lastList = '';
        search.value = '';
        filter(false);
        layout.classList.remove('view-chat');
        if (dialog.open) dialog.close();
        input.value = '';
        personName.value = '';
        resetResults();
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
        channel = supabase.channel('emprein-inbox-' + ownId)
            .on('postgres_changes', {
                event: '*', schema: 'public', table: 'emprein_messages', filter: 'recipient_id=eq.' + ownId
            }, change => {
                if (change.eventType === 'UPDATE' && change.new.deleted_at) markDeleted(Number(change.new.id));
                void refresh();
            })
            .on('postgres_changes', {
                event: '*', schema: 'public', table: 'emprein_messages', filter: 'sender_id=eq.' + ownId
            }, change => {
                if (change.eventType === 'UPDATE' && change.new.deleted_at) markDeleted(Number(change.new.id));
                void refresh();
            })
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
    async function resume() {
        if (document.hidden || !ownId || inbox.hidden) return;
        void refresh();
        if (!selected) return;
        void checkStatus();
        // Una eliminación pudo ocurrir sin conexión, incluso en páginas anteriores.
        const current = revision;
        const ids = [...messages.keys()].sort((a,b) => b-a).slice(pageSize);
        while (ids.length && current === revision) {
            const { data } = await database().from('emprein_messages').select('id')
                .in('id',ids.splice(0,pageSize)).not('deleted_at','is',null);
            if (current !== revision) return;
            for (const row of data || []) markDeleted(row.id);
        }
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void resume(); });
    window.addEventListener('online', () => void resume());
}
