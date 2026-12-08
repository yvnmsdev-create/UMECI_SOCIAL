(function () {
  const api = window.CampusConnect;
  const form = document.querySelector("#reset-password-form");
  const message = document.querySelector("#reset-password-message");
  const fields = document.querySelector("#reset-password-fields");
  async function initialize() {
    const supabase = await api.getSupabaseClient();
    if (!supabase) {
      message.textContent = "Configure d’abord Supabase pour utiliser la récupération du mot de passe.";
      return;
    }
    const result = await supabase.auth.getSession();
    if (result.data.session) fields.hidden = false;
    supabase.auth.onAuthStateChange(function (event) {
      if (event === "PASSWORD_RECOVERY") fields.hidden = false;
    });
  }
  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    message.textContent = "";
    const password = form.elements.password.value;
    const confirmation = form.elements.confirmation.value;
    if (password.length < 8) { message.textContent = "Le nouveau mot de passe doit contenir au moins 8 caractères."; return; }
    if (password !== confirmation) { message.textContent = "Les deux mots de passe ne correspondent pas."; return; }
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    try {
      const supabase = await api.getSupabaseClient();
      if (!supabase) throw new Error("Supabase n’est pas configuré.");
      const result = await supabase.auth.updateUser({password: password});
      if (result.error) throw result.error;
      message.textContent = "Mot de passe modifié. Tu peux maintenant te connecter.";
      form.reset();
      window.setTimeout(function () { window.location.href = "connexion.html"; }, 1800);
    } catch (error) {
      message.textContent = error.message || "Impossible de modifier le mot de passe.";
      submit.disabled = false;
    }
  });
  initialize().catch(function (error) {
    message.textContent = error.message || "Le lien de récupération n’est plus valide.";
  });
})();
