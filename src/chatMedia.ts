import { database, element } from './supabase';
import './chatMedia.css';

const maxSize = 3 * 1024 * 1024;
const formats = ['audio/mp4','audio/webm','audio/ogg'];
const mimeOf = (type:string) => type.split(';')[0].toLowerCase();
function base64(blob:Blob) {
    return new Promise<string>((resolve,reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

async function compress(file:File) {
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12*1024*1024)
        throw Error('Elegí un JPG, PNG o WebP de hasta 12 MB.');
    const img = new Image();
    img.src = URL.createObjectURL(file);
    try {
        await img.decode();
        const canvas = document.createElement('canvas');
        const ratio = Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
        canvas.width = Math.max(1,Math.round(img.naturalWidth*ratio));
        canvas.height = Math.max(1,Math.round(img.naturalHeight*ratio));
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = 'white';
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        return await new Promise<Blob>((resolve,reject) => canvas.toBlob(
            blob => blob ? resolve(blob) : reject(), 'image/jpeg', 0.82));
    } finally { URL.revokeObjectURL(img.src); }
}

function player(src:string, mime:string) {
    if (mime === 'image/jpeg') {
        const img = new Image();
        img.alt = 'Imagen del chat';
        img.src = src;
        const button = document.createElement('button');
        button.className = 'photo-open';
        button.type = 'button';
        button.title = 'Ampliar imagen';
        button.append(img);
        button.onclick = () => {
            const dialog = document.createElement('dialog');
            dialog.className = 'photo-view';
            const close = document.createElement('button');
            close.textContent = 'Cerrar ×';
            dialog.append(img.cloneNode(),close);
            document.body.append(dialog);
            dialog.onclick = () => dialog.close();
            dialog.onclose = () => dialog.remove();
            dialog.showModal();
        };
        return button;
    }
    const audio = document.createElement('audio');
    audio.controls = true;
    audio.preload = 'metadata';
    audio.src = src;
    audio.onplay = () => document.querySelectorAll('audio').forEach(a => { if (audio !== a) a.pause(); });
    audio.onerror = () => {
        const link = document.createElement('a');
        link.href = src;
        link.download = 'audio.' + mime.split('/')[1];
        link.textContent = 'Descargar audio para reproducirlo';
        audio.replaceWith(link);
    };
    return audio;
}

export function attachment(id:number, mime:string) {
    const button = document.createElement('button');
    button.className = 'fetch-file';
    button.type = 'button';
    button.textContent = mime === 'image/jpeg' ? '▧ Ver imagen' : '▶ Escuchar audio';
    button.onclick = async () => {
        button.disabled = true;
        button.textContent = 'Cargando…';
        const {data,error} = await database().rpc('emprein_chat_file',{mid:id});
        if (!button.isConnected) return;
        if (error || !data || !['image/jpeg',...formats].includes(mime)) {
            button.textContent = 'No disponible · Reintentar';
            button.disabled = false;
            return;
        }
        button.replaceWith(player('data:'+mime+';base64,'+data.replace(/\s/g,''),mime));
    };
    return button;
}

export function setupMedia() {
    const form = element('realChatForm');
    const input = element<HTMLTextAreaElement>('realMessageInput');
    const send = element<HTMLButtonElement>('realSend');
    const status = element('realMessageStatus');
    const tools = document.createElement('div');
    tools.className = 'chat-media';
    tools.innerHTML = `
      <input hidden type="file" accept="image/jpeg,image/png,image/webp">
      <button type="button" class="chat-icon-button" title="Adjuntar imagen" aria-label="Adjuntar imagen"><span class="material-symbols-outlined" aria-hidden="true">image</span></button>
      <button type="button" class="chat-icon-button" title="Grabar nota de voz" aria-label="Grabar nota de voz"><span class="material-symbols-outlined" aria-hidden="true">mic</span></button>
      <div class="media-draft"></div>
      <button type="button" hidden>Descartar</button>`;
    form.before(tools);
    const file = tools.querySelector('input')!;
    const [photo,mic,cancel] = tools.querySelectorAll('button');
    const preview = tools.querySelector<HTMLElement>('.media-draft')!;
    input.rows = 1;
    send.before(photo, mic);
    function recording(active:boolean) {
        const label = active ? 'Detener grabación' : 'Grabar nota de voz';
        mic.title = label;
        mic.setAttribute('aria-label', label);
        mic.classList.toggle('recording', active);
        mic.querySelector('span')!.textContent = active ? 'stop' : 'mic';
    }
    let draft:Blob|null = null;
    let recorder:MediaRecorder|null = null;
    let timer:number|undefined;
    let version = 0;
    let busy = false;
    let processing = false;
    let previewUrl = '';
    function sync() {
        send.disabled = busy || processing;
        input.required = !draft;
        photo.hidden = !!draft || processing;
        mic.hidden = !!draft || (processing && !recorder);
        cancel.hidden = busy || (!draft && !processing);
        tools.hidden = !draft && !processing;
        photo.disabled = mic.disabled = busy;
    }
    sync();
    function reset() {
        version++;
        window.clearInterval(timer);
        if (recorder && recorder.state !== 'inactive') recorder.stop();
        recorder?.stream.getTracks().forEach(t => t.stop());
        recorder = null;
        draft = null;
        busy = processing = false;
        preview.replaceChildren();
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = '';
        recording(false);
        status.textContent = '';
        sync();
    }
    function ready(blob:Blob) {
        reset();
        if (!blob.size || blob.size>maxSize) {
            status.textContent = 'El archivo está vacío o supera los 3 MB. Probá con uno más chico.';
            return;
        }
        draft = blob;
        previewUrl = URL.createObjectURL(blob);
        preview.append(player(previewUrl,mimeOf(blob.type)));
        sync();
    }
    cancel.onclick = reset;
    form.addEventListener('paste', event => {
        const image = event.clipboardData?.files[0];
        if (!image?.type.startsWith('image/') || busy || processing || draft) return;
        event.preventDefault();
        void prepare(image);
    });
    photo.onclick = () => file.click();
    file.onchange = () => {
        const chosen = file.files?.[0];
        file.value = '';
        if (chosen) void prepare(chosen);
    };
    async function prepare(chosen:File) {
        if (busy || processing || draft) return;
        const ticket = ++version;
        processing = true;
        sync();
        status.textContent = 'Preparando imagen…';
        try {
            const blob = await compress(chosen);
            if (ticket === version) ready(blob);
        } catch (error) {
            if (ticket !== version) return;
            reset();
            status.textContent = error instanceof Error && error.message.startsWith('Elegí') ? error.message : 'No se pudo procesar esa imagen.';
        }
    };
    mic.onclick = async () => {
        if (recorder) {
            if (recorder.state !== 'inactive') recorder.stop();
            return;
        }
        const mime = typeof MediaRecorder !== 'undefined' && formats.find(t => MediaRecorder.isTypeSupported(t));
        if (!mime || !navigator.mediaDevices?.getUserMedia) {
            status.textContent = 'Para grabar usá un navegador compatible en HTTPS o localhost.';
            return;
        }
        const ticket = ++version;
        processing = true;
        sync();
        status.textContent = 'Esperando permiso del micrófono…';
        let stream:MediaStream|undefined;
        try {
            stream = await navigator.mediaDevices.getUserMedia({audio:true});
            if (ticket !== version) { stream.getTracks().forEach(t => t.stop()); return; }
            const rec = recorder = new MediaRecorder(stream,{mimeType:mime,audioBitsPerSecond:96000});
            const parts:Blob[] = [];
            rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
            rec.onstop = () => {
                rec.stream.getTracks().forEach(t => t.stop());
                if (ticket === version) ready(new Blob(parts,{type:mime}));
            };
            rec.onerror = () => {
                if (ticket === version) { reset(); status.textContent = 'Se interrumpió la grabación.'; }
            };
            rec.start();
            recording(true);
            sync();
            const start = Date.now();
            const tick = () => {
                const sec = Math.floor((Date.now()-start)/1000);
                status.textContent = 'Grabando · '+ Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0')+' / 2:00';
                if (sec>=120 && rec.state !== 'inactive') rec.stop();
            };
            tick();
            timer = window.setInterval(tick,250);
        } catch {
            stream?.getTracks().forEach(t => t.stop());
            if (ticket !== version) return;
            reset();
            status.textContent = 'No pudimos grabar. Revisá el permiso del micrófono.';
        }
    };
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && recorder?.state === 'recording') recorder.stop();
        else if (document.hidden && processing && !recorder) reset();
    });
    window.addEventListener('pagehide',reset);
    return {reset, lock(value:boolean) { busy = value; sync(); },
        get sending() { return busy; },
        get hasDraft() { return !!draft; },
        async send(peer:string,caption:string) {
            const current = version;
            const blob = draft!;
            const content = await base64(blob);
            if (current !== version) throw Error();
            return database().rpc('emprein_send_file',{peer,caption,mime:mimeOf(blob.type),content});
        }};
}
