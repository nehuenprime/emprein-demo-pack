"use strict";

// Si cambia la orientación, el menú de escritorio no debe tapar las acciones.
matchMedia("(max-width: 700px)").addEventListener("change", e => {
    if (e.matches) $("#open-menu").checked = true;
});

let connectionView = new URLSearchParams(location.search).get("vista") === "recibidos" ? "incoming" : "real";
$$(".connection-tabs button").forEach(tab => tab.setAttribute("aria-pressed", String(tab.dataset.view === connectionView)));
let realConnections = [];
let receivedInterests = [];
let receivedError = "";
let connectionMessage = "";
let connectionBusy = false;

function renderMatches() {
    const demo = connectionView === "demo";
    const incoming = connectionView === "incoming";
    const pending = connectionView === "pending" || incoming;
    $("#incomingCount").textContent = receivedError ? "–" : receivedInterests.length;
    $("#connectionStatus").textContent = demo ? "Estos perfiles son de prueba y se guardan en este navegador."
        : (incoming && receivedError) || connectionMessage || (incoming
            ? "Estas personas marcaron «Me interesa» en tu perfil. Si les correspondés, se crea un match."
            : pending ? "Cada persona puede ver que te interesa. Podés retirarlo cuando quieras." : "");
    $(".matches-summary").hidden = pending;
    $("#matchFilter").hidden = pending;
    $("#matchSearch").placeholder = pending ? "Buscar un interés..." : "Buscar un match...";
    if (!demo) { renderConnections(pending); return; }
    const grid = $("#matchesGrid");
    const q = $("#matchSearch").value.trim().toLowerCase();
    const filter = $("#matchFilter").value;

    const all = matches.map(byName).filter(Boolean);
    const contacted = all.filter(p => hasConversation(p.name));
    $("#totalMatchesCount").textContent = all.length;
    $("#newMatchesCount").textContent = all.length - contacted.length;
    $("#contactedMatchesCount").textContent = contacted.length;

    const list = all.filter(p => {
        const okFilter = filter === "all" || (filter === "contacted") === hasConversation(p.name);
        const okSearch = !q || `${p.name} ${p.role} ${p.category} ${p.location}`.toLowerCase().includes(q);
        return okFilter && okSearch;
    });

    if (!list.length) {
        const filtering = q || filter !== "all";
        grid.innerHTML = `
            <div class="empty-state">
                <span class="material-symbols-outlined">${filtering ? "search_off" : "handshake"}</span>
                <h3>${filtering ? "Sin resultados" : "Todavía no tenés matches"}</h3>
                <p>${filtering ? "Probá con otra búsqueda o filtro." : "Cuando marques un perfil como “Me interesa”, va a aparecer acá."}</p>
            </div>`;
        return;
    }

    grid.innerHTML = list.map(p => `
        <article class="match-card">
            <span class="connection-kind demo">Perfil de prueba</span>
            <div class="match-card__top">
                <div class="match-avatar">${escapeHtml(p.initials)}</div>
                <div>
                    <h3>${escapeHtml(p.name)}</h3>
                    <p class="match-card__role">${escapeHtml(p.role)}</p>
                </div>
            </div>
            <p class="match-card__idea">${escapeHtml(p.idea)}</p>
            <div class="match-actions">
                <button class="primary-button" data-msg="${escapeHtml(p.name)}">${hasConversation(p.name) ? "Ver chat" : "Mensaje"}</button>
                <button class="danger-button" data-del="${escapeHtml(p.name)}">Eliminar</button>
            </div>
        </article>`).join("");
}

function renderConnections(pending) {
    const grid = $("#matchesGrid");
    const q = $("#matchSearch").value.trim().toLowerCase();
    const filter = pending ? "all" : $("#matchFilter").value;
    const incoming = connectionView === "incoming";
    const all = incoming ? receivedInterests : realConnections.filter(row => Boolean(row.matched_at) !== pending);
    const contacted = all.filter(row => row.contacted).length;
    $("#totalMatchesCount").textContent = all.length;
    $("#contactedMatchesCount").textContent = contacted;
    $("#newMatchesCount").textContent = all.length - contacted;
    const list = all.filter(row => (filter === "all" || (filter === "contacted") === row.contacted)
        && [row.name, row.role, row.location, row.idea, row.skills].join(" ").toLowerCase().includes(q));
    if (!list.length) {
        const filtering = q || filter !== "all";
        const title = ((incoming && receivedError) || (connectionMessage && !all.length)) ? "" : !loggedIn ? "Iniciá sesión para ver tus conexiones"
            : filtering ? "Sin resultados" : incoming ? "Todavía no recibiste intereses" : pending ? "No tenés intereses pendientes" : "Todavía no tenés matches";
        grid.innerHTML = title ? `<div class="empty-state">
            <span class="material-symbols-outlined">handshake</span>
            <h3>${title}</h3>
            <p>${filtering ? "Probá con otra búsqueda o filtro." : incoming ? "Cuando alguien muestre interés en tu perfil publicado, lo vas a ver acá." : pending ? "Marcá «Me interesa» en un perfil real." : "Cuando el interés sea mutuo, se van a encontrar acá."}</p>
            <a href="${loggedIn ? '../index.html' : 'perfil.html'}">${loggedIn ? 'Ir a Descubrir' : 'Iniciar sesión'}</a>
        </div>` : "";
        return;
    }
    const opened = new Set(Array.from(grid.querySelectorAll("details[open]"), node => node.dataset.peer));
    grid.innerHTML = list.map(row => `<article class="match-card">
        <span class="connection-kind">${incoming ? "Le interesás" : pending ? "Interés enviado" : "Match real"}</span>
        <div class="match-card__top">
            <div class="match-avatar"></div>
            <div><h3>${escapeHtml(row.name)}</h3><p class="match-card__role">${escapeHtml(row.role)}</p>
            <small>${escapeHtml(row.location)}</small></div>
        </div>
        ${row.idea ? `<p class="match-card__idea">${escapeHtml(row.idea)}</p>` : ""}
        ${incoming ? `<details class="received-profile" data-peer="${escapeHtml(row.id)}" ${opened.has(row.id) ? "open" : ""}>
            <summary>Ver perfil profesional</summary>
            <div class="received-details"></div>
        </details>
        <div class="match-actions">
            <button class="primary-button" data-accept="${escapeHtml(row.id)}" ${connectionBusy ? "disabled" : ""}>También me interesa</button>
        </div>` : `<div class="match-actions">
            ${pending ? "" : `<a class="primary-button" href="mensajes.html?persona=${encodeURIComponent(row.id)}">${row.contacted ? "Ver chat" : "Enviar mensaje"}</a>`}
            <button class="danger-button" data-remove-peer="${escapeHtml(row.id)}" ${connectionBusy ? "disabled" : ""}>${pending ? "Retirar interés" : "Eliminar match"}</button>
        </div>`}
    </article>`).join("");
    grid.querySelectorAll(".received-details").forEach((node, i) => {
        window.empreinConnections.renderProfessional(node, list[i]);
        if (!node.childElementCount) node.parentElement.hidden = true;
    });
    grid.querySelectorAll(".match-avatar").forEach((node, i) => {
        const row = list[i];
        window.empreinConnections.showPhoto(node, row.id, initialsOf(row.name));
    });
}

window.addEventListener("emprein:connections", ({detail}) => {
    realConnections = detail.rows;
    receivedInterests = detail.incoming || [];
    receivedError = detail.incomingError || "";
    connectionMessage = detail.status;
    connectionBusy = detail.writing;
    renderMatches();
});
window.addEventListener("emprein:account", renderMatches);
$$(".connection-tabs button").forEach(button => button.addEventListener("click", () => {
    connectionView = button.dataset.view;
    $$(".connection-tabs button").forEach(tab => tab.setAttribute("aria-pressed", String(tab === button)));
    $("#matchSearch").value = "";
    $("#matchFilter").value = "all";
    renderMatches();
}));

$("#matchesGrid").addEventListener("click", e => {
    const accept = e.target.closest("[data-accept]");
    if (accept && !connectionBusy) {
        const id = accept.dataset.accept;
        void window.empreinConnections.setInterest(id, true, true).then(ok => {
            if (ok && connectionView === "incoming") $('.connection-tabs [data-view="real"]').click();
        });
        return;
    }
    const remove = e.target.closest("[data-remove-peer]");
    if (remove) {
        const row = realConnections.find(item => item.id === remove.dataset.removePeer);
        if (row && !connectionBusy && confirm(row.matched_at
            ? `¿Eliminar el match con ${row.name} para ambos? Se conserva el chat.`
            : `¿Retirar tu interés en ${row.name}?`)) {
            void window.empreinConnections.setInterest(row.id, false);
        }
        return;
    }
    const msg = e.target.closest("[data-msg]");
    const del = e.target.closest("[data-del]");
    if (msg) {
        const name = msg.dataset.msg;
        if (hasConversation(name)) location.href = PAGES_DIR + "mensajes.html?chat=" + encodeURIComponent(name);
        else openContactModal(byName(name));
    }
    if (del) {
        const name = del.dataset.del;
        const index = matches.indexOf(name);
        matches = matches.filter(n => n !== name);
        saveMatches();
        renderMatches();
        showToast("Match eliminado", `${name} fue eliminado de tus matches.`, {
            label: "Deshacer",
            onClick: () => {
                if (matches.includes(name)) return;
                if (!isPremium() && matches.length >= FREE_MATCH_LIMIT) {
                    showToast("Límite alcanzado", `El plan Free permite hasta ${FREE_MATCH_LIMIT} matches. Pasate a Premium.`);
                    return;
                }
                matches.splice(Math.min(index, matches.length), 0, name);
                saveMatches();
                renderMatches();
            }
        });
    }
});
$("#matchSearch").addEventListener("input", renderMatches);
$("#matchFilter").addEventListener("change", renderMatches);


renderMatches();
