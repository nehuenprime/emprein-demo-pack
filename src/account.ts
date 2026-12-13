import type { Session, User } from '@supabase/supabase-js';
import { callbackUrl, database, supabase } from './supabase';

type Profile = { name: string; role: string; idea: string };
export type Account = Profile & { id: string; email: string };
let currentUser: User | null = null;
let change = 0;
let activeId: string | null = null;

// El nombre guardado solo sirve para la presentación, nunca para autenticar.
const nameKey = 'emprein:sidebar-name:v1';
function sidebarName(id: string | null, fullName?: string) {
    const link = document.getElementById('sidebarProfileName');
    if (!link) return;
    let name = fullName?.trim().split(/\s+/)[0];
    try {
        if (!id) sessionStorage.removeItem(nameKey);
        else if (name) sessionStorage.setItem(nameKey, JSON.stringify({ id, name }));
        else {
            const saved = JSON.parse(sessionStorage.getItem(nameKey) ?? 'null');
            if (saved?.id === id && typeof saved.name === 'string') name = saved.name;
            else sessionStorage.removeItem(nameKey);
        }
    } catch { /* Sin almacenamiento se espera el nombre del servidor. */ }
    const label = name || (id ? '' : 'Mi perfil');
    link.textContent = label;
    link.toggleAttribute('data-ready', Boolean(label));
    if (link.parentElement) link.parentElement.dataset.name = label;
}

function publish(account: Account | null) {
    if (account) sidebarName(account.id, account.name);
    window.dispatchEvent(new CustomEvent('emprein:account', { detail: account }));
}

async function loadAccount(user: User) {
    const { data, error } = await database().from('emprein_profiles')
        .select('name, role, idea').eq('id', user.id).single();
    if (error) throw error;
    return { ...data, id: user.id, email: user.email ?? '' } as Account;
}

async function syncSession(session: Session | null) {
    const revision = ++change;
    currentUser = session?.user ?? null;
    const nextId = currentUser?.id ?? null;
    if (!nextId || activeId !== nextId) sidebarName(nextId);
    if (activeId !== nextId) {
        activeId = nextId;
        window.dispatchEvent(new CustomEvent('emprein:identity', { detail: nextId }));
        publish(null);
    }
    if (!currentUser) return;
    try {
        const account = await loadAccount(currentUser);
        if (revision === change) publish(account);
    } catch {
        if (revision === change) {
            if (!document.getElementById('sidebarProfileName')?.textContent) sidebarName(null);
            window.dispatchEvent(new Event('emprein:profile-error'));
        }
    }
}

export const accountApi = {
    enabled: Boolean(supabase),
    async register(email: string, password: string, profile: Profile) {
        const { data, error } = await database().auth.signUp({
            email, password, options: { data: profile, emailRedirectTo: callbackUrl() }
        });
        if (error) throw error;
        return Boolean(data.session);
    },
    async login(email: string, password: string) {
        const { error } = await database().auth.signInWithPassword({ email, password });
        if (error) throw error;
    },
    async google() {
        const { error } = await database().auth.signInWithOAuth({
            provider: 'google', options: { redirectTo: callbackUrl() }
        });
        if (error) throw error;
    },
    async logout() {
        const { error } = await database().auth.signOut({ scope: 'local' });
        if (error) throw error;
        await syncSession(null);
    },
    async saveProfile(id: string, profile: Profile) {
        const user = currentUser;
        if (user?.id !== id) throw new Error('La cuenta cambió.');
        const { error } = await database().from('emprein_profiles').update(profile).eq('id', user.id);
        if (error) throw error;
        if (currentUser?.id === user.id) {
            change++;
            publish({ ...profile, id: user.id, email: currentUser.email ?? '' });
        }
    },
    async updateCredentials(id: string, email: string, password: string) {
        if (currentUser?.id !== id) throw new Error('La cuenta cambió.');
        const attrs = {
            ...(email !== currentUser?.email ? { email } : {}),
            ...(password ? { password } : {})
        };
        if (!Object.keys(attrs).length) return false;
        const { error } = await database().auth.updateUser(attrs, { emailRedirectTo: callbackUrl() });
        if (error) throw error;
        return Boolean(attrs.email);
    }
};

export function startAccount() {
    if (!supabase) {
        sidebarName(null);
        return;
    }
    supabase.auth.onAuthStateChange((_event, session) => {
        // Las consultas se hacen fuera del callback para no bloquear el cliente de Auth.
        setTimeout(() => void syncSession(session), 0);
    });
}
