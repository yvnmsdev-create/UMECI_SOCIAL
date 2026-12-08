(function () {
  const api = window.CampusConnect;
  const form = document.querySelector("#register-form");
  const message = document.querySelector("#register-message");
  const modeNote = document.querySelector("#auth-mode-note");
  if (modeNote && !api.isSupabaseConfigured()) modeNote.textContent = api.isLocalDemoAllowed()
    ? "Mode maquette : sans configuration Supabase, ce compte restera sur cet appareil."
    : "Les inscriptions en ligne ne sont pas configurées pour le moment.";

  function fieldError(input, text) {
    const field = input.closest(".field");
    field?.classList.toggle("invalid", Boolean(text));
    const error = field?.querySelector(".field-error");
    if (error) error.textContent = text || "";
  }
  function readableError(error) {
    const emailError = api.getAuthEmailError(error);
    if (emailError) return emailError;
    const details = [error?.message, error?.details, error?.hint].filter(Boolean).join(" ").toLowerCase();
    if (details.includes("duplicate key") || details.includes("already exists") || details.includes("student_verifications_matricule")) return "Ce matricule est déjà associé à un compte.";
    if (details.includes("invalid_umeci_matricule")) return "Le matricule doit commencer par CM ou UM et compter de 8 à 10 caractères.";
    if (error?.code === "email_exists" || details.includes("already registered")) return "Cette adresse e-mail est déjà utilisée.";
    if (error?.code === "weak_password" || details.includes("password should be")) return "Choisis un mot de passe d’au moins 8 caractères.";
    if (details.includes("failed to fetch")) return "Impossible de joindre Supabase. Vérifie ta connexion et la configuration du projet.";
    return error?.message || "Impossible de créer le compte pour le moment.";
  }

  form.addEventListener("input", function (event) {
    if (event.target.matches("input,select")) fieldError(event.target, "");
    message.textContent = "";
  });
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    message.textContent = "";
    const values = new FormData(form);
    const firstName = String(values.get("firstName") || "").trim();
    const lastName = String(values.get("lastName") || "").trim();
    const matricule = String(values.get("matricule") || "").trim().replace(/\s+/g, "").toUpperCase();
    const email = String(values.get("email") || "").trim().toLowerCase();
    const program = String(values.get("program") || "");
    const year = String(values.get("year") || "");
    const password = String(values.get("password") || "");
    const checks = [
      [form.elements.firstName, firstName ? "" : "Indique ton prénom."],
      [form.elements.lastName, lastName ? "" : "Indique ton nom."],
      [form.elements.matricule, /^(CM|UM)[A-Z0-9]{6,8}$/.test(matricule) ? "" : "Format attendu : CM ou UM, puis 6 à 8 caractères alphanumériques."],
      [form.elements.email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? "" : "Entre une adresse e-mail valide."],
      [form.elements.program, program ? "" : "Choisis une filière."],
      [form.elements.year, year ? "" : "Choisis ton niveau."],
      [form.elements.password, password.length >= 8 ? "" : "Choisis un mot de passe d’au moins 8 caractères."]
    ];
    checks.forEach(function (item) { fieldError(item[0], item[1]); });
    if (checks.some(function (item) { return Boolean(item[1]); })) return;
    if (!api.isSupabaseConfigured() && !api.isLocalDemoAllowed()) {
      message.textContent = "Le service d’inscription est temporairement indisponible. Réessaie plus tard.";
      return;
    }
    if (!values.get("community")) {
      message.textContent = "Confirme ton appartenance à la communauté UMECI pour continuer.";
      return;
    }

    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    submit.textContent = "Création en cours…";
    try {
      const supabase = await api.getSupabaseClient();
      if (supabase) {
        const result = await supabase.auth.signUp({
          email: email, password: password,
          options: {
            emailRedirectTo: new URL("connexion.html", location.href).href,
            data: {first_name: firstName, last_name: lastName, matricule: matricule, program: program, year: year}
          }
        });
        if (result.error) throw result.error;
        if (!result.data.user) throw new Error("Supabase n’a pas confirmé la création du compte.");
        if (result.data.session && result.data.user.user_metadata?.matricule) {
          try { await supabase.auth.updateUser({data: {matricule: null}}); } catch {}
        }
        if (!result.data.session) {
          message.textContent = "Compte créé. Ouvre le lien reçu par e-mail, puis connecte-toi avec ton adresse.";
          submit.disabled = false;
          submit.innerHTML = "Créer mon compte <span>↗</span>";
          return;
        }
        const profile = await supabase.from("profiles").select("*").eq("id", result.data.user.id).single();
        if (profile.error) throw profile.error;
        api.setSession({
          id: result.data.user.id, firstName: profile.data.first_name, lastName: profile.data.last_name,
          program: profile.data.program, year: profile.data.year,
          bio: profile.data.bio || "", interests: profile.data.interests || [],
          profileVisibility: profile.data.profile_visibility || "students", avatarDataUrl: ""
        });
        window.location.href = "profil.html";
        return;
      }

      const accounts = api.getAccounts();
      if (accounts.some(function (account) { return account.matricule?.toUpperCase() === matricule; })) {
        fieldError(form.elements.matricule, "Ce matricule possède déjà un compte dans cette maquette.");
        submit.disabled = false;
        submit.innerHTML = "Créer mon compte <span>↗</span>";
        return;
      }
      if (accounts.some(function (account) { return account.email?.toLowerCase() === email; })) {
        fieldError(form.elements.email, "Cette adresse e-mail est déjà utilisée dans cette maquette.");
        submit.disabled = false;
        submit.innerHTML = "Créer mon compte <span>↗</span>";
        return;
      }
      const hashed = await api.hashPassword(password);
      const user = {firstName: firstName, lastName: lastName, matricule: matricule, email: email, program: program, year: year, bio: "", joinedAt: new Date().toISOString()};
      accounts.push(Object.assign({}, user, {salt: hashed.salt, passwordHash: hashed.hash}));
      api.setAccounts(accounts);
      api.setSession(user);
      window.location.href = "profil.html";
    } catch (error) {
      message.textContent = readableError(error);
      submit.disabled = false;
      submit.innerHTML = "Créer mon compte <span>↗</span>";
    }
  });
})();
