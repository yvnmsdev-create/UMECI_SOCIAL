(function () {
  const api = window.CampusConnect;
  const panel = document.querySelector("#profile-panel");
  const tabs = [...document.querySelectorAll("[data-profile-tab]")];
  const user = api.getSession();
  const initials = api.initials(user);
  const name = user ? `${user.firstName} ${user.lastName}` : "Étudiant invité";
  const handle = user ? `@${`${user.firstName || ""}.${user.lastName || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9.]/g, "")}` : "@membre.umeci";
  let saved = api.read("campusconnect.saved", []);
  let posts = api.read("campusconnect.posts", []);
  let blockedUsers = api.read("campusconnect.blockedUsers", []);
  let pendingAvatarDataUrl;

  function isOwnPost(post) {
    return user && ((user.id && post.ownerId === user.id) || (user.matricule && post.ownerMatricule === user.matricule) || post.name === name);
  }

  function avatarMarkup(extraClass = "") {
    return user?.avatarDataUrl
      ? `<img class="avatar-photo ${extraClass}" src="${api.escapeHtml(user.avatarDataUrl)}" alt="">`
      : api.escapeHtml(initials);
  }

  function storeAccount() {
    if (!user) return;
    api.setSession(user);
    api.setAccounts(api.getAccounts().map((account) => account.matricule === user.matricule ? {...account, ...user} : account));
  }

  function updateProfile() {
    document.querySelectorAll("[data-profile-avatar]").forEach((node) => { node.innerHTML = avatarMarkup(); });
    document.querySelectorAll("[data-profile-name]").forEach((node) => { node.textContent = name; });
    document.querySelectorAll("[data-profile-handle]").forEach((node) => { node.textContent = handle; });
    document.querySelectorAll("[data-profile-bio]").forEach((node) => { node.textContent = user?.bio || "Ajoute quelques mots pour te présenter à la communauté."; });
    const interests = user?.interests || [];
    const interestsNode = document.querySelector("[data-profile-interests]");
    if (interestsNode) interestsNode.innerHTML = interests.map((interest) => `<span class="interest-chip">${api.escapeHtml(interest)}</span>`).join("");

    const programNode = document.querySelector("[data-profile-program]");
    if (programNode) programNode.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10 12 4l9 6-9 6zM6 12v5c3 2.5 9 2.5 12 0v-5"/></svg> ${api.escapeHtml(user ? `${user.program || "Étudiant·e"} · ${user.year || "UMECI"}` : "Étudiant·e")}`;

    const dateNode = document.querySelector("[data-profile-date]");
    if (dateNode) {
      const joined = user?.joinedAt ? new Date(user.joinedAt) : null;
      const joinedText = joined && !Number.isNaN(joined.valueOf()) ? `Membre depuis ${joined.toLocaleDateString("fr-FR", {month:"long", year:"numeric"})}` : "Membre du campus";
      dateNode.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg> ${joinedText}`;
    }

    if (!api.isSupabaseConfigured()) posts = api.read("campusconnect.posts", []);
    document.querySelector("[data-post-count]").textContent = String(posts.filter(isOwnPost).length);
    document.querySelectorAll(".top-join").forEach((topJoin) => {
      if (!user) return;
      topJoin.href = "#";
      topJoin.innerHTML = 'Se déconnecter <span>↗</span>';
      topJoin.onclick = (event) => {
        event.preventDefault();
        api.signOut().finally(() => { window.location.href = "../index.html"; });
      };
    });

    const edit = document.querySelector("#edit-profile");
    if (edit) edit.onclick = () => {
      if (!user) { window.location.href = "connexion.html"; return; }
      pendingAvatarDataUrl = undefined;
      const form = document.querySelector("#edit-profile-form");
      form.elements.bio.value = user.bio || "";
      form.elements.interests.value = (user.interests || []).join(", ");
      form.elements.profileVisibility.value = user.profileVisibility || "students";
      document.querySelector("#avatar-editor-preview").innerHTML = avatarMarkup();
      document.querySelector("#profile-photo-input").value = "";
      document.querySelector("#edit-modal").hidden = false;
    };
  }

  function renderPost(post) {
    const photos = (post.photos || []).map((photo) => `<img class="profile-post-photo" src="${api.escapeHtml(photo.dataUrl)}" alt="Photo de la publication" loading="lazy">`).join("");
    return `<article class="profile-post"><div class="profile-post-heading"><span class="avatar profile-post-avatar">${avatarMarkup()}</span><span><strong>${api.escapeHtml(post.name)}</strong><small>${api.escapeHtml(post.time || "Publication")}</small></span></div>${post.text ? `<p>${api.escapeHtml(post.text)}</p>` : ""}${photos ? `<div class="profile-post-photos">${photos}</div>` : ""}<div class="profile-post-summary"><span>❤️ ${Number(post.likes) || 0} réactions</span><span>${post.comments?.length || 0} commentaires</span></div></article>`;
  }

  function showPrivacy() {
    if (!user) {
      panel.innerHTML = `<div class="profile-empty"><span class="empty-icon">⌑</span><h3>Connecte-toi pour gérer la confidentialité.</h3><p>Tu pourras choisir qui voit ton profil et débloquer des comptes.</p><a href="connexion.html" class="button button-primary">Se connecter <span>↗</span></a></div>`;
      return;
    }

    blockedUsers = api.read("campusconnect.blockedUsers", []);
    const blockedMarkup = blockedUsers.length
      ? blockedUsers.map((blockedName) => `<div class="blocked-user-row"><span class="avatar">${api.escapeHtml(blockedName.split(" ").map((part) => part[0]).join("").slice(0,2))}</span><strong>${api.escapeHtml(blockedName)}</strong><button type="button" class="button button-outline unblock-button" data-unblock-user="${api.escapeHtml(blockedName)}">Débloquer</button></div>`).join("")
      : `<p class="privacy-note">Tu n’as bloqué aucun compte.</p>`;

    const privacyNote = api.isSupabaseConfigured() ? "Le réglage est enregistré avec ton profil." : "Le réglage est enregistré sur cet appareil.";
    panel.innerHTML = `<div class="privacy-panel"><section class="privacy-card"><span class="privacy-card-icon">⌑</span><div><h3>Visibilité de ton profil</h3><p>Choisis qui peut voir les informations de ton profil dans les listes de la communauté.</p><label class="field"><span>Qui peut voir mon profil ?</span><select id="privacy-page-select"><option value="students" ${user.profileVisibility !== "private" ? "selected" : ""}>Étudiants de l’UMECI</option><option value="private" ${user.profileVisibility === "private" ? "selected" : ""}>Moi uniquement</option></select></label><small class="privacy-note">${privacyNote}</small></div></section><section class="privacy-card blocked-list"><div><h3>Comptes bloqués <span class="rail-badge">${blockedUsers.length}</span></h3><p>Leurs publications sont masquées dans ton fil et les suggestions de cette maquette.</p>${blockedMarkup}</div></section></div>`;
  }

  function showTab(key) {
    tabs.forEach((tab) => {
      const active = tab.dataset.profileTab === key;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", String(active));
    });

    if (key === "about") {
      panel.innerHTML = `<div class="about-grid"><div class="about-item"><span>UNIVERSITÉ</span><strong>UMECI · Abidjan, Cocody</strong></div><div class="about-item"><span>FILIÈRE</span><strong>${api.escapeHtml(user?.program || "À compléter")}</strong></div><div class="about-item"><span>NIVEAU</span><strong>${api.escapeHtml(user?.year || "À compléter")}</strong></div><div class="about-item"><span>MATRICULE</span><strong>${user ? "Protégé · utilisé à l’inscription" : "Connecte-toi pour voir cette information"}</strong></div><div class="about-item about-interests"><span>CENTRES D’INTÉRÊT</span><strong>${api.escapeHtml((user?.interests || []).join(" · ") || "Ajoute tes centres d’intérêt au profil.")}</strong></div></div>`;
      return;
    }

    if (key === "saved") {
      if (!api.isSupabaseConfigured()) saved = api.read("campusconnect.saved", []);
      panel.innerHTML = saved.length ? `<div class="profile-empty"><span class="empty-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4z"/></svg></span><h3>${saved.length} publication${saved.length > 1 ? "s" : ""} enregistrée${saved.length > 1 ? "s" : ""}.</h3><p>Retrouve tes publications enregistrées depuis le fil d’actualité.</p><a href="../index.html" class="button button-primary">Retour au fil <span>↗</span></a></div>` : `<div class="profile-empty"><span class="empty-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4z"/></svg></span><h3>Rien d’enregistré pour le moment.</h3><p>Appuie sur le signet d’une publication pour la retrouver ici.</p><a href="../index.html" class="button button-primary">Découvrir le fil <span>↗</span></a></div>`;
      return;
    }

    if (key === "privacy") {
      showPrivacy();
      return;
    }

    const ownPosts = posts.filter(isOwnPost);
    panel.innerHTML = ownPosts.length
      ? `<div class="profile-post-list">${ownPosts.map(renderPost).join("")}</div>`
      : `<div class="profile-empty"><span class="empty-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 9h8m-8 4h8m-8 4h5"/></svg></span><h3>${user ? "Ta première publication t’attend." : "Connecte-toi pour voir tes publications."}</h3><p>${user ? "Partage une idée, une réussite ou un moment de ta vie étudiante." : "Ton profil et tes publications sont liés à ton compte local."}</p><a href="${user ? "../index.html" : "connexion.html"}" class="button button-primary">${user ? "Aller au fil" : "Se connecter"} <span>↗</span></a></div>`;
  }

  async function loadCloudProfileData() {
    if (!api.isSupabaseConfigured() || !user?.id) return;
    const client = await api.getSupabaseClient();
    const result = await client.from("posts")
      .select("id,author_id,body,created_at,post_photos(file_name,storage_path,sort_order),post_comments(id),post_reactions(emoji)")
      .eq("author_id", user.id).order("created_at", {ascending: false});
    if (result.error) throw result.error;
    const rows = [];
    for (const item of (result.data || [])) {
      const photos = [];
      for (const photo of (item.post_photos || []).sort((a, b) => a.sort_order - b.sort_order)) {
        const signed = await client.storage.from("post-photos").createSignedUrl(photo.storage_path, 86400);
        photos.push({name: photo.file_name, dataUrl: signed.data?.signedUrl || ""});
      }
      rows.push({
        id: item.id, ownerId: item.author_id, ownerMatricule: user.matricule,
        name: name, text: item.body, time: new Date(item.created_at).toLocaleDateString("fr-FR"),
        photos: photos, likes: (item.post_reactions || []).length, comments: item.post_comments || []
      });
    }
    posts = rows;
    const savedResult = await client.from("saved_posts").select("post_id");
    if (!savedResult.error) saved = (savedResult.data || []).map((item) => item.post_id);
    updateProfile();
    showTab(document.querySelector(".profile-tab.active")?.dataset.profileTab || "posts");
  }

  async function saveCloudProfile() {
    if (!api.isSupabaseConfigured() || !user?.id) return;
    const client = await api.getSupabaseClient();
    const result = await client.from("profiles").update({
      bio: user.bio,
      interests: user.interests || [],
      profile_visibility: user.profileVisibility || "students"
    }).eq("id", user.id);
    if (result.error) throw result.error;
  }

  async function compressAvatar(file) {
    if (file.size > 5 * 1024 * 1024) throw new Error("Choisis une photo de moins de 5 Mo.");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choisis une image JPEG, PNG ou WebP.");
    const bitmap = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.78));
    if (!blob || blob.size > 240 * 1024) throw new Error("Cette photo est encore trop lourde après réduction.");
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Impossible de lire cette photo."));
      reader.readAsDataURL(blob);
    });
  }

  function setAvatarPreview(dataUrl) {
    const preview = document.querySelector("#avatar-editor-preview");
    preview.innerHTML = dataUrl
      ? `<img class="avatar-photo" src="${api.escapeHtml(dataUrl)}" alt="Aperçu de ta photo de profil">`
      : api.escapeHtml(initials);
  }

  updateProfile();
  showTab("posts");
  if (api.isSupabaseConfigured() && user?.id) loadCloudProfileData().catch((error) => api.toast(error.message || "Impossible de charger ton profil partagé."));
  tabs.forEach((tab) => tab.addEventListener("click", () => showTab(tab.dataset.profileTab)));
  document.querySelectorAll("[data-close-modal]").forEach((button) => button.addEventListener("click", () => { document.querySelector("#edit-modal").hidden = true; }));
  document.querySelector("#edit-modal").addEventListener("click", (event) => { if (event.target.id === "edit-modal") event.currentTarget.hidden = true; });

  document.querySelector("#profile-photo-input").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      pendingAvatarDataUrl = await compressAvatar(file);
      setAvatarPreview(pendingAvatarDataUrl);
    } catch (error) {
      api.toast(error.message || "Impossible de modifier cette photo.");
    }
    event.target.value = "";
  });

  document.querySelector("#remove-profile-photo").addEventListener("click", () => {
    pendingAvatarDataUrl = "";
    setAvatarPreview("");
  });

  document.querySelector("#edit-profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!user) return;
    const formData = new FormData(event.currentTarget);
    user.bio = String(formData.get("bio") || "").trim();
    user.interests = String(formData.get("interests") || "").split(",").map((interest) => interest.trim()).filter(Boolean).slice(0, 8);
    user.profileVisibility = String(formData.get("profileVisibility") || "students");
    if (pendingAvatarDataUrl !== undefined) user.avatarDataUrl = pendingAvatarDataUrl;
    storeAccount();
    try {
      await saveCloudProfile();
      document.querySelector("#edit-modal").hidden = true;
      updateProfile();
      showTab(document.querySelector(".profile-tab.active")?.dataset.profileTab || "posts");
      api.toast(api.isSupabaseConfigured() ? "Ton profil a été mis à jour dans la communauté." : "Ton profil et tes réglages ont été enregistrés sur cet appareil.");
    } catch (error) { api.toast(error.message || "Impossible d’enregistrer ton profil."); }
  });

  panel.addEventListener("change", async (event) => {
    if (event.target.id !== "privacy-page-select" || !user) return;
    user.profileVisibility = event.target.value;
    storeAccount();
    try {
      await saveCloudProfile();
      api.toast("La visibilité de ton profil a été mise à jour.");
    } catch (error) { api.toast(error.message || "Impossible d’enregistrer ce réglage."); }
  });

  panel.addEventListener("click", (event) => {
    const button = event.target.closest("[data-unblock-user]");
    if (!button) return;
    blockedUsers = blockedUsers.filter((blockedName) => blockedName !== button.dataset.unblockUser);
    api.write("campusconnect.blockedUsers", blockedUsers);
    showPrivacy();
    api.toast(`${button.dataset.unblockUser} a été débloqué·e.`);
  });

  document.querySelector("[data-profile-menu]").addEventListener("click", () => {
    if (user) {
      const choice = window.confirm("Se déconnecter de CampusConnect ?");
      if (choice) { api.signOut().then(() => { window.location.href = "../index.html"; }).catch(() => { localStorage.removeItem("campusconnect.session"); window.location.href = "../index.html"; }); }
    } else api.toast("Connecte-toi pour accéder aux options du profil.");
  });
})();
