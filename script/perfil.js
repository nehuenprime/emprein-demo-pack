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
    $("#sidebarProfileName").textContent = loggedIn ? user.name.split(" ")[0] : "Mi perfil";
    renderMobileProfile();

    if (!loggedIn) return;
    $("#accountAvatar").textContent = initialsOf(user.name);
    $("#accountDisplayName").textContent = user.name;
    $("#accountDisplayRole").textContent = user.role || "Sin rol";
    $("#accountDisplayEmail").textContent = user.email;
    $("#accountDisplayPlan").textContent = user.plan || "Free";
    $("#accountDisplayIdea").textContent = user.idea || "Todavía no cargaste tu idea.";
}

$("#registerForm").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("#registerName").value.trim();
    const email = $("#registerEmail").value.trim().toLowerCase();
    const password = $("#registerPassword").value;
    const role = $("#registerRole").value.trim();
    const idea = $("#registerIdea").value.trim();

    if (password.length < 6) {
        showToast("Contraseña débil", "Usá al menos 6 caracteres.");
        return;
    }

    const passwordHash = await hashPassword(password);
    user = { name, email, role, idea, passwordHash, plan: "Free" };
    loggedIn = true;
    editingProfile = false;
    saveUser();
    save("empreinSession", true);

    showToast("Cuenta creada", `Bienvenido a Emprein, ${name.split(" ")[0]}.`);
    $("#registerForm").reset();
    renderAccount();
});

$("#loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    const email = $("#loginEmail").value.trim().toLowerCase();
    const password = $("#loginPassword").value;
    const stored = load("empreinUser", null);

    // Compatibilidad con cuentas viejas que guardaban la contraseña en texto plano
    const ok = stored && stored.email?.toLowerCase() === email &&
        (stored.passwordHash ? stored.passwordHash === await hashPassword(password) : stored.password === password);

    if (!ok) { showToast("No pudimos entrar", "Email o contraseña incorrectos."); return; }

    user = stored;
    loggedIn = true;
    save("empreinSession", true);
    $("#loginForm").reset();
    showToast("Sesión iniciada", `Hola de nuevo, ${user.name.split(" ")[0]}.`);
    renderAccount();
});

/* =========================
    EDITAR PERFIL (formulario propio, separado de "Crear cuenta")
========================= */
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

$("#editForm").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("#editName").value.trim();
    const email = $("#editEmail").value.trim().toLowerCase();
    const role = $("#editRole").value.trim();
    const idea = $("#editIdea").value.trim();
    const password = $("#editPassword").value;

    if (!name || !role) {
        showToast("Faltan datos", "Completá tu nombre y tu rol para guardar.");
        return;
    }
    if (password && password.length < 6) {
        showToast("Contraseña débil", "Usá al menos 6 caracteres.");
        return;
    }

    // Se conservan el plan y la contraseña actual, salvo que se haya escrito una nueva
    user = { ...user, name, email, role, idea };
    if (password) {
        user.passwordHash = await hashPassword(password);
        delete user.password;   // cuentas viejas guardaban la contraseña en texto plano
    }
    saveUser();

    showToast("Perfil actualizado", "Tus cambios se guardaron.");
    closeEditProfile();
});

$("#profileLogoutButton").addEventListener("click", logout);


renderAccount();
