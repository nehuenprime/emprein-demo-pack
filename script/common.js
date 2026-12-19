"use strict";

// index.html está en la raíz; el resto de las páginas en /pages/
const PAGES_DIR = location.pathname.includes("/pages/") ? "" : "pages/";

const profiles = [
    { name: "Lucía Fernández", initials: "LF", role: "UX / Product Designer", location: "Buenos Aires, Argentina", category: "EdTech", stage: "MVP",
        idea: "Una plataforma de aprendizaje accesible que adapta contenido educativo según las necesidades de cada estudiante.",
        description: "Estoy desarrollando una plataforma educativa enfocada en accesibilidad y personalización. La idea es ayudar a estudiantes que tienen diferentes ritmos y formas de aprendizaje usando tecnología, diseño inclusivo y herramientas inteligentes.",
        lookingFor: "Busco un desarrollador frontend o fullstack interesado en EdTech y accesibilidad para construir una primera versión pública del producto.",
        skills: ["UX Research", "Figma", "Product Design", "EdTech"], project: { name: "IncluLearn", visits: 4831, matches: 324 } },
    { name: "Martín López", initials: "ML", role: "Fullstack Developer", location: "Córdoba, Argentina", category: "SaaS", stage: "Prototipo",
        idea: "Software de gestión simple para pequeños negocios que todavía administran ventas, stock y clientes de forma manual.",
        description: "Quiero crear una plataforma SaaS enfocada en comercios chicos que necesitan digitalizarse pero encuentran demasiado complejas las herramientas actuales.",
        lookingFor: "Busco alguien con experiencia en ventas B2B o marketing que pueda ayudar a validar el producto con comercios reales.",
        skills: ["React", "Node.js", "PostgreSQL", "APIs"], project: { name: "PymeOS", visits: 3742, matches: 281 } },
    { name: "Ana Torres", initials: "AT", role: "Inversora Ángel", location: "Montevideo, Uruguay", category: "Investment", stage: "Inversión",
        idea: "Estoy buscando startups tecnológicas latinoamericanas con modelos escalables y equipos fundadores fuertes.",
        description: "Me interesa invertir principalmente en proyectos tecnológicos en etapa temprana. Busco equipos pequeños que ya hayan validado un problema real y tengan una visión clara de crecimiento.",
        lookingFor: "Startups de SaaS, inteligencia artificial, FinTech, logística o sustentabilidad que estén buscando capital inicial.",
        skills: ["Venture Capital", "Finanzas", "Startups", "Strategy"], project: { name: "Latam Seed Circle", visits: 2980, matches: 212 } },
    { name: "Lucas Pereira", initials: "LP", role: "Growth Marketer", location: "Rosario, Argentina", category: "MarTech", stage: "Validación",
        idea: "Una agencia que combina automatización e inteligencia artificial para ejecutar campañas de marketing para pequeñas empresas.",
        description: "El objetivo es reducir el costo operativo de una agencia tradicional automatizando investigación, generación de contenido y análisis de campañas.",
        lookingFor: "Busco un perfil técnico con interés en inteligencia artificial y automatización para desarrollar herramientas internas.",
        skills: ["Marketing", "Growth", "Analytics", "AI"], project: { name: "GrowPilot", visits: 2564, matches: 174 } },
    { name: "Sofía Ramírez", initials: "SR", role: "Data Scientist", location: "Santiago, Chile", category: "HealthTech", stage: "Investigación",
        idea: "Sistema predictivo que permita detectar patrones de riesgo en pacientes y ayudar a clínicas a anticiparse a complicaciones.",
        description: "Estoy investigando cómo aplicar modelos predictivos a información clínica para detectar tendencias y asistir a profesionales de salud en la toma de decisiones.",
        lookingFor: "Busco profesionales del sector salud y desarrolladores backend interesados en participar en una prueba de concepto.",
        skills: ["Python", "Machine Learning", "Data", "HealthTech"], project: { name: "CliniPredict", visits: 2218, matches: 159 } },
    { name: "Tomás Navarro", initials: "TN", role: "Emprendedor", location: "Madrid, España", category: "FinTech", stage: "Pre-seed",
        idea: "Una herramienta financiera para freelancers que automatiza presupuestos, seguimiento de ingresos y objetivos de ahorro.",
        description: "Muchos freelancers mezclan sus finanzas personales y profesionales. Estoy construyendo una herramienta sencilla para visualizar ingresos, gastos, impuestos y objetivos.",
        lookingFor: "Busco diseñador de producto e inversores interesados en soluciones financieras para trabajadores independientes.",
        skills: ["FinTech", "Business", "Sales", "Finance"], project: { name: "Freela", visits: 1988, matches: 143 } }
];

const FREE_MATCH_LIMIT = 5;
const AUTO_REPLIES = [
    "¡Hola! Gracias por escribirme, me encantó tu mensaje. ¿Te parece si coordinamos una llamada?",
    "Qué bueno que nos conectemos. Contame un poco más sobre lo que estás construyendo.",
    "¡Gracias por contactarme! Justo estaba buscando alguien con tu perfil.",
    "Me interesa la propuesta. ¿Tenés disponibilidad esta semana para charlar?"
];

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

const load = (key, fallback) => {
    try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
};
const save = (key, value) => {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage lleno o bloqueado */ }
};

const escapeHtml = str => String(str ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const initialsOf = name =>
    name.trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() || "").join("") || "?";

const byName = name => profiles.find(p => p.name === name);
const isMobile = () => matchMedia("(max-width: 700px)").matches;
const formatTime = iso => new Date(iso).toLocaleTimeString(LOCALES[LANG], { hour: "2-digit", minute: "2-digit" });

let currentProfile = 0;
let animating = false;
let currentChat = null;
let editingProfile = false;

// Migra matches viejos (objetos) a nombres
let matches = load("empreinMatches", []).map(m => typeof m === "string" ? m : m?.name).filter(Boolean);
// Limpia datos viejos o dañados del navegador (conversaciones sin mensajes, mensajes vacíos, etc.)
function sanitizeConversations(raw) {
    const clean = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return clean;
    Object.entries(raw).forEach(([name, c]) => {
        if (!c || !Array.isArray(c.messages)) return;
        c.messages = c.messages.filter(m => m && typeof m === "object" && m.date && !isNaN(new Date(m.date)));
        if (c.messages.length) clean[name] = c;
    });
    return clean;
}
let conversations = sanitizeConversations(load("empreinConversations", {}));
let user = null;
let loggedIn = false;
window.addEventListener("emprein:account", ({ detail }) => {
    const changed = user?.id !== detail?.id;
    user = detail && { ...detail, plan: load("empreinDemoPlan:" + detail.id, "Free") };
    loggedIn = Boolean(user);
    if (changed) editingProfile = false;
    (window.renderAccount || renderSidebarAccount)();
    window.renderPremiumButton?.();
});
const settings = {
    match: true, message: true, email: false, public: true,
    ...load("empreinSettings", {}),
    dark: load("empreinDarkMode", matchMedia("(prefers-color-scheme: dark)").matches)
};

const isPremium = () => loggedIn && user?.plan === "Premium";
const hasConversation = name => (conversations[name]?.messages?.length || 0) > 0;
const saveMatches = () => save("empreinMatches", matches);
const saveConversations = () => { save("empreinConversations", conversations); renderUnreadBadge(); };
const saveDemoPlan = () => save("empreinDemoPlan:" + user.id, user.plan);

// action (opcional): { label, onClick } agrega un botón al toast (por ejemplo "Deshacer")
let toastTimeout;
function showToast(title, message, action) {
    const toast = $("#toast");
    toast.querySelector(".toast-action")?.remove();
    toast.classList.toggle("has-action", !!action);
    $("#toastTitle").textContent = title;
    $("#toastMessage").textContent = message;

    if (action) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "toast-action";
        button.textContent = action.label;
        button.addEventListener("click", () => {
            clearTimeout(toastTimeout);
            toast.classList.remove("show");
            action.onClick();
        });
        toast.appendChild(button);
    }

    toast.classList.add("show");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toast.classList.remove("show"), action ? 6000 : 2800);
}


/* =========================
   COMÚN A TODAS LAS PÁGINAS
========================= */
function applyDarkMode() { document.body.classList.toggle("dark-mode", settings.dark); }

// La campana agrupa los mensajes de cada remitente en un único aviso.
let pendingRealChats = 0;
window.addEventListener("emprein:unread-chats", event => {
    pendingRealChats = new Set(event.detail).size;
    renderUnreadBadge();
});
function renderUnreadBadge() {
    const total = pendingRealChats + Object.values(conversations).filter(c => c.unread > 0).length;
    $$('.sidebar__item a[href$="mensajes.html"], .bottom-nav a[href$="mensajes.html"]').forEach(link => {
        const holder = link.closest(".sidebar__item, .bottom-nav__item");
        if (!holder) return;
        if (total) link.setAttribute("aria-label", "Mensajes, " + total + (total === 1 ? " chat sin leer" : " chats sin leer"));
        else if (holder === link) link.setAttribute("aria-label", "Mensajes");
        else link.removeAttribute("aria-label");
        let badge = holder.querySelector(".unread-badge");
        if (!total) { badge?.remove(); return; }
        if (!badge) {
            badge = document.createElement("span");
            badge.className = "unread-badge";
            badge.setAttribute("aria-hidden", "true");
            holder.appendChild(badge);
        }
        badge.textContent = total > 9 ? "9+" : String(total);
    });
}

// Círculo de perfil de arriba a la derecha (celular): iniciales si hay sesión, icono de persona si no
function renderMobileProfile() {
    const label = $("#mobileProfileLabel");
    if (!label) return;
    const hasUser = loggedIn && !!user?.name;
    label.className = hasUser ? "mobile-profile__initials" : "material-symbols-outlined";
    label.textContent = hasUser ? initialsOf(user.name) : "person";
    label.parentElement.classList.toggle("has-user", hasUser);
}

function renderSidebarAccount() {
    const avatar = $("#sidebarProfileAvatar");
    if (avatar) avatar.textContent = loggedIn ? initialsOf(user.name) : "👤";
    renderMobileProfile();
}

// Los mensajes y respuestas simuladas viven en localStorage, así sobreviven al cambiar de página
// "extra" permite agregar datos al mensaje (por ejemplo { audio, duration } en los mensajes de voz)
function addMessage(name, from, text, subject = "", extra = {}) {
    if (!conversations[name]) conversations[name] = { messages: [] };
    conversations[name].messages.push({ id: newId(), from, text, subject, ...extra, date: new Date().toISOString() });
    if (from === "me") conversations[name].replyAt = Date.now() + 1500 + Math.random() * 1500;
    saveConversations();
    deliverReplies();
    window.renderMatches?.();
    window.renderConversations?.();
}

function deliverReplies() {
    let changed = false;
    Object.entries(conversations).forEach(([name, c]) => {
        if (!c.replyAt) return;
        const wait = c.replyAt - Date.now();
        if (wait > 0) { setTimeout(deliverReplies, wait + 50); return; }
        const reply = t(AUTO_REPLIES[Math.floor(Math.random() * AUTO_REPLIES.length)]);
        c.messages.push({ id: newId(), from: "them", text: reply, subject: "", date: new Date().toISOString() });
        delete c.replyAt;
        if (currentChat !== name) c.unread = (c.unread || 0) + 1; // sin leer hasta abrir ese chat
        changed = true;
        if (settings.message && currentChat !== name) showToast("Mensaje nuevo", `${name} te respondió.`);
    });
    if (changed) {
        saveConversations();
        window.renderConversations?.();
        window.renderMatches?.();
    }
}

const newId = () => "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Los mensajes viejos no tenían id: se lo asignamos para poder borrarlos y reaccionar
function ensureMessageIds() {
    let changed = false;
    Object.values(conversations).forEach(c => c.messages.forEach(m => {
        if (!m.id) { m.id = newId(); changed = true; }
    }));
    if (changed) saveConversations();
}

// Cierra la sesión de verdad (se llama recién después de confirmar)
async function doLogout() {
    try {
        await window.empreinAccount.logout();
        showToast("Sesión cerrada", "Tu cuenta sigue guardada para volver a entrar.");
        window.showAuthTab?.("login");
    } catch {
        showToast("No se pudo cerrar la sesión", "Probá de nuevo.");
    }
}

// "Salir" y "Cerrar sesión" no cierran al instante: primero piden confirmación
function logout(e) {
    e?.preventDefault();
    if (!loggedIn) return;
    openLogoutConfirm();
}

function openLogoutConfirm() {
    let modal = $("#logoutModal");
    if (!modal) {
        modal = document.createElement("div");
        modal.className = "modal-overlay";
        modal.id = "logoutModal";
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.setAttribute("aria-labelledby", "logoutTitle");
        modal.innerHTML = `
            <div class="modal modal--confirm">
                <div class="confirm-icon"><span class="material-symbols-outlined">logout</span></div>
                <h2 class="confirm-title" id="logoutTitle">¿Cerrar sesión?</h2>
                <p class="contact-description">Vas a salir de tu cuenta. Tus datos quedan guardados para volver a entrar cuando quieras.</p>
                <div class="modal-actions">
                    <button type="button" class="secondary-button" id="logoutCancel">Cancelar</button>
                    <button type="button" class="danger-button" id="logoutConfirm">Sí, cerrar sesión</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        modal.addEventListener("click", ev => { if (ev.target === modal) closeModal(modal); });   // tocar afuera cancela
        $("#logoutCancel").addEventListener("click", () => closeModal(modal));
        $("#logoutConfirm").addEventListener("click", () => { closeModal(modal); doLogout(); });
    }
    modal.classList.add("active");
    setTimeout(() => $("#logoutCancel")?.focus(), 50);   // el foco queda en "Cancelar": es la opción segura
}

function openContactModal(profile) {
    const modal = $("#contactModal");
    if (!modal || !profile) return;
    modal.dataset.profileName = profile.name;
    $("#contactName").textContent = profile.name;
    modal.classList.add("active");
    setTimeout(() => $("#subject")?.focus(), 50);
}

function closeModal(modal) { modal?.classList.remove("active"); }

// Los ítems del sidebar navegan al hacer clic en cualquier parte del ítem
$$(".sidebar__item:not(#logoutButton)").forEach(item => {
    item.addEventListener("click", e => {
        if (!e.target.closest("a")) item.querySelector("a")?.click();
    });
});
$("#logoutButton")?.addEventListener("click", logout);

$$("[data-close-modal]").forEach(b => b.addEventListener("click", () => closeModal(b.closest(".modal-overlay"))));
$$(".modal-overlay").forEach(m => m.addEventListener("click", e => { if (e.target === m) closeModal(m); }));
document.addEventListener("keydown", e => {
    if (e.key === "Escape") $$(".modal-overlay.active").forEach(closeModal);
});

$("#contactForm")?.addEventListener("submit", e => {
    e.preventDefault();
    const name = $("#contactModal").dataset.profileName;
    const subject = $("#subject").value.trim();
    const text = $("#message").value.trim();
    if (!byName(name) || !text) return;
    addMessage(name, "me", text, subject);
    location.href = PAGES_DIR + "mensajes.html?chat=" + encodeURIComponent(name);
});

// Detecta si el teclado virtual está abierto (el navbar inferior se esconde solo en ese caso).
// Compara la altura visible con la última altura "sin teclado" mientras no se está escribiendo.
(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let baseline = Math.max(window.innerHeight, vv.height);
    const editing = () => {
        const el = document.activeElement;
        return !!el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && el.type !== "checkbox";
    };
    const update = () => {
        if (!editing()) baseline = Math.max(window.innerHeight, vv.height);
        document.body.classList.toggle("keyboard-open", editing() && vv.height < baseline - 120);
    };
    vv.addEventListener("resize", update);
    window.addEventListener("resize", update);
    document.addEventListener("focusin", () => setTimeout(update, 300));
    document.addEventListener("focusout", () => setTimeout(update, 100));
})();

applyDarkMode();
renderSidebarAccount();
renderUnreadBadge();
ensureMessageIds();
deliverReplies();
// El menú de escritorio no debe convertirse en una capa sobre la pantalla al rotar.
const mobileLayout = matchMedia("(max-width: 700px)");
const menuControl = $("#open-menu");
function syncMenu() {
    document.body.classList.toggle("drawer-closed", menuControl.checked);
}
function restoreMenu() {
    let compact = false;
    try { compact = localStorage.getItem("empreinMenuCollapsed") === "1"; } catch {}
    menuControl.checked = mobileLayout.matches || compact;
    syncMenu();
}
restoreMenu();
if (mobileLayout.addEventListener) mobileLayout.addEventListener("change", restoreMenu);
else mobileLayout.addListener(restoreMenu);
window.addEventListener("pageshow", restoreMenu);
menuControl.addEventListener("change", () => {
    syncMenu();
    if (!isMobile()) {
        try { localStorage.setItem("empreinMenuCollapsed", menuControl.checked ? "1" : "0"); } catch {}
    }
});

// Terminó la carga inicial: se sueltan las marcas provisionales del <head> y vuelven las animaciones del menú
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove("menu-closed", "no-anim")));

/* =========================
    DESLIZAR ENTRE PÁGINAS (celular, tipo Instagram)
    Descubrir ⇄ Matches ⇄ Mensajes ⇄ Proyectos: la página sigue al dedo y, si pasás
    cierta distancia, se abre la siguiente (que entra desde el costado).
========================= */
(() => {
    const tabs = [...$$(".bottom-nav a.bottom-nav__item")];
    const main = $(".main");
    const current = tabs.findIndex(a => a.classList.contains("active"));
    if (!main || current < 0) return;   // Premium, Configuración y Perfil no forman parte del recorrido

    const IGNORE = "input, textarea, select, audio, video, .conversation-list, #profileCard, .modal, [data-no-pageswipe]";
    const DISTANCE = 0.28;   // fracción del ancho de pantalla para confirmar
    const FLICK = 0.5;       // px/ms: un tirón rápido también confirma
    const EDGE_RESISTANCE = 0.22;
    let g = null, frame = 0, pendingX = 0, busy = false;

    const setBodySwiping = on => {
        clearTimeout(setBodySwiping.timer);
        if (on) document.body.classList.add("swiping");
        else setBodySwiping.timer = setTimeout(() => document.body.classList.remove("swiping"), 320);
    };
    const targetFor = dx => tabs[current + (dx < 0 ? 1 : -1)];   // deslizar a la izquierda = página siguiente

    // --- Precarga de las páginas vecinas (HTML + su CSS y JS) para que al deslizar ya estén en caché ---
    const base = ($('link[href*="css/base.css"]')?.href || "").replace(/css\/base\.css.*$/, "");
    const warmed = new Set();
    const warm = tab => {
        if (!tab || warmed.has(tab.href)) return;
        warmed.add(tab.href);
        const stem = new URL(tab.href).pathname.split("/").pop().replace(".html", "") || "index";
        const name = stem === "index" ? "inicio" : stem;
        [tab.href, `${base}css/${name}.css`, `${base}script/${name}.js`].forEach(url => {
            const link = document.createElement("link");
            link.rel = "prefetch";
            link.href = url;
            document.head.appendChild(link);
        });
    };
    if (isMobile()) (window.requestIdleCallback || setTimeout)(() => { warm(tabs[current - 1]); warm(tabs[current + 1]); }, { timeout: 1500 });

    // Pantalla "esqueleto": entra por el lado opuesto mientras la página real termina de cargar
    const showSkeleton = fromSide => {
        const sk = document.createElement("div");
        sk.className = "page-skeleton";
        sk.setAttribute("aria-hidden", "true");
        sk.innerHTML = '<span class="sk sk-label"></span><span class="sk sk-title"></span><span class="sk sk-text"></span><span class="sk sk-text short"></span><div class="sk sk-card"></div><div class="sk sk-card"></div>';
        sk.style.transform = `translate3d(${fromSide === "right" ? 100 : -100}%, 0, 0)`;
        document.body.appendChild(sk);
        void sk.offsetWidth;
        sk.style.transition = "transform .2s cubic-bezier(.22,.8,.3,1)";
        sk.style.transform = "none";
    };

    const resetMain = () => {
        cancelAnimationFrame(frame); frame = 0;
        main.style.transition = "";
        main.style.transform = "";
        main.style.willChange = "";
        setBodySwiping(false);
    };

    document.addEventListener("pointerdown", e => {
        if (busy || !e.isPrimary || e.pointerType !== "touch" || !isMobile()) return;
        if (!$("#open-menu").checked || $(".modal-overlay.active") || e.target.closest(IGNORE)) return;   // menú abierto, modal, etc.
        g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, active: false, lastX: e.clientX, lastT: performance.now(), v: 0 };
    });

    document.addEventListener("pointermove", e => {
        if (!g || e.pointerId !== g.id) return;
        const dx = e.clientX - g.x0, dy = e.clientY - g.y0;

        if (!g.active) {
            if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
            if (Math.abs(dy) > Math.abs(dx)) { g = null; return; }   // es scroll vertical
            g.active = true;
            warm(targetFor(dx));
            main.style.transition = "none";
            main.style.willChange = "transform";
            setBodySwiping(true);
        }

        const now = performance.now();
        g.v = (e.clientX - g.lastX) / Math.max(1, now - g.lastT);
        g.lastX = e.clientX;
        g.lastT = now;
        g.dx = dx;

        // En los extremos (no hay página en esa dirección) la página "resiste" y vuelve
        pendingX = targetFor(dx) ? dx : dx * EDGE_RESISTANCE;
        if (!frame) frame = requestAnimationFrame(() => { frame = 0; main.style.transform = `translate3d(${pendingX}px, 0, 0)`; });
    });

    const finish = () => {
        if (!g) return;
        const s = g;
        g = null;
        if (!s.active) return;

        const target = targetFor(s.dx);
        const far = Math.abs(s.dx) > window.innerWidth * DISTANCE;
        const flick = Math.abs(s.v) > FLICK && Math.abs(s.dx) > 40 && Math.sign(s.v) === Math.sign(s.dx);

        if (target && (far || flick)) {
            busy = true;
            cancelAnimationFrame(frame); frame = 0;
            main.style.transition = "transform .16s ease-out";
            main.style.transform = `translate3d(${s.dx < 0 ? -100 : 100}%, 0, 0)`;
            showSkeleton(s.dx < 0 ? "right" : "left");
            try { sessionStorage.setItem("empreinSlide", "skeleton"); } catch { /* ignorar */ }
            setTimeout(() => { location.href = target.href; }, 130);
            // Si por algún motivo la página nueva no llega (sin conexión), se vuelve a la actual
            setTimeout(() => {
                $$(".page-skeleton").forEach(el => el.remove());
                try { sessionStorage.removeItem("empreinSlide"); } catch { /* ignorar */ }
                busy = false;
                resetMain();
            }, 6000);
        } else {
            main.style.transition = "transform .25s ease";
            main.style.transform = "";
            setTimeout(resetMain, 260);
        }
    };
    document.addEventListener("pointerup", e => { if (g?.id === e.pointerId) finish(); });
    document.addEventListener("pointercancel", e => {
        if (g?.id === e.pointerId) { g = null; resetMain(); }
    });

    // Al volver con el botón "atrás" el navegador puede restaurar la página tal como quedó: se limpia
    window.addEventListener("pageshow", e => { if (e.persisted) { busy = false; g = null; $$(".page-skeleton").forEach(el => el.remove()); resetMain(); } });
})();

// La animación de entrada ya terminó: se suelta la marca del <head>
setTimeout(() => document.documentElement.classList.remove("slide-in-left", "slide-in-right", "slide-in-skeleton"), 700);
