"use strict";

function showAuthTab(tab) {
    const register = tab === "register";
    $("#registerForm").hidden = !register;
    $("#loginForm").hidden = register;
    $("#showRegisterButton").classList.toggle("active", register);
    $("#showLoginButton").classList.toggle("active", !register);
}
$("#showRegisterButton").addEventListener("click", () => showAuthTab("register"));
$("#showLoginButton").addEventListener("click", () => showAuthTab("login"));

function renderAccount() {
    const editing = loggedIn && editingProfile;
    $("#profileGuest").hidden = loggedIn;
    $("#profileLoggedIn").hidden = !loggedIn || editing;
    $("#profileEdit").hidden = !editing;
    $("#sidebarProfileAvatar").textContent = loggedIn ? initialsOf(user.name) : "👤";
    renderMobileProfile();

    if (!loggedIn) return;
    $("#accountAvatar").textContent = initialsOf(user.name);
    window.dispatchEvent(new CustomEvent("emprein:render-photo", { detail: user.id }));
    $("#accountDisplayName").textContent = user.name;
    $("#accountDisplayRole").textContent = user.role || "Sin rol";
    $("#accountDisplayEmail").textContent = user.email;
    $("#accountDisplayPlan").textContent = user.plan || "Free";
    $("#accountDisplayIdea").textContent = user.idea || "Todavía no cargaste tu idea.";
}

const authParams = new URLSearchParams(location.search);
const authError = authParams.has("error") || new URLSearchParams(location.hash.slice(1)).has("error");
let contact = authParams.get("persona");
try {
    if (contact && /^[a-f0-9-]{36}$/i.test(contact)) sessionStorage.setItem("empreinContact", contact);
    else if (authParams.has("code")) contact = sessionStorage.getItem("empreinContact");
    else sessionStorage.removeItem("empreinContact");
} catch { /* almacenamiento bloqueado */ }
if (contact && /^[a-f0-9-]{36}$/i.test(contact)) {
    $("#profileInboxLink").href = "mensajes.html?persona=" + encodeURIComponent(contact);
    $("#profileInboxLink").textContent = "Abrir chat del enlace";
}

const accountStatus = $("#accountStatus");
const setStatus = text => { accountStatus.textContent = text; };

const retryAccount = document.createElement("button");
retryAccount.type = "button";
retryAccount.className = "secondary-button";
retryAccount.textContent = "Volver a cargar la cuenta";
retryAccount.hidden = true;
retryAccount.onclick = () => location.reload();
accountStatus.after(retryAccount);
let accountTimer;
function waitForAccount(message) {
    clearTimeout(accountTimer);
    retryAccount.hidden = true;
    accountTimer = setTimeout(() => {
        setStatus(message);
        retryAccount.hidden = false;
    }, 12000);
}
waitForAccount("La aplicación no terminó de cargar. Revisá tu conexión y volvé a intentar.");
window.addEventListener("emprein:identity", ({detail}) => {
    if (detail) waitForAccount("La cuenta está tardando en responder.");
});
window.addEventListener("emprein:account", ({detail}) => {
    if (!detail) return;
    clearTimeout(accountTimer);
    retryAccount.hidden = true;
    setStatus("");
});
window.addEventListener("emprein:ready", () => {
    clearTimeout(accountTimer);
    retryAccount.hidden = true;
    const enabled = window.empreinAccount.enabled;
    setStatus(enabled ? (authError ? "El enlace de acceso falló o venció. Volvé a intentarlo." : "") :
        "Configurá Supabase para habilitar las cuentas.");
    $$("#googleButton, #registerForm [type=submit], #loginForm [type=submit]")
        .forEach(button => { button.disabled = !enabled; });
});
window.addEventListener("emprein:profile-error", () => {
    clearTimeout(accountTimer);
    retryAccount.hidden = false;
    setStatus("No pudimos cargar tu perfil. Revisá la conexión y volvé a cargar la página.");
});

async function accountAction(button, action, onError) {
    if (button.disabled) return;
    button.disabled = true;
    const slow = setTimeout(() => {
        setStatus("La conexión está tardando. Podés volver a cargar la cuenta.");
        retryAccount.hidden = false;
    }, 15000);
    try {
        await action();
    } catch (error) {
        onError(error);
    } finally {
        clearTimeout(slow);
        button.disabled = false;
    }
}

$("#googleButton").addEventListener("click", e => {
    void accountAction(e.currentTarget, () => window.empreinAccount.google(), () => {
        setStatus("No pudimos iniciar el acceso con Google. Revisá que el proveedor esté habilitado.");
    });
});

$("#registerForm").addEventListener("submit", e => {
    e.preventDefault();
    const form = e.currentTarget;
    const profile = {
        name: $("#registerName").value.trim(),
        role: $("#registerRole").value.trim(),
        idea: $("#registerIdea").value.trim()
    };
    if (!profile.name || !profile.role) {
        setStatus("Completá tu nombre y tu rol.");
        return;
    }
    void accountAction(form.querySelector("[type=submit]"), async () => {
        const signedIn = await window.empreinAccount.register(
            $("#registerEmail").value.trim(), $("#registerPassword").value, profile
        );
        form.reset();
        if (!signedIn) {
            showAuthTab("login");
            setStatus("Revisá tu correo para confirmar la cuenta antes de ingresar.");
        }
    }, error => {
        setStatus(error.status === 429 ? "Demasiados intentos. Esperá un momento y volvé a probar." :
            "No pudimos crear la cuenta. Revisá los datos y los requisitos de contraseña.");
    });
});

$("#loginForm").addEventListener("submit", e => {
    e.preventDefault();
    const form = e.currentTarget;
    void accountAction(form.querySelector("[type=submit]"), async () => {
        await window.empreinAccount.login($("#loginEmail").value.trim(), $("#loginPassword").value);
        form.reset();
        setStatus("");
    }, error => {
        setStatus(error.code === "email_not_confirmed" ? "Confirmá tu correo antes de ingresar." :
            "No pudimos iniciar sesión. Revisá el correo, la contraseña y tu conexión.");
    });
});

function openEditProfile() {
    if (!loggedIn) return;
    editingProfile = true;
    $("#editName").value = user.name;
    $("#editEmail").value = user.email;
    $("#editRole").value = user.role || "";
    $("#editIdea").value = user.idea || "";
    $("#editPassword").value = "";
    renderAccount();
    window.scrollTo({ top: 0 });
    $("#editName").focus();
}

function closeEditProfile() {
    editingProfile = false;
    $("#editForm").reset();
    renderAccount();
}

$("#editProfileButton").addEventListener("click", openEditProfile);
$("#editCancelButton").addEventListener("click", closeEditProfile);

$("#editForm").addEventListener("submit", e => {
    e.preventDefault();
    const profile = {
        name: $("#editName").value.trim(),
        role: $("#editRole").value.trim(),
        idea: $("#editIdea").value.trim()
    };
    const email = $("#editEmail").value.trim().toLowerCase();
    const password = $("#editPassword").value;
    if (!profile.name) {
        showToast("Faltan datos", "Completá tu nombre para guardar.");
        return;
    }

    const id = user?.id;
    if (!id) return;
    void accountAction(e.currentTarget.querySelector("[type=submit]"), async () => {
        await window.empreinAccount.saveProfile(id, profile);
        let requestedEmailChange;
        try {
            requestedEmailChange = await window.empreinAccount.updateCredentials(id, email, password);
        } catch {
            showToast("Perfil guardado", "El cambio de correo o contraseña falló. Revisá los datos y volvé a probar.");
            return;
        }
        closeEditProfile();
        showToast("Perfil actualizado", requestedEmailChange ?
            "Revisá tu correo para confirmar el cambio de dirección." : "Tus cambios se guardaron.");
    }, () => showToast("No se pudo guardar el perfil", "Revisá tu conexión y volvé a probar."));
});

$("#profileLogoutButton").addEventListener("click", logout);


renderAccount();
