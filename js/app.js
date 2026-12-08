(function () {
  const USER_KEY = "campusconnect.accounts";
  const SESSION_KEY = "campusconnect.session";
  const basePath = location.pathname.toLowerCase().includes("/pages/") ? "../" : "";
  const profilePath = basePath + "pages/profil.html";

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function write(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function initials(user) {
    if (!user) return "É";
    return `${(user.firstName || "")[0] || ""}${(user.lastName || "")[0] || ""}`.toUpperCase() || "É";
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[character]));
  }

  function toast(message) {
    const region = document.querySelector(".toast-region");
    if (!region) return;
    const item = document.createElement("div");
    item.className = "toast-message";
    item.textContent = message;
    region.append(item);
    window.setTimeout(() => item.remove(), 3300);
  }

  function getSession() {
    const user = read(SESSION_KEY, null);
    if (!user || !isSupabaseConfigured()) return user;
    const {matricule, email, password, passwordHash, salt, ...safeUser} = user;
    if (matricule || email || password || passwordHash || salt) write(SESSION_KEY, safeUser);
    return safeUser;
  }
  function setSession(user) {
    if (!user) { localStorage.removeItem(SESSION_KEY); return; }
    if (!isSupabaseConfigured()) { write(SESSION_KEY, user); return; }
    const {matricule, email, password, passwordHash, salt, ...safeUser} = user;
    write(SESSION_KEY, safeUser);
  }
  function getAccounts() { return read(USER_KEY, []); }
  function setAccounts(accounts) { write(USER_KEY, accounts); }

  async function hashPassword(password, saltText) {
    if (!window.crypto?.subtle) throw new Error("Ouvre CampusConnect avec un serveur local pour activer la connexion.");
    const salt = saltText || Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const material = await window.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await window.crypto.subtle.deriveBits({name: "PBKDF2", salt: new TextEncoder().encode(salt), iterations: 100000, hash: "SHA-256"}, material, 256);
    const hash = Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join("");
    return {salt, hash};
  }

  function updateIdentity() {
    const user = getSession();
    document.querySelectorAll("[data-user-name]").forEach((node) => { node.textContent = user ? `${user.firstName} ${user.lastName}` : "Étudiant invité"; });
    document.querySelectorAll("[data-user-subtitle]").forEach((node) => { node.textContent = user ? `${user.program || "Étudiant·e"} · UMECI` : "Bienvenue sur le campus"; });
    document.querySelectorAll("[data-user-avatar]").forEach((node) => {
      if (user?.avatarDataUrl) {
        node.innerHTML = `<img class="avatar-photo" src="${escapeHtml(user.avatarDataUrl)}" alt="">`;
      } else {
        node.textContent = initials(user);
      }
    });
    if (user) {
      document.querySelectorAll(".top-join").forEach((link) => { link.href = profilePath; link.innerHTML = 'Mon profil <span>↗</span>'; });
      document.querySelectorAll(".user-more").forEach((link) => { link.href = profilePath; link.setAttribute("aria-label", "Voir mon profil"); });
    }
  }

  document.addEventListener("click", (event) => {
    const toastButton = event.target.closest("[data-toast]");
    if (toastButton) { event.preventDefault(); toast(toastButton.dataset.toast); }
    const toggle = event.target.closest("[data-menu-toggle]");
    if (toggle) {
      const menu = document.querySelector(".sidebar");
      const open = menu?.classList.toggle("menu-open") || false;
      toggle.setAttribute("aria-expanded", String(open));
    }
    const passwordButton = event.target.closest("[data-password-toggle]");
    if (passwordButton) {
      const input = passwordButton.parentElement.querySelector("input");
      const showing = input.type === "password";
      input.type = showing ? "text" : "password";
      passwordButton.textContent = showing ? "Masquer" : "Afficher";
    }
  });

  updateIdentity();
  function isSupabaseConfigured() {
    const config = window.CAMPUSCONNECT_SUPABASE || {};
    return typeof config.url === "string" && config.url.startsWith("https://") &&
      typeof (config.publishableKey || config.anonKey) === "string" && Boolean(config.publishableKey || config.anonKey);
  }

  function isLocalDemoAllowed() {
    return location.protocol === "file:" || ["localhost", "127.0.0.1"].includes(location.hostname);
  }

  function getAuthEmailError(error) {
    const code = String(error?.code || "").toLowerCase();
    const details = [error?.message, error?.details, error?.hint].filter(Boolean).join(" ").toLowerCase();
    if (code === "over_email_send_rate_limit" || details.includes("email rate limit exceeded")) {
      return "Supabase a atteint sa limite d’e-mails de test (2 par heure pour tout le projet). Réessaie plus tard. Pour accepter les adresses des étudiants, configure un SMTP personnalisé.";
    }
    if (code === "email_address_not_authorized" || details.includes("email address not authorized")) {
      return "Le service e-mail de test Supabase n’envoie qu’aux adresses de l’équipe. Configure un SMTP personnalisé pour accepter les adresses étudiantes.";
    }
    return "";
  }

  let supabaseClientPromise = null;
  async function getSupabaseClient() {
    if (!isSupabaseConfigured()) return null;
    if (supabaseClientPromise) return supabaseClientPromise;
    supabaseClientPromise = new Promise((resolve, reject) => {
      if (window.supabase?.createClient) {
        resolve(window.supabase.createClient(
          window.CAMPUSCONNECT_SUPABASE.url,
          window.CAMPUSCONNECT_SUPABASE.publishableKey || window.CAMPUSCONNECT_SUPABASE.anonKey,
          {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true}}
        ));
        return;
      }
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0";
      script.integrity = "sha384-WNkkpSDVun++lc5olg6hk3UJoG6WIndnfdfLtjOTYBJYWqroRMUETn46wGgXAmM5";
      script.crossOrigin = "anonymous";
      script.async = true;
      script.onload = () => {
        if (!window.supabase?.createClient) {
          reject(new Error("Le client Supabase n’a pas pu être chargé."));
          return;
        }
        resolve(window.supabase.createClient(
          window.CAMPUSCONNECT_SUPABASE.url,
          window.CAMPUSCONNECT_SUPABASE.publishableKey || window.CAMPUSCONNECT_SUPABASE.anonKey,
          {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: true}}
        ));
      };
      script.onerror = () => reject(new Error("Impossible de charger le client Supabase. Vérifie ta connexion."));
      document.head.append(script);
    }).catch((error) => {
      supabaseClientPromise = null;
      throw error;
    });
    return supabaseClientPromise;
  }

  async function signOut() {
    const client = await getSupabaseClient();
    if (client) {
      const {error} = await client.auth.signOut();
      if (error) throw error;
    }
    localStorage.removeItem(SESSION_KEY);
    updateIdentity();
  }

  window.CampusConnect = {read, write, getSession, setSession, getAccounts, setAccounts, initials, escapeHtml, toast, hashPassword, isSupabaseConfigured, isLocalDemoAllowed, getAuthEmailError, getSupabaseClient, signOut, updateIdentity};
})();

