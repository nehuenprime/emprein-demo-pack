import { createClient } from '@supabase/supabase-js';

const url: string | undefined = import.meta.env.VITE_SUPABASE_URL?.trim();
const key: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const setupMessage = 'Configurá Supabase para habilitar las cuentas y los mensajes reales.';
export const supabase = url && key && /^https?:\/\//.test(url) &&
    !url.includes('TU_PROYECTO') && key !== 'TU_CLAVE_PUBLICABLE'
    ? createClient(url, key, { auth: { flowType: 'pkce' } })
    : null;

export function database() {
    if (!supabase) throw new Error(setupMessage);
    return supabase;
}

export const callbackUrl = () => {
    const url = new URL(document.querySelector<HTMLAnchorElement>('#sidebarProfileName')!.href);
    return url.href;
};

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
    const node = document.getElementById(id);
    if (!node) throw new Error('Falta el elemento ' + id);
    return node as T;
}
