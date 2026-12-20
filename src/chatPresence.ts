import { database } from './supabase';

export function startPresence() {
    const panel = document.getElementById('inboxControls');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'presence-toggle';
    toggle.title = 'Compartí tu actividad y el aviso de escritura con quienes ya les escribiste';
    panel?.prepend(toggle);
    let owner: string | null = null;
    let enabled = false;
    let version = 0;
    let lastTyping = 0;
    async function pulse(show?: boolean, writing?: string) {
        if (!owner || (document.hidden && show === undefined)) return;
        const ticket = ++version;
        if (show !== undefined) toggle.disabled = true;
        const { data, error } = await database().rpc('emprein_activity', { show_online:show, writing });
        if (ticket !== version) return;
        toggle.disabled = false;
        if (error) {
            toggle.textContent = 'Estado no disponible · Reintentar';
            toggle.onclick = () => void pulse();
            return;
        }
        enabled = data === true;
        toggle.setAttribute('aria-pressed', String(enabled));
        toggle.textContent = enabled ? '● En línea · Ocultar actividad' : '○ Invisible · Mostrar actividad';
        toggle.onclick = () => {
            if (enabled || confirm('¿Mostrar «En línea» y «Escribiendo…» a las personas a las que ya les escribiste?')) void pulse(!enabled);
        };
    }
    window.addEventListener('emprein:identity', e => {
        owner = (e as CustomEvent<string|null>).detail;
        version++;
        enabled = false;
        toggle.disabled = true;
        toggle.textContent = 'Consultando actividad…';
        toggle.removeAttribute('aria-pressed');
        void pulse();
    });
    window.setInterval(() => { if (!toggle.disabled) void pulse(); }, 20000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) void pulse(); });
    return (peer:string) => {
        if (!enabled || toggle.disabled || Date.now()-lastTyping < 2500) return;
        lastTyping = Date.now();
        void pulse(undefined, peer);
    };
}
