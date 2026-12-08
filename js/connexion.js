(function () {
  const api = window.CampusConnect;
  const form = document.querySelector("#login-form");
  const message = document.querySelector("#login-message");
  const modeNote = document.querySelector("#auth-mode-note");
  const demo = {firstName: "Maya", lastName: "Kouassi", matricule: "24UMC1042", email: "maya.kouassi@example.com", program: "Communication", year: "2ème année", bio: "Passionnée par la communication, les idées neuves et la vie associative.", joinedAt: "2025-09-01T00:00:00.000Z"};
  const demoPassword = "Campus2026";
  if (modeNote && !api.isSupabaseConfigured()) modeNote.textContent = api.isLocalDemoAllowed()
    ? "Mode maquette : les comptes restent enregistrés dans ce navigateur."
    : "La connexion en ligne n’est pas configurée pour le moment.";
  if (api.isSupabaseConfigured() || !api.isLocalDemoAllowed()) document.querySelector(".demo-login")?.setAttribute("hidden", "");

  function fieldError(input, text) {
    const field = input.closest(".field");
    field?.classList.toggle("invalid", Boolean(text));
    const error = field?.querySelector(".field-error");
    if (error) error.textContent = text || "";
  }
  function readableError(error) {
    const emailError = api.getAuthEmailError(error);
    if (emailError) return emailError;
    const details = String(error?.message || "").toLowerCase();
    if (error?.code === "invalid_credentials" || details.includes("invalid login credentials")) return "L’adresse e-mail ou le mot de passe est incorrect.";
    if (details.includes("email not confirmed")) return "Confirme d’abord ton adresse e-mail avec le lien reçu.";
    if (details.includes("failed to fetch")) return "Impossible de joindre Supabase. Vérifie ta connexion et la configuration du projet.";
    return error?.message || "La connexion n’a pas abouti.";
  }
  async function ensureDemoAccount() {
    const accounts = api.getAccounts();
    if (accounts.some(function (account) { return account.email?.toLowerCase() === demo.email; })) return;
    const hashed = await api.hashPassword(demoPassword);
    api.setAccounts(accounts.concat([Object.assign({}, demo, {salt: hashed.salt, passwordHash: hashed.hash})]));
  }

  form.addEventListener("input", function (event) {
    if (event.target.matches("input")) fieldError(event.target, "");
    message.textContent = "";
  });
  document.querySelector("#fill-demo")?.addEventListener("click", function () {
    form.elements.email.value = demo.email;
    form.elements.password.value = demoPassword;
    message.textContent = "Identifiants de démonstration remplis.";
    form.elements.password.focus();
  });
  document.querySelector("[data-forgot-password]").addEventListener("click", async function () {
    message.textContent = "";
    const email = String(form.elements.email.value || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      fieldError(form.elements.email, "Entre ton adresse e-mail pour recevoir le lien de récupération.");
      form.elements.email.focus();
      return;
    }
    if (!api.isSupabaseConfigured()) {
      message.textContent = "La récupération par e-mail sera disponible après la configuration de Supabase.";
      return;
    }
    try {
      const supabase = await api.getSupabaseClient();
      const redirectTo = new URL("nouveau-mot-de-passe.html", location.href).href;
      const result = await supabase.auth.resetPasswordForEmail(email, {redirectTo: redirectTo});
      if (result.error) throw result.error;
      message.textContent = "Si un compte utilise cette adresse, un lien de récupération vient d’être envoyé.";
    } catch (error) {
      message.textContent = readableError(error);
    }
  });
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    message.textContent = "";
    const email = String(form.elements.email.value || "").trim().toLowerCase();
    const password = form.elements.password.value;
    fieldError(form.elements.email, email ? "" : "Entre ton adresse e-mail.");
    fieldError(form.elements.password, password ? "" : "Entre ton mot de passe.");
    if (!email || !password) return;
    if (!api.isSupabaseConfigured() && !api.isLocalDemoAllowed()) {
      message.textContent = "Le service de connexion est temporairement indisponible. Réessaie plus tard.";
      return;
    }
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    submit.textContent = "Connexion…";
    try {
      const supabase = await api.getSupabaseClient();
      if (supabase) {
        const auth = await supabase.auth.signInWithPassword({email: email, password: password});
        if (auth.error) throw auth.error;
        if (auth.data.user.user_metadata?.matricule) {
          try { await supabase.auth.updateUser({data: {matricule: null}}); } catch {}
        }
        const result = await supabase.from("profiles").select("*").eq("id", auth.data.user.id).single();
        if (result.error) throw result.error;
        const profile = result.data;
        api.setSession({
          id: auth.data.user.id, firstName: profile.first_name, lastName: profile.last_name,
          program: profile.program || "",
          year: profile.year || "", bio: profile.bio || "", interests: profile.interests || [],
          profileVisibility: profile.profile_visibility || "students", avatarDataUrl: ""
        });
        window.location.href = "profil.html";
        return;
      }
      await ensureDemoAccount();
      const account = api.getAccounts().find(function (item) { return item.email?.toLowerCase() === email; });
      if (!account) throw new Error("Aucun compte trouvé. Vérifie ton adresse e-mail ou crée un compte.");
      const hashed = await api.hashPassword(password, account.salt);
      if (hashed.hash !== account.passwordHash) throw new Error("L’adresse e-mail ou le mot de passe est incorrect.");
      const user = Object.assign({}, account);
      delete user.passwordHash;
      delete user.salt;
      api.setSession(user);
      window.location.href = "profil.html";
    } catch (error) {
      message.textContent = readableError(error);
      submit.disabled = false;
      submit.innerHTML = "Se connecter <span>↗</span>";
    }
  });
})();
