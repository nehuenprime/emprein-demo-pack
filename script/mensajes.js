"use strict";

const searchChat = value => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
let demoUnreadOnly = false;
function demoFilter(unread) {
    demoUnreadOnly = unread;
    $("#demoUnread").setAttribute("aria-pressed", String(unread));
    $("#demoAll").setAttribute("aria-pressed", String(!unread));
    renderConversations();
}
$("#demoAll").onclick = () => demoFilter(false);
$("#demoUnread").onclick = () => demoFilter(true);
$("#demoBack").onclick = () => {
    const last = currentChat;
    closeChat();
    renderConversations();
    Array.from($$("#conversationList button")).find(b => b.dataset.chat === last)?.focus();
};
function demoDay(date) {
    const day = new Date(date);
    const today = new Date();
    if (day.toDateString() === today.toDateString()) return "Hoy";
    today.setDate(today.getDate()-1);
    return day.toDateString() === today.toDateString() ? "Ayer" : day.toLocaleDateString("es-AR",{day:"numeric",month:"short",year:"numeric"});
}
function renderConversations() {
    const list = $("#conversationList");
    const q = searchChat($("#conversationSearch").value.trim());

    const entries = Object.entries(conversations)
        .filter(([name, c]) => byName(name) && c.messages.length)
        .filter(([name,c]) => (!demoUnreadOnly || c.unread) && searchChat(name+" "+byName(name).role).includes(q))
        .sort((a, b) => (!!b[1].pinned - !!a[1].pinned) ||
            new Date(b[1].messages.at(-1).date) - new Date(a[1].messages.at(-1).date));

    if (!entries.length) {
        list.innerHTML = `
            <div class="empty-state compact">
                <span class="material-symbols-outlined">chat_bubble</span>
                <p>${q ? "Sin resultados." : demoUnreadOnly ? "Estás al día." : "Contactá a un perfil de prueba desde Descubrir."}</p>
            </div>`;
    } else {
        list.innerHTML = entries.map(([name, c]) => {
            const last = c.messages.at(-1);
            return `
            <button class="conversation-item${name === currentChat ? " active" : ""}" data-chat="${escapeHtml(name)}">
                <div class="conversation-avatar">${escapeHtml(byName(name).initials)}</div>
                <div class="conversation-info">
                    <strong>${escapeHtml(name)}</strong>
                    <em>${escapeHtml(byName(name).role)}</em>
                    <span>${last.from === "me" ? t("Vos:") + " " : ""}${escapeHtml(last.audio ? "🎤 " + t("Mensaje de voz") + (last.duration ? " (" + formatDuration(last.duration) + ")" : "") : last.text)}</span>
                </div>
                ${c.pinned ? '<span class="material-symbols-outlined pin-mark" title="Destacada">star</span>' : ""}
                ${c.unread ? `<span class="unread-badge">${c.unread}</span>` : ""}
            </button>`;
        }).join("");
    }

    if (currentChat && conversations[currentChat]) renderChatMessages();
}

function openChat(name) {
    const p = byName(name);
    if (!p || !conversations[name]) return;
    stopRecording(true); // si había una grabación en curso en otro chat, se descarta
    currentChat = name;
    $("#demoInbox").classList.add("view-chat");
    if (conversations[name].unread) { delete conversations[name].unread; saveConversations(); } // leído

    $("#emptyChat").hidden = true;
    $("#chatContent").hidden = false;
    $("#chatAvatar").textContent = p.initials;
    $("#chatName").textContent = p.name;
    $("#chatRole").textContent = p.role;

    renderConversations();
    scrollChatToBottom();
    // En celulares/tablets no se enfoca solo: abriría el teclado sin que toques el campo
    if (!isMobile() && !matchMedia("(pointer: coarse)").matches) $("#chatMessageInput").focus();
}

const REACTIONS = ["👍", "❤️", "😂", "😮", "🙏"];
const TYPING_HTML = `
        <div class="typing-row" role="status" aria-label="Escribiendo...">
            <div class="message-bubble received typing"><span></span><span></span><span></span></div>
        </div>`;
let lastRenderKey = "";

function renderChatMessages() {
    updateChatHeader();

    // Si no cambiaron los mensajes ni las reacciones, no se vuelve a dibujar el chat:
    // así un audio que se está reproduciendo no se corta.
    const key = currentChat + "|" + (conversations[currentChat].replyAt ? "typing|" : "") +
        conversations[currentChat].messages.map(m => m.id + (m.reaction || "")).join(",");
    if (key === lastRenderKey) return;
    lastRenderKey = key;

    const box = $("#chatMessages");
    const openId = box.querySelector(".message-row.show-actions")?.dataset.id;
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;

    box.innerHTML = conversations[currentChat].messages.map((m,i,all) => `
        ${!i || new Date(m.date).toDateString() !== new Date(all[i-1].date).toDateString() ? '<div class="chat-day">'+demoDay(m.date)+'</div>' : ''}
        <div class="message-row ${m.from === "me" ? "sent" : "received"}${m.id === openId ? " show-actions" : ""}" data-id="${escapeHtml(m.id)}">
            <div class="message-actions">
                ${REACTIONS.map(e => `<button type="button" data-react="${e}" class="${m.reaction === e ? "on" : ""}" aria-label="Reaccionar con ${e}">${e}</button>`).join("")}
                <button type="button" data-delete aria-label="Eliminar mensaje" title="Eliminar mensaje">
                    <span class="material-symbols-outlined">delete</span>
                </button>
            </div>
            <div class="message-bubble ${m.from === "me" ? "sent" : "received"}">
                ${m.subject ? `<strong>${escapeHtml(m.subject)}</strong>` : ""}
                ${m.audio
                    ? `<audio controls preload="metadata" src="${escapeHtml(m.audio)}"></audio>`
                    : escapeHtml(m.text)}
                <small>${m.audio && m.duration ? formatDuration(m.duration) + " · " : ""}${formatTime(m.date)}</small>
            </div>
            ${m.reaction ? `<button type="button" class="message-reaction" data-react="${m.reaction}" title="Quitar reacción">${m.reaction}</button>` : ""}
        </div>`).join("") + (conversations[currentChat].replyAt ? TYPING_HTML : "");

    if (nearBottom) scrollChatToBottom();
}

function scrollChatToBottom() {
    const box = $("#chatMessages");
    box.scrollTop = box.scrollHeight;
}

function closeChat() {
    stopRecording(true);
    currentChat = null;
    $("#demoInbox").classList.remove("view-chat");
    $("#chatMessages").replaceChildren();
    lastRenderKey = "";
    $("#chatContent").hidden = true;
    $("#emptyChat").hidden = false;
}

// Tocar la misma reacción otra vez la quita
function reactToMessage(id, emoji) {
    const msg = conversations[currentChat]?.messages.find(m => m.id === id);
    if (!msg) return;
    if (msg.reaction === emoji) delete msg.reaction;
    else msg.reaction = emoji;
    saveConversations();
    renderConversations();
}

const byDate = (a, b) => new Date(a.date) - new Date(b.date);

// Se puede borrar cualquier mensaje, tanto los tuyos como los de la otra persona.
// Se borra al instante y el toast ofrece "Deshacer" durante unos segundos.
function deleteMessage(id) {
    const name = currentChat;
    const convo = conversations[name];
    const index = convo?.messages.findIndex(m => m.id === id);
    if (!convo || index < 0) return;

    const [removed] = convo.messages.splice(index, 1);
    const convoRemoved = !convo.messages.length;
    if (convoRemoved) {
        delete conversations[name];
        closeChat();
    }
    saveConversations();
    renderConversations();

    showToast("Mensaje eliminado", "El mensaje fue borrado de la conversación.", {
        label: "Deshacer",
        onClick: () => {
            if (!conversations[name]) conversations[name] = convo;
            conversations[name].messages.push(removed);
            conversations[name].messages.sort(byDate);
            saveConversations();
            renderConversations();
            if (convoRemoved && !currentChat) openChat(name);
        }
    });
}

$("#chatMessages").addEventListener("click", e => {
    const row = e.target.closest(".message-row");
    if (!row) return;

    // Tocar el reproductor de audio no debe abrir/cerrar las acciones del mensaje
    if (e.target.closest("audio")) return;

    const react = e.target.closest("[data-react]");
    if (react) {
        row.classList.remove("show-actions");
        reactToMessage(row.dataset.id, react.dataset.react);
        return;
    }
    if (e.target.closest("[data-delete]")) {
        row.classList.remove("show-actions");
        deleteMessage(row.dataset.id);
        return;
    }

    // En pantallas táctiles, tocar el mensaje muestra u oculta las acciones
    const wasOpen = row.classList.contains("show-actions");
    $$(".message-row.show-actions").forEach(r => r.classList.remove("show-actions"));
    if (!wasOpen) row.classList.add("show-actions");
});

document.addEventListener("click", e => {
    if (!e.target.closest(".message-row")) $$(".message-row.show-actions").forEach(r => r.classList.remove("show-actions"));
});

$("#conversationList").addEventListener("click", e => {
    const item = e.target.closest("[data-chat]");
    if (item) openChat(item.dataset.chat);
});
$("#conversationSearch").addEventListener("input", renderConversations);

$("#chatForm").addEventListener("submit", e => {
    e.preventDefault();
    if (recorder) { stopRecording(false); return; } // si está grabando, el botón enviar manda el audio

    const input = $("#chatMessageInput");
    const text = input.value.trim();
    if (!text || !currentChat) return;
    addMessage(currentChat, "me", text);
    scrollChatToBottom();
    input.value = "";
    input.style.height = "";
});

// Enter envía, Shift+Enter hace salto de línea; el textarea crece solo
$("#chatMessageInput").addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        $("#chatForm").requestSubmit();
    }
});
$("#chatMessageInput").addEventListener("input", e => {
    e.target.style.height = "auto";
    e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
});


/* =========================
    MENSAJES DE VOZ
========================= */
const MAX_AUDIO_SECONDS = 60;
let recorder = null, recStream = null, recChunks = [], recStart = 0, recTimer = null, recCancelled = false, recChat = null;
let recAudioCtx = null, recRaf = 0, recPeak = 0, recWarned = false;

// Medidor de volumen: muestra si el micrófono realmente está captando sonido
function startLevelMeter(stream) {
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        recAudioCtx = new AudioCtx();
        recAudioCtx.resume?.();
        const analyser = recAudioCtx.createAnalyser();
        analyser.fftSize = 512;
        recAudioCtx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        recPeak = 0;
        const bar = $("#recordingLevel");
        const tick = () => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (const v of data) { const d = (v - 128) / 128; sum += d * d; }
            const level = Math.sqrt(sum / data.length); // 0 (silencio) a 1
            recPeak = Math.max(recPeak, level);
            bar.style.width = Math.min(100, level * 400) + "%";
            recRaf = requestAnimationFrame(tick);
        };
        tick();
    } catch { /* sin medidor: la grabación funciona igual */ }
}

function stopLevelMeter() {
    cancelAnimationFrame(recRaf);
    recAudioCtx?.close().catch(() => {});
    recAudioCtx = null;
    const bar = $("#recordingLevel");
    if (bar) bar.style.width = "0";
}

function formatDuration(s) {
    return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}

function setRecordingUI(on) {
    $("#recordingBar").hidden = !on;
    $("#chatMessageInput").hidden = on;
    $("#micButton").hidden = on;
}

async function startRecording() {
    if (recorder || !currentChat) return;
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
        showToast("Audio no disponible", "Tu navegador no permite grabar audio.");
        return;
    }
    try {
        recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
        showToast("Micrófono bloqueado", "Permití el acceso al micrófono para grabar.");
        return;
    }

    recChat = currentChat;
    recChunks = [];
    recCancelled = false;
    recorder = new MediaRecorder(recStream, { audioBitsPerSecond: 24000 }); // liviano: ~180 KB por minuto
    recorder.ondataavailable = e => { if (e.data.size) recChunks.push(e.data); };
    recorder.onstop = finishRecording;
    recorder.start();

    recStart = Date.now();
    $("#recordingTime").textContent = "0:00";
    setRecordingUI(true);
    recWarned = false;
    startLevelMeter(recStream);
    recTimer = setInterval(() => {
        const secs = (Date.now() - recStart) / 1000;
        $("#recordingTime").textContent = formatDuration(secs);
        // Si después de 2 segundos no entró nada de sonido, avisamos (micrófono mudo o equivocado)
        if (secs > 2 && !recWarned && recAudioCtx && recPeak < 0.003) {
            recWarned = true;
            showToast("No se escucha nada", "Revisá que tu micrófono esté activado y sea el correcto.");
        }
        if (secs >= MAX_AUDIO_SECONDS) stopRecording(false);
    }, 250);
}

function stopRecording(cancel) {
    if (!recorder) return;
    recCancelled = cancel;
    clearInterval(recTimer);
    if (recorder.state !== "inactive") recorder.stop();
}

function finishRecording() {
    stopLevelMeter();
    const mime = (recorder.mimeType || recChunks[0]?.type || "audio/webm").split(";")[0];
    const seconds = Math.round((Date.now() - recStart) / 1000);
    const chat = recChat;
    recStream.getTracks().forEach(track => track.stop()); // apaga el micrófono
    recorder = recStream = null;
    setRecordingUI(false);

    if (recCancelled || seconds < 1) return;

    const reader = new FileReader();
    reader.onload = () => {
        // "data:audio/webm;codecs=opus;base64,..." -> "data:audio/webm;base64,..." (más compatible)
        const dataUrl = reader.result.replace(/^data:([^;,]+)[^,]*,/, "data:$1;base64,");
        addMessage(chat, "me", "", "", { audio: dataUrl, duration: seconds });
        if (currentChat === chat) scrollChatToBottom();
    };
    reader.readAsDataURL(new Blob(recChunks, { type: mime }));
}

$("#micButton").addEventListener("click", startRecording);
$("#cancelRecordButton").addEventListener("click", () => stopRecording(true));


renderConversations();
const requestedChat = new URLSearchParams(location.search).get("chat");
if (requestedChat && conversations[requestedChat]) openChat(requestedChat);

/* =========================
    DESTACAR / ELIMINAR CHAT
========================= */
function updateChatHeader() {
    const pinned = !!conversations[currentChat]?.pinned;
    const button = $("#pinChatButton");
    button.classList.toggle("on", pinned);
    button.setAttribute("aria-pressed", pinned);
    button.title = t(pinned ? "Quitar de destacadas" : "Destacar conversación");
    button.querySelector(".chat-action__label").textContent = pinned ? "Destacada" : "Destacar";
}

// Las conversaciones destacadas se muestran primero en la lista
function togglePinChat() {
    const convo = conversations[currentChat];
    if (!convo) return;
    if (convo.pinned) delete convo.pinned;
    else convo.pinned = true;
    saveConversations();
    renderConversations();
    showToast(convo.pinned ? "Conversación destacada" : "Destacado quitado",
        convo.pinned ? `${currentChat} aparece primero en tu lista.` : `${currentChat} volvió a su lugar.`);
}

function deleteChat() {
    if (!conversations[currentChat]) return;
    const name = currentChat;
    const backup = conversations[name];
    delete backup.replyAt; // se cancela la respuesta pendiente

    delete conversations[name];
    closeChat();
    saveConversations();
    renderConversations();

    showToast("Conversación eliminada", `Se borró el chat con ${name}.`, {
        label: "Deshacer",
        onClick: () => {
            const current = conversations[name];
            if (current) { // si mientras tanto se escribió de nuevo, se unen los mensajes
                current.messages = [...backup.messages, ...current.messages].sort(byDate);
                if (backup.pinned) current.pinned = true;
            } else {
                conversations[name] = backup;
            }
            saveConversations();
            renderConversations();
        }
    });
}

$("#pinChatButton").addEventListener("click", togglePinChat);
$("#deleteChatButton").addEventListener("click", deleteChat);

$("#realTab").addEventListener("click", () => {
    stopRecording(true);
    $("#chatMessages").querySelectorAll("audio").forEach(a => a.pause());
});
