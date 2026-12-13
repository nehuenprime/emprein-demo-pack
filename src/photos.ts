import { database, element } from './supabase';
import './photos.css';

const bucket = () => database().storage.from('emprein-avatars');
const path = (id: string) => id + '/avatar.jpg';
const cache = new Map<string, Promise<string | null>>();
let owner: string | null = null;

// Solo la foto propia se conserva al navegar entre documentos de la misma pestaña.
const sessionKey = 'emprein:own-photo:v1';
function clearSaved() {
    try { sessionStorage.removeItem(sessionKey); } catch { /* almacenamiento bloqueado */ }
}

function savedPhoto(id: string): string | null {
    try {
        const entry = JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null');
        if (entry?.id === id && entry.expires > Date.now() &&
            typeof entry.url === 'string' && entry.url.startsWith('data:image/jpeg;base64,')) return entry.url;
    } catch { /* sin caché */ }
    clearSaved();
    return null;
}

function rememberPhoto(id: string, blob: Blob, request: Promise<string | null>) {
    if (id !== owner || cache.get(id) !== request) return;
    const reader = new FileReader();
    reader.onload = () => {
        if (id !== owner || cache.get(id) !== request) return;
        try {
            sessionStorage.setItem(sessionKey, JSON.stringify({
                id, url: reader.result, expires: Date.now() + 5 * 60_000
            }));
        } catch { /* si no hay espacio se usa la caché en memoria */ }
    };
    reader.readAsDataURL(blob);
}

function forget(id: string) {
    cache.get(id)?.then(url => { if (url?.startsWith('blob:')) URL.revokeObjectURL(url); });
    cache.delete(id);
}

async function read(id: string): Promise<Blob | null> {
    const listing = await bucket().list(id, { limit: 1 });
    if (listing.error) throw listing.error;
    if (!listing.data.some(item => item.name === 'avatar.jpg')) return null;
    const { data, error } = await bucket().download(path(id), {}, { cache: 'no-store' });
    if (error) throw error;
    return data;
}

function photo(id: string) {
    let request = cache.get(id);
    if (!request) {
        const pending: Promise<string | null> = read(id).then(blob => {
            if (!blob) return null;
            rememberPhoto(id, blob, pending);
            return URL.createObjectURL(blob);
        }).catch(() => {
            if (cache.get(id) === pending) {
                cache.delete(id);
                if (id === owner && document.getElementById('photoStatus'))
                    element('photoStatus').textContent = 'No se pudo cargar la foto. Volvé a intentar más tarde.';
            }
            return null;
        });
        request = pending;
        cache.set(id, request);
    }
    return request;
}

export function showPhoto(node: HTMLElement, id: string | undefined, initials: string) {
    node.textContent = initials;
    node.dataset.photoId = id ?? '';
    node.classList.toggle('photo-host', Boolean(id));
    if (!id) return;
    const request = photo(id);
    request.then(url => {
        if (node.dataset.photoId !== id || cache.get(id) !== request) return;
        if (node.id === 'accountAvatar') {
            element('photoRemove').hidden = !url;
            element('photoChoose').textContent = url ? 'Cambiar foto' : 'Subir foto';
        }
        if (!url) return;
        const img = new Image();
        img.alt = '';
        img.onerror = () => img.remove();
        img.src = url;
        node.querySelector("img")?.remove();
        node.append(img);
    });
}

function renderSelf(id: string) {
    for (const node of document.querySelectorAll<HTMLElement>('#accountAvatar,#mobileProfileLabel,#sidebarProfileAvatar'))
        showPhoto(node, id, node.textContent ?? '');
}

export function startPhotos() {
    window.addEventListener('emprein:identity', event => {
        owner = (event as CustomEvent<string | null>).detail;
        for (const id of cache.keys()) forget(id);
        if (owner) {
            const saved = savedPhoto(owner);
            if (saved) cache.set(owner, Promise.resolve(saved));
        } else clearSaved();
        for (const node of document.querySelectorAll<HTMLElement>('[data-photo-id]')) {
            node.querySelector('img')?.remove();
            node.dataset.photoId = '';
            node.classList.remove('photo-host');
        }
    });
    if (document.getElementById('photoDialog')) {
        window.addEventListener('emprein:render-photo', event => renderSelf((event as CustomEvent<string>).detail));
        setupEditor();
    }
    // El primer evento llega al identificar la sesión, antes de pedir el perfil.
    window.addEventListener('emprein:account', event => {
        if (owner && (!document.getElementById('photoDialog') || !(event as CustomEvent).detail))
            renderSelf(owner);
    });
}

function setupEditor() {
    const input = element<HTMLInputElement>('photoFile');
    const choose = element<HTMLButtonElement>('photoChoose');
    const remove = element<HTMLButtonElement>('photoRemove');
    const dialog = element<HTMLDialogElement>('photoDialog');
    const canvas = element<HTMLCanvasElement>('photoCrop');
    const ctx = canvas.getContext('2d')!;
    const zoom = element<HTMLInputElement>('photoZoom');
    const save = element<HTMLButtonElement>('photoSave');
    const cancel = element<HTMLButtonElement>('photoCancel');
    const status = element('photoStatus');
    const error = element('photoError');
    let image: ImageBitmap | null = null;
    let x = 0, y = 0;
    let drag: { x: number; y: number } | null = null;
    let revision = 0;

    function busy(value: boolean) {
        choose.disabled = remove.disabled = save.disabled = cancel.disabled = zoom.disabled = value;
    }
    function reset() {
        image?.close();
        image = drag = null;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        error.textContent = '';
        dialog.close();
    }
    window.addEventListener('emprein:identity', () => {
        revision++;
        save.textContent = 'Guardar foto';
        reset();
        busy(false);
        status.textContent = '';
        remove.hidden = true;
        choose.textContent = 'Subir foto';
    });

    function draw() {
        if (!image) return;
        const size = canvas.width;
        const scale = size / Math.min(image.width, image.height) * zoom.valueAsNumber;
        const w = image.width * scale, h = image.height * scale;
        const clamp = (offset: number, length: number) => {
            const limit = (length - size) / 2;
            return Math.min(limit, Math.max(-limit, offset));
        };
        x = clamp(x, w);
        y = clamp(y, h);
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, size, size);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, (size - w) / 2 + x, (size - h) / 2 + y, w, h);
    }
    zoom.oninput = draw;
    canvas.onpointerdown = e => {
        if (!e.isPrimary || save.disabled) return;
        canvas.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, y: e.clientY };
    };
    canvas.onpointermove = e => {
        if (!drag || !canvas.hasPointerCapture(e.pointerId) || save.disabled) return;
        const ratio = canvas.width / canvas.clientWidth;
        x += (e.clientX - drag.x) * ratio;
        y += (e.clientY - drag.y) * ratio;
        drag = { x: e.clientX, y: e.clientY };
        draw();
    };
    canvas.onlostpointercapture = () => { drag = null; };
    canvas.onkeydown = e => {
        if (save.disabled || !e.key.startsWith('Arrow')) return;
        e.preventDefault();
        x += e.key === 'ArrowLeft' ? -10 : e.key === 'ArrowRight' ? 10 : 0;
        y += e.key === 'ArrowUp' ? -10 : e.key === 'ArrowDown' ? 10 : 0;
        draw();
    };
    cancel.onclick = reset;
    dialog.oncancel = e => { e.preventDefault(); if (!save.disabled) reset(); };
    choose.onclick = () => input.click();
    input.onchange = async () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file || !owner) return;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 ** 2) {
            status.textContent = 'Elegí un JPG, PNG o WebP de hasta 10 MB.';
            return;
        }
        const current = revision;
        busy(true);
        status.textContent = '';
        try {
            const bitmap = await createImageBitmap(file);
            if (current !== revision) { bitmap.close(); return; }
            image = bitmap;
            x = y = 0;
            zoom.value = '1';
            draw();
            dialog.showModal();
            canvas.focus();
        } catch {
            if (current === revision) {
                reset();
                status.textContent = 'No pudimos abrir esa imagen. Probá con otra.';
            }
        } finally {
            if (current === revision) busy(false);
        }
    };

    async function update(deleting: boolean) {
        const id = owner, current = revision;
        if (!id || save.disabled) return;
        if (deleting && !confirm('¿Querés quitar tu foto y volver a las iniciales?')) return;
        busy(true);
        error.textContent = status.textContent = '';
        save.textContent = 'Guardando…';
        try {
            let blob: Blob | null = null;
            if (deleting) {
                const result = await bucket().remove([path(id)]);
                if (result.error || !result.data.length) throw new Error();
            } else {
                blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
                if (current !== revision) return;
                if (!blob) throw new Error();
                const result = await bucket().upload(path(id), blob, { upsert: true, cacheControl: '0' });
                if (result.error) throw result.error;
            }
            if (current !== revision) return;
            forget(id);
            clearSaved();
            const updated = Promise.resolve(blob ? URL.createObjectURL(blob) : null);
            cache.set(id, updated);
            if (blob) rememberPhoto(id, blob, updated);
            renderSelf(id);
            reset();
            status.textContent = deleting ? 'Foto eliminada.' : 'Foto guardada.';
        } catch {
            if (current === revision) (deleting ? status : error).textContent = 'No pudimos actualizar la foto. Volvé a intentar.';
        } finally {
            if (current === revision) {
                busy(false);
                save.textContent = 'Guardar foto';
            }
        }
    }
    save.onclick = () => void update(false);
    remove.onclick = () => void update(true);
}
