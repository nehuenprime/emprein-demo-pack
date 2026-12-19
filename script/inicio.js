"use strict";
import "../src/interest.css";
import { currentDirectory } from "../src/discovery";
import { acceptsDemo } from "../src/filters";
import { connectionState, setInterest } from "../src/connections";
import { renderProfessional } from "../src/professional";
import { showPhoto } from "../src/photos";

// Una actualización parcial puede conservar el HTML del directorio anterior.
const legacyDirectory = $("#directory");
if (legacyDirectory) {
    const heading = legacyDirectory.nextElementSibling;
    if (heading?.matches("h2")) heading.remove();
    const controls = legacyDirectory.querySelectorAll("#directoryStatus, #directoryMore");
    legacyDirectory.replaceWith(...controls);
}
let typeLabel = $("#profileType");
if (!typeLabel) {
    typeLabel = document.createElement("span");
    typeLabel.id = "profileType";
    typeLabel.className = "profile-type";
    const status = $("#profileCard .card-status");
    const labels = document.createElement("div");
    labels.className = "profile-labels";
    status.before(labels);
    labels.append(typeLabel, status);
}

// Guardamos la persona y no el número: las publicaciones pueden cambiar de lugar.
const baseKey = "emprein:descubrir:tarjeta";
let positionKey = baseKey;
let signature;
const profileKey = person => !person ? null : person.id ? "real:" + person.id : "demo:" + person.name;
function readPosition() {
    try { return sessionStorage.getItem(positionKey); } catch { return null; }
}
function savePosition(key) {
    try {
        if (key) sessionStorage.setItem(positionKey, key);
        else sessionStorage.removeItem(positionKey);
    } catch { /* almacenamiento bloqueado */ }
}
let remembered = readPosition();
let deck = [...profiles];
currentProfile = Math.max(0, deck.findIndex(person => profileKey(person) === remembered));
window.addEventListener("pagehide", () => savePosition(remembered || profileKey(deck[currentProfile])));
window.addEventListener("pageshow", event => {
    if (event.persisted && currentDirectory) {
        signature = undefined;
        rebuild(currentDirectory);
    }
});
window.addEventListener("emprein:listings", ({ detail }) => rebuild(detail));

function rebuild({listings, filters, loading, failed, authenticated}) {
    const previous = profileKey(deck[currentProfile]);
    const nextSignature = JSON.stringify(filters);
    const changed = signature !== nextSignature;
    const {scope, ...terms} = filters;
    const active = scope !== "all" || Object.values(terms).some(Boolean);
    if (changed) {
        if (signature !== undefined) savePosition(remembered || previous);
        positionKey = active ? baseKey + ":filtrada" : baseKey;
        remembered = signature === undefined || !active ? readPosition() : null;
        if (!remembered) savePosition(null);
        signature = nextSignature;
    }
    const examples = profiles.filter(person => acceptsDemo(person, filters));
    const published = listings.map(person => ({
        ...person, initials: initialsOf(person.name),
        skills: person.skills.split(",").map(skill => skill.trim()).filter(Boolean),
        description: person.idea
    }));
    deck = [];
    for (let i = 0; i < Math.max(examples.length, published.length); i++) {
        if (examples[i]) deck.push(examples[i]);
        if (published[i]) deck.push(published[i]);
    }
    const target = remembered || (!changed && previous);
    const index = deck.findIndex(person => profileKey(person) === target);
    const more = $("#directoryMore");
    if (index < 0 && !loading && !failed && remembered?.startsWith("real:") && published.length &&
        remembered.slice(5) > published[published.length - 1].id) {
        queueMicrotask(() => {
            if (remembered === target && !more.hidden && !more.disabled) more.click();
        });
    }
    currentProfile = Math.max(0, index);
    if (previous !== profileKey(deck[currentProfile])) closeModal($("#infoModal"));
    $(".card-wrapper").hidden = $(".profile-counter").hidden = !deck.length;
    document.querySelectorAll(".swipe-hint").forEach(node => node.hidden = !deck.length);
    const empty = $("#peopleEmpty");
    empty.hidden = Boolean(deck.length || loading || failed);
    const guest = !authenticated && scope === "real";
    $("#peopleLogin").hidden = !guest;
    empty.querySelector("h2").textContent = guest ? "Iniciá sesión para ver perfiles reales" : "Sin coincidencias";
    empty.querySelector("p").hidden = guest;
    $("#peopleCount").textContent = loading ? "Buscando…" : failed ? "Resultados incompletos" :
        active && !guest ? deck.length + (more.hidden ? "" : "+") + (deck.length === 1 ? " perfil" : " perfiles") : "";
    renderProfile();
}

let sendingInterest = false;
function updateInterest() {
    const person = deck[currentProfile];
    if (!person) return;
    const state = person.id && connectionState(person.id);
    const like = $("#likeButton");
    const action = state === "matched" ? "Ya hicieron match" : state ? "Interés enviado" : "Me interesa";
    like.hidden = false;
    like.parentElement.classList.toggle("real-actions", Boolean(person.id));
    like.classList.toggle("real-interest", Boolean(person.id));
    like.disabled = Boolean(state) || sendingInterest;
    like.textContent = !person.id ? "✓" : sendingInterest ? "Enviando…" :
        state === "matched" ? "♥ Match" : state ? "✓ Enviado" : "✓ Me interesa";
    like.dataset.tooltip = action;
    like.setAttribute("aria-label", action);
    like.style.opacity = like.disabled ? ".65" : "";
    $("#stampLike").textContent = state ? "Siguiente" : "Me interesa";
    $(".swipe-hint").textContent = sendingInterest ? "Guardando interés…" : state
        ? action + " · Deslizá para seguir viendo perfiles."
        : "Deslizá la tarjeta: ← descarta · → me interesa";
}
window.addEventListener("emprein:connections", updateInterest);
function renderProfile() {
    const p = deck[currentProfile];
    if (!p) return;
    const real = Boolean(p.id);
    typeLabel.textContent = real ? "perfil real" : "perfil de prueba";
    typeLabel.classList.toggle("real", real);
    $(".location").hidden = !p.location;
    $(".badges").hidden = !p.category && !p.stage;
    $(".card-status").hidden = real;
    updateInterest();
    showPhoto($("#profileAvatar"), p.id, p.initials);
    $("#profileName").textContent = p.name;
    $("#profileRole").textContent = p.role;
    $("#profileLocation").textContent = p.location;
    $("#profileCategory").textContent = p.category;
    $("#profileStage").textContent = p.stage;
    const summary = p.idea || p.bio || p.looking_for;
    $(".idea-box").hidden = !summary;
    $(".idea-label").textContent = p.idea ? "IDEA" : p.bio ? "SOBRE MÍ" : "ESTÁ BUSCANDO";
    $("#profileIdea").textContent = summary || "";
    $("#currentProfileNumber").textContent = currentProfile + 1;
    $("#totalProfiles").textContent = deck.length;
    $("#profileSkills").innerHTML = p.skills.map(s => `<span class="skill">${escapeHtml(s)}</span>`).join("");
}

function nextProfile(direction) {
    if (!deck.length || animating) return;
    animating = true;
    const card = $("#profileCard");
    const cls = direction === "left" ? "card-leave-left" : "card-leave-right";
    card.classList.add(cls);

    const next = deck[(currentProfile + 1) % deck.length];
    remembered = profileKey(next);
    savePosition(remembered);
    setTimeout(() => {
        currentProfile = Math.max(0, deck.findIndex(person => profileKey(person) === remembered));
        renderProfile();
        card.classList.remove(cls);
        animating = false;
    }, 240);
}

// rejectProfile y likeProfile devuelven true si la tarjeta avanzó (el swipe lo usa para saber si debe volver a su lugar)
function rejectProfile() {
    if (!deck.length || animating || sendingInterest) return false;
    showToast("Perfil descartado", `Seguimos buscando después de ${deck[currentProfile].name}.`);
    nextProfile("left");
    return true;
}

function likeProfile() {
    if (!deck.length || animating || sendingInterest) return false;
    const p = deck[currentProfile];
    if (!p) return;

    if (p.id) {
        if (connectionState(p.id)) { nextProfile("right"); return true; }
        sendingInterest = true;
        updateInterest();
        setInterest(p.id, true).then(ok => {
            if (ok && deck[currentProfile]?.id === p.id) nextProfile("right");
        }).catch(() => showToast("No se pudo enviar", "Revisá la conexión y volvé a intentar."))
          .finally(() => { sendingInterest = false; updateInterest(); });
        // La tarjeta vuelve a su lugar hasta que Supabase confirme el envío.
        return false;
    }

    if (matches.includes(p.name)) {
        showToast("Ya era un match", `${p.name} ya estaba en tus matches.`);
    } else if (!isPremium() && matches.length >= FREE_MATCH_LIMIT) {
        showToast("Límite alcanzado", `El plan Free permite hasta ${FREE_MATCH_LIMIT} matches. Pasate a Premium.`);
        return false;
    } else {
        matches.push(p.name);
        saveMatches();
        if (settings.match) showToast("¡Nuevo match!", `${p.name} fue agregado a tus matches.`);
    }
    nextProfile("right");
    return true;
}

$("#rejectButton").addEventListener("click", rejectProfile);
$("#likeButton").addEventListener("click", likeProfile);

// Atajos de teclado: ← descartar, → me interesa
document.addEventListener("keydown", e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
    if (typing || $(".modal-overlay.active") || !$("#discover").classList.contains("active")) return;
    if (e.key === "ArrowLeft") rejectProfile();
    if (e.key === "ArrowRight") likeProfile();
});


function openInfoModal() {
    const p = deck[currentProfile];
    if (!p) return;
    $("#modalLookingFor").parentElement.hidden = !p.lookingFor;
    $(".modal-data-grid").hidden = Boolean(p.id);
    showPhoto($("#modalAvatar"), p.id, p.initials);
    $("#modalName").textContent = p.name;
    $("#modalRole").textContent = p.role;
    $("#modalDescription").parentElement.hidden = !p.description;
    $("#modalDescription").textContent = p.description || "";
    const details = $("#proDetails");
    details.hidden = !p.id;
    details.replaceChildren();
    if (p.id) renderProfessional(details, p);
    $("#infoModal .modal").scrollTop = 0;
    $("#modalLookingFor").textContent = p.lookingFor;
    $("#modalCategory").textContent = p.category;
    $("#modalStage").textContent = p.stage;
    $("#modalLocation").textContent = p.location;
    $("#infoModal").classList.add("active");
}

$("#infoButton").addEventListener("click", openInfoModal);
function contactCurrent() {
    const p = deck[currentProfile];
    if (!p) return;
    if (p.id) location.href = "pages/mensajes.html?persona=" + encodeURIComponent(p.id);
    else openContactModal(p);
}
$("#contactButton").addEventListener("click", contactCurrent);
$("#contactFromInfo").addEventListener("click", () => {
    closeModal($("#infoModal"));
    contactCurrent();
});

/* =========================
    SWIPE TIPO TINDER
    Arrastrar la tarjeta: derecha = me interesa, izquierda = descartar.
========================= */
const swipeDistance = () => Math.min(110, swipeCard.clientWidth * .24);   // px que hay que arrastrar para confirmar
const SWIPE_FLICK = 0.5;      // px/ms: un tirón rápido también confirma
const swipeCard = $("#profileCard");
const stampLike = $("#stampLike");
const stampNope = $("#stampNope");
let drag = null;

const clamp01 = n => Math.max(0, Math.min(1, n));

function moveCard(dx) {
    swipeCard.style.transform = `translate3d(${dx}px, 0, 0) rotate(${dx / 18}deg)`;
    stampLike.style.opacity = clamp01(dx / swipeDistance());
    stampNope.style.opacity = clamp01(-dx / swipeDistance());
}

// Los eventos de movimiento pueden llegar más seguido que la pantalla se redibuja:
// se guarda la última posición y se aplica una sola vez por cuadro.
let pendingDx = 0, moveFrame = 0;
function scheduleMove(dx) {
    pendingDx = dx;
    if (moveFrame) return;
    moveFrame = requestAnimationFrame(() => { moveFrame = 0; moveCard(pendingDx); });
}
function cancelScheduledMove() {
    cancelAnimationFrame(moveFrame);
    moveFrame = 0;
}

// Mientras se arrastra se apagan los desenfoques (backdrop-filter) de la barra y el menú,
// que se recalculan en cada cuadro y son lo más pesado en celulares.
function setSwiping(on) {
    clearTimeout(setSwiping.timer);
    if (on) document.body.classList.add("swiping");
    else setSwiping.timer = setTimeout(() => document.body.classList.remove("swiping"), 320);
}

function resetCard() {
    cancelScheduledMove();
    setSwiping(false);
    swipeCard.classList.remove("dragging");
    swipeCard.style.transition = "";   // vuelve con la transición normal del CSS
    swipeCard.style.transform = "";
    swipeCard.style.opacity = "";
    stampLike.style.opacity = "";
    stampNope.style.opacity = "";
}

function commitSwipe(direction) {
    const advanced = direction === "right" ? likeProfile() : rejectProfile();
    if (!advanced) { resetCard(); return; }   // por ejemplo, límite del plan Free: la tarjeta vuelve

    cancelScheduledMove();
    setSwiping(false);
    swipeCard.classList.remove("dragging");
    swipeCard.style.transition = "";
    swipeCard.style.transform = `translateX(${(direction === "right" ? 1 : -1) * Math.max(window.innerWidth, 500)}px) rotate(${direction === "right" ? 25 : -25}deg)`;
    swipeCard.style.opacity = "0";

    // Cuando ya se cargó el siguiente perfil, aparece con un fundido suave
    setTimeout(() => {
        swipeCard.style.transition = "none";
        swipeCard.style.transform = "scale(.96)";
        stampLike.style.opacity = stampNope.style.opacity = "";
        void swipeCard.offsetWidth;
        swipeCard.style.transition = "transform .22s ease, opacity .22s ease";
        swipeCard.style.transform = "";
        swipeCard.style.opacity = "";
        setTimeout(() => { swipeCard.style.transition = ""; }, 240);
    }, 250);
}

swipeCard.addEventListener("pointerdown", e => {
    if (!e.isPrimary || animating || sendingInterest || e.button > 0 || e.target.closest("button, a, input, textarea, select")) return;
    drag = { person: profileKey(deck[currentProfile]), id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, moved: false, lastX: e.clientX, lastT: performance.now(), v: 0 };
});

swipeCard.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;

    if (!drag.moved) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;            // todavía es un toque
        if (Math.abs(dy) > Math.abs(dx)) { drag = null; return; }    // es scroll vertical: se ignora
        drag.moved = true;
        swipeCard.setPointerCapture(e.pointerId);
        swipeCard.style.transition = "none";
        swipeCard.classList.add("dragging");
        setSwiping(true);
    }

    const now = performance.now();
    drag.v = (e.clientX - drag.lastX) / Math.max(1, now - drag.lastT);   // velocidad horizontal
    drag.lastX = e.clientX;
    drag.lastT = now;
    drag.dx = dx;
    scheduleMove(dx);
});

function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    if (d.person !== profileKey(deck[currentProfile])) { resetCard(); return; }
    d.dx = e.clientX - d.x0;

    if (d.dx > swipeDistance() || (d.v > SWIPE_FLICK && d.dx > 30)) commitSwipe("right");
    else if (d.dx < -swipeDistance() || (d.v < -SWIPE_FLICK && d.dx < -30)) commitSwipe("left");
    else resetCard();
}
swipeCard.addEventListener("pointerup", endDrag);
window.addEventListener("pagehide", () => { drag = null; resetCard(); });
swipeCard.addEventListener("pointercancel", e => { if (drag?.id === e.pointerId) { const moved = drag.moved; drag = null; if (moved) resetCard(); } });

if (currentDirectory) rebuild(currentDirectory);
else renderProfile();
