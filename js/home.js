(function () {
  const api = window.CampusConnect;
  const POSTS_KEY = "campusconnect.posts";
  const SAVED_KEY = "campusconnect.saved";
  const MAX_PHOTOS = 3;
  const MAX_FILE_SIZE = 8 * 1024 * 1024;
  const PHOTO_TARGET_SIZE = 240 * 1024;

  const stories = [
    {name: "Ta story", initials: "+", add: true}, {name: "Aïcha", initials: "AK"}, {name: "Jean-Marc", initials: "JM"},
    {name: "Salomé", initials: "SN"}, {name: "Koffi", initials: "KT"}, {name: "Mariam", initials: "MD"}
  ];
  const suggestions = [
    {name: "Aïcha Koné", meta: "Marketing · 3ème année", initials: "AK", color: ""},
    {name: "Jean-Marc Yao", meta: "Informatique · 2ème année", initials: "JY", color: "avatar-green"},
    {name: "Salomé N’Guessan", meta: "Communication · 1ère année", initials: "SN", color: "avatar-rose"}
  ];
  const initialPosts = [
    {id: "welcome-1", name: "Maya Kouassi", ownerMatricule: "24UMC1042", program: "Communication · 2ème année", initials: "MK", color: "avatar-gold", time: "Il y a 24 min", text: "Petit rappel : les idées les plus folles deviennent souvent les meilleurs projets quand on les partage. Qui serait partant·e pour monter un club créatif à l’UMECI ? ✨", tags: ["#VieÉtudiante", "#ProjetCampus"], likes: 24, comments: [{name: "Aïcha Koné", text: "Partante à 100 % ! On en parle après les cours ?"}], following: true, art: "library", artLabel: "LES IDÉES PRENNENT VIE ICI", liked: false},
    {id: "welcome-2", name: "Samuel Traoré", program: "Informatique · 3ème année", initials: "ST", color: "avatar-blue", time: "Il y a 1 h", text: "Super moment à la rencontre des associations ce matin. Merci à toutes les personnes venues découvrir nos projets. La prochaine rencontre, c’est samedi !", tags: ["#AssociationsUMECI", "#Campus"], likes: 18, comments: [], following: false, art: "event", artLabel: "RENCONTRE DES ASSOCIATIONS", liked: false}
  ];

  let posts = api.read(POSTS_KEY, null) || initialPosts;
  let filter = "all";
  let sortMode = 0;
  let search = "";
  let followed = new Set(api.read("campusconnect.following", []));
  let saved = new Set(api.read(SAVED_KEY, []));
  let blockedUsers = new Set(api.read("campusconnect.blockedUsers", []));
  let eventRsvps = new Set(api.read("campusconnect.eventRsvps", []));
  let activeEditPostId = null;
  let pendingReportPostId = null;
  const reactionOptions = ["❤️", "😂", "👏", "💡", "🎉"];
  let selectedPhotos = [];
  let viewerPhotos = [];
  let viewerIndex = 0;
  let viewerReturnFocus = null;

  function persistPosts() {
    if (!api.isSupabaseConfigured()) api.write(POSTS_KEY, posts);
  }

  function initialsFromName(firstName, lastName) {
    return ((firstName || "")[0] || "") + ((lastName || "")[0] || "");
  }

  function relativePostTime(value) {
    const minutes = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 60000));
    if (minutes < 60) return "Il y a " + minutes + " min";
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return "Il y a " + hours + " h";
    return "Il y a " + Math.floor(hours / 24) + " j";
  }

  async function mapCloudPost(row, client) {
    const author = row.author || {};
    const profileName = ((author.first_name || "") + " " + (author.last_name || "")).trim() || "Étudiant·e UMECI";
    const commentRows = row.comments || [];
    const mappedComments = commentRows.map(function (comment) {
      const commentAuthor = comment.author || {};
      return {
        id: comment.id, parentId: comment.parent_id || null,
        name: ((commentAuthor.first_name || "") + " " + (commentAuthor.last_name || "")).trim() || "Étudiant·e",
        initials: initialsFromName(commentAuthor.first_name, commentAuthor.last_name),
        text: comment.body, replies: []
      };
    });
    const roots = mappedComments.filter(function (comment) { return !comment.parentId; });
    mappedComments.filter(function (comment) { return comment.parentId; }).forEach(function (reply) {
      const parent = roots.find(function (comment) { return comment.id === reply.parentId; });
      if (parent) parent.replies.push(reply);
    });
    const counts = {};
    let userReaction = "";
    const userId = api.getSession()?.id;
    (row.reactions || []).forEach(function (reaction) {
      counts[reaction.emoji] = (counts[reaction.emoji] || 0) + 1;
      if (reaction.user_id === userId) userReaction = reaction.emoji;
    });
    const photos = [];
    for (const photo of (row.photos || []).sort(function (a, b) { return a.sort_order - b.sort_order; })) {
      const signed = await client.storage.from("post-photos").createSignedUrl(photo.storage_path, 86400);
      photos.push({name: photo.file_name, dataUrl: signed.data?.signedUrl || "", storagePath: photo.storage_path});
    }
    return {
      id: row.id, ownerId: row.author_id, name: profileName,
      program: [author.program, author.year].filter(Boolean).join(" · ") || "Étudiant·e UMECI",
      initials: initialsFromName(author.first_name, author.last_name).toUpperCase() || "É",
      avatarDataUrl: "", time: relativePostTime(row.created_at),
      text: row.body, tags: row.tags || [], photos: photos,
      reactions: counts, likes: Object.values(counts).reduce(function (total, count) { return total + count; }, 0),
      userReaction: userReaction, comments: roots, following: false, liked: Boolean(userReaction)
    };
  }

  async function loadCloudPosts() {
    const client = await api.getSupabaseClient();
    if (!client) return false;
    const sessionResult = await client.auth.getSession();
    if (!sessionResult.data.session) return false;
    const query = "id,author_id,body,tags,created_at,author:profiles!posts_author_id_fkey(first_name,last_name,program,year),photos:post_photos(id,storage_path,file_name,sort_order),comments:post_comments(id,author_id,parent_id,body,created_at,author:profiles!post_comments_author_id_fkey(first_name,last_name)),reactions:post_reactions(user_id,emoji)";
    const result = await client.from("posts").select(query).order("created_at", {ascending: false}).limit(40);
    if (result.error) throw result.error;
    posts = await Promise.all((result.data || []).map(function (row) { return mapCloudPost(row, client); }));
    const savedResult = await client.from("saved_posts").select("post_id");
    if (!savedResult.error) saved = new Set((savedResult.data || []).map(function (item) { return item.post_id; }));
    renderPosts();
    return true;
  }

  async function publishCloudPost(text, photos) {
    const client = await api.getSupabaseClient();
    const auth = await client.auth.getUser();
    const user = auth.data.user;
    if (auth.error || !user) throw new Error("Reconnecte-toi avant de publier.");
    const postId = crypto.randomUUID();
    const inserted = await client.from("posts").insert({id: postId, author_id: user.id, body: text, tags: ["#CampusConnect"]});
    if (inserted.error) throw inserted.error;
    const uploaded = [];
    try {
      for (let index = 0; index < photos.length; index += 1) {
        const photo = photos[index];
        const blob = await (await fetch(photo.dataUrl)).blob();
        const path = user.id + "/" + postId + "/" + index + ".webp";
        const upload = await client.storage.from("post-photos").upload(path, blob, {contentType: "image/webp", upsert: false});
        if (upload.error) throw upload.error;
        uploaded.push(path);
        const savedPhoto = await client.from("post_photos").insert({post_id: postId, storage_path: path, file_name: photo.name, sort_order: index});
        if (savedPhoto.error) throw savedPhoto.error;
      }
    } catch (error) {
      if (uploaded.length) await client.storage.from("post-photos").remove(uploaded);
      await client.from("posts").delete().eq("id", postId);
      throw error;
    }
    await loadCloudPosts();
  }

  async function updateCloudPost(post) {
    const client = await api.getSupabaseClient();
    const result = await client.from("posts").update({body: post.text, updated_at: new Date().toISOString()}).eq("id", post.id);
    if (result.error) throw result.error;
    await loadCloudPosts();
  }

  async function deleteCloudPost(post) {
    const client = await api.getSupabaseClient();
    const paths = (post.photos || []).map(function (photo) { return photo.storagePath; }).filter(Boolean);
    if (paths.length) {
      const removed = await client.storage.from("post-photos").remove(paths);
      if (removed.error) throw removed.error;
    }
    const result = await client.from("posts").delete().eq("id", post.id);
    if (result.error) throw result.error;
  }

  async function setCloudReaction(post, emoji) {
    const client = await api.getSupabaseClient();
    const auth = await client.auth.getUser();
    if (auth.error || !auth.data.user) throw new Error("Reconnecte-toi avant de réagir à une publication.");
    if (post.userReaction === emoji) {
      const removed = await client.from("post_reactions").delete().eq("post_id", post.id).eq("user_id", auth.data.user.id);
      if (removed.error) throw removed.error;
    } else if (post.userReaction) {
      const changed = await client.from("post_reactions").update({emoji: emoji}).eq("post_id", post.id).eq("user_id", auth.data.user.id);
      if (changed.error) throw changed.error;
    } else {
      const saved = await client.from("post_reactions").insert({post_id: post.id, user_id: auth.data.user.id, emoji: emoji});
      if (saved.error) throw saved.error;
    }
    await loadCloudPosts();
  }

  async function addCloudComment(post, text, parentId) {
    const client = await api.getSupabaseClient();
    const auth = await client.auth.getUser();
    const result = await client.from("post_comments").insert({post_id: post.id, author_id: auth.data.user.id, parent_id: parentId || null, body: text});
    if (result.error) throw result.error;
    await loadCloudPosts();
    const refreshedPost = posts.find(function (item) { return item.id === post.id; });
    if (refreshedPost) { refreshedPost.showComments = true; renderPosts(); }
  }

  async function toggleCloudSaved(post) {
    const client = await api.getSupabaseClient();
    const auth = await client.auth.getUser();
    if (saved.has(post.id)) {
      const result = await client.from("saved_posts").delete().eq("post_id", post.id).eq("user_id", auth.data.user.id);
      if (result.error) throw result.error;
      saved.delete(post.id);
    } else {
      const result = await client.from("saved_posts").insert({post_id: post.id, user_id: auth.data.user.id});
      if (result.error) throw result.error;
      saved.add(post.id);
    }
    renderPosts();
  }

  function avatarClass(color) {
    return color ? ` ${color}` : "";
  }

  function showMotion(elements) {
    if (!elements.length) return;
    document.body.classList.add("motion-ready");

    elements.forEach((element, index) => {
      if (element.dataset.motionReady) return;
      element.dataset.motionReady = "true";
      element.dataset.motion = "";
      if (element.classList.contains("story")) {
        element.style.setProperty("--motion-delay", `${Math.min(index, 5) * 45}ms`);
      }

      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) {
        element.classList.add("is-visible");
      } else {
        motionObserver.observe(element);
      }
    });
  }

  const motionObserver = "IntersectionObserver" in window
    ? new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          motionObserver.unobserve(entry.target);
        });
      }, {threshold: 0.12, rootMargin: "0px 0px -16px 0px"})
    : null;

  function renderStories() {
    const container = document.querySelector("#stories-list");
    container.innerHTML = stories.map((story) => {
      const message = story.add
        ? "Les stories seront bientôt disponibles sur CampusConnect."
        : `Story de ${api.escapeHtml(story.name)} : les stories arrivent bientôt.`;
      return `<button type="button" class="story${story.add ? " story-add" : ""}" data-toast="${api.escapeHtml(message)}"><span class="story-ring"><span class="story-avatar">${api.escapeHtml(story.initials)}</span></span><span class="story-name">${api.escapeHtml(story.name)}</span></button>`;
    }).join("");
    showMotion([...container.querySelectorAll(".story")]);
  }

  function renderSuggestions() {
    document.querySelector("#suggestions-list").innerHTML = suggestions.filter((person) => !blockedUsers.has(person.name)).map((person) => {
      const index = suggestions.indexOf(person);
      const isFollowing = followed.has(person.name);
      return `<div class="suggestion-row"><span class="avatar suggestion-avatar${avatarClass(person.color)}">${api.escapeHtml(person.initials)}</span><span class="suggestion-copy"><strong>${api.escapeHtml(person.name)}</strong><small>${api.escapeHtml(person.meta)}</small></span><button class="follow-button${isFollowing ? " following" : ""}" type="button" data-follow-index="${index}">${isFollowing ? "Suivi ✓" : "Suivre +"}</button></div>`;
    }).join("");
  }

  function renderPostPhotos(post) {
    if (!Array.isArray(post.photos) || !post.photos.length) return "";
    const count = Math.min(post.photos.length, MAX_PHOTOS);
    const photos = post.photos.slice(0, MAX_PHOTOS).map((photo, index) => {
      const photoName = photo.name || `photo ${index + 1}`;
      return `<button type="button" class="post-photo" data-photo-view data-photo-index="${index}" aria-label="Agrandir ${api.escapeHtml(photoName)}"><img src="${api.escapeHtml(photo.dataUrl)}" alt="Photo de ${api.escapeHtml(post.name)} : ${api.escapeHtml(photoName)}" loading="lazy" decoding="async"><span class="photo-zoom-hint">Agrandir ↗</span></button>`;
    }).join("");
    return `<div class="post-gallery" data-photo-count="${count}">${photos}</div><div class="post-image-caption"><strong>${count} photo${count > 1 ? "s" : ""} partagée${count > 1 ? "s" : ""}</strong><span>Communauté UMECI</span></div>`;
  }

  function postMarkup(post) {
    const comments = post.comments || [];
    comments.forEach((comment, index) => {
      comment.id ||= `${post.id}-comment-${index + 1}`;
      comment.replies ||= [];
    });
    const photos = renderPostPhotos(post);
    const art = post.art
      ? `<div class="post-art art-${api.escapeHtml(post.art)}"><span class="art-label">${api.escapeHtml(post.artLabel || "")}</span></div><div class="post-image-caption"><strong>Un campus qui s’inspire.</strong><span>Communauté UMECI</span></div>`
      : "";
    const ownPost = isOwnPost(post);
    const reactionCounts = post.reactions || {"❤️": Number(post.likes) || 0};
    const reactionTotal = Object.values(reactionCounts).reduce((total, count) => total + (Number(count) || 0), 0);
    const reactionPicker = reactionOptions.map((emoji) => `<button type="button" data-reaction="${emoji}" aria-label="Réagir ${emoji}">${emoji}</button>`).join("");
    const commentCount = comments.reduce((total, comment) => total + 1 + (comment.replies?.length || 0), 0);
    const commentMarkup = comments.map((comment) => `<div class="comment-thread" data-comment-id="${api.escapeHtml(comment.id)}">
      <div class="comment-row"><span class="avatar comment-avatar">${api.escapeHtml(comment.initials || (comment.name || "É").split(" ").map((word) => word[0]).join("").slice(0,2))}</span><div class="comment-bubble"><strong>${api.escapeHtml(comment.name)}</strong>${api.escapeHtml(comment.text)}<button class="reply-button" type="button" data-reply-toggle>Répondre</button></div></div>
      ${(comment.replies || []).map((reply) => `<div class="comment-row comment-reply"><span class="avatar comment-avatar">${api.escapeHtml(reply.initials || (reply.name || "É").split(" ").map((word) => word[0]).join("").slice(0,2))}</span><div class="comment-bubble"><strong>${api.escapeHtml(reply.name)}</strong>${api.escapeHtml(reply.text)}</div></div>`).join("")}
      ${comment.showReplyForm ? `<form class="comment-form reply-form" data-reply-form><input name="reply" maxlength="240" aria-label="Répondre à ${api.escapeHtml(comment.name)}" placeholder="Écrire une réponse…"><button type="submit">Envoyer</button></form>` : ""}
    </div>`).join("");
    const menuItems = ownPost
      ? `<button type="button" data-edit-post>Modifier la publication</button><button type="button" class="menu-danger" data-delete-post>Supprimer la publication</button>`
      : `<button type="button" data-report-post>Signaler la publication</button><button type="button" class="menu-danger" data-block-post>Bloquer ${api.escapeHtml(post.name)}</button>`;
    const avatar = post.avatarDataUrl
      ? `<img class="avatar-photo" src="${api.escapeHtml(post.avatarDataUrl)}" alt="">`
      : api.escapeHtml(post.initials || api.initials(post));

    return `<article class="post-card" data-post-id="${api.escapeHtml(post.id)}" data-motion>
      <div class="post-head"><span class="avatar post-avatar${avatarClass(post.color)}">${avatar}</span><div class="post-byline"><div class="post-name-row"><span class="post-name">${api.escapeHtml(post.name)}</span><span class="post-verified" title="Matricule au format déclaré">UMECI</span></div><div class="post-meta">${api.escapeHtml(post.program || "Étudiant·e UMECI")} <span>·</span> ${api.escapeHtml(post.time || "À l’instant")}</div></div><div class="post-menu-wrap"><button class="post-more" type="button" aria-label="Options de la publication" aria-expanded="false" data-post-more>···</button><div class="post-menu" data-post-menu hidden>${menuItems}</div></div></div>
      ${post.text ? `<p class="post-copy">${api.escapeHtml(post.text)}</p>` : ""}
      ${photos || art}
      <div class="post-tags">${(post.tags || []).map((tag) => `<span class="post-tag">${api.escapeHtml(tag)}</span>`).join("")}</div>
      <div class="post-actions"><div class="post-reaction-area"><button class="post-action reaction-trigger${post.userReaction ? " reacted" : ""}" type="button" data-reaction-trigger aria-label="Choisir une réaction"><span>${post.userReaction || "🤍"}</span><span>${reactionTotal}</span></button><div class="reaction-picker" data-reaction-picker hidden>${reactionPicker}</div></div><button class="post-action" type="button" data-comments><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l-2 2v-9.5A7.5 7.5 0 0 1 10.5 4h2A7.5 7.5 0 0 1 20 11.5z"/></svg><span>${commentCount || "Répondre"}</span></button><button class="post-action${saved.has(post.id) ? " saved" : ""}" type="button" data-save><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h12v17l-6-4-6 4z"/></svg><span>${saved.has(post.id) ? "Enregistré" : "Enregistrer"}</span></button><button class="post-action share-action" type="button" data-share><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V4m-4 4 4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/></svg><span>Partager</span></button></div>
      ${post.showComments ? `<div class="post-comments">${commentMarkup}<form class="comment-form" data-comment-form><input name="comment" maxlength="240" aria-label="Écrire un commentaire" placeholder="Ajouter un commentaire…"><button type="submit">Envoyer</button></form></div>` : ""}
    </article>`;
  }

  function isOwnPost(post) {
    const user = api.getSession();
    if (!user) return false;
    return (post.ownerId && post.ownerId === user.id) || post.ownerMatricule === user.matricule || post.name === `${user.firstName} ${user.lastName}`;
  }

  function renderPosts() {
    let visible = posts.filter((post) => {
      const matchesFilter = !blockedUsers.has(post.name) && (filter === "all" || post.following || followed.has(post.name));
      const content = `${post.name} ${post.program} ${post.text} ${(post.tags || []).join(" ")}`.toLowerCase();
      return matchesFilter && content.includes(search.toLowerCase());
    });
    if (sortMode === 1) visible.sort((a, b) => (b.likes || 0) - (a.likes || 0));
    if (sortMode === 2) visible.reverse();

    const container = document.querySelector("#feed-posts");
    container.innerHTML = visible.length
      ? visible.map(postMarkup).join("")
      : `<div class="no-results"><strong>Rien à afficher pour l’instant.</strong>${search ? "Essaie un autre mot-clé." : "Les publications de tes abonnements apparaîtront ici."}</div>`;
    showMotion([...container.querySelectorAll(".post-card")]);
  }

  function renderPhotoPreviews() {
    const container = document.querySelector("#photo-previews");
    container.innerHTML = selectedPhotos.map((photo, index) => `<div class="photo-preview"><img src="${api.escapeHtml(photo.previewUrl)}" alt="Aperçu de ${api.escapeHtml(photo.file.name)}"><span class="photo-preview-name">${api.escapeHtml(photo.file.name)}</span><button class="photo-remove" type="button" data-remove-photo="${index}" aria-label="Retirer ${api.escapeHtml(photo.file.name)}">×</button></div>`).join("");
    document.querySelector("#photo-count").textContent = `${selectedPhotos.length} / ${MAX_PHOTOS}`;
  }

  function addPhotos(fileList) {
    const incoming = [...fileList];
    let added = 0;
    let rejected = 0;

    for (const file of incoming) {
      if (selectedPhotos.length >= MAX_PHOTOS) {
        rejected += 1;
        continue;
      }
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        api.toast(`${file.name} : choisis un fichier JPEG, PNG ou WebP.`);
        continue;
      }
      if (file.size > MAX_FILE_SIZE) {
        api.toast(`${file.name} dépasse la limite de 8 Mo.`);
        continue;
      }
      const duplicate = selectedPhotos.some((photo) => photo.file.name === file.name && photo.file.size === file.size && photo.file.lastModified === file.lastModified);
      if (duplicate) continue;
      selectedPhotos.push({file, previewUrl: URL.createObjectURL(file)});
      added += 1;
    }

    if (rejected) api.toast(`Une publication peut contenir jusqu’à ${MAX_PHOTOS} photos.`);
    if (added) renderPhotoPreviews();
    document.querySelector("#photo-input").value = "";
  }

  async function loadImage(file) {
    if (typeof window.createImageBitmap === "function") return window.createImageBitmap(file);

    const url = URL.createObjectURL(file);
    try {
      return await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve({width: image.naturalWidth, height: image.naturalHeight, image, close: () => URL.revokeObjectURL(url)});
        image.onerror = () => reject(new Error(`Impossible d’ouvrir ${file.name}.`));
        image.src = url;
      });
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  function canvasToWebp(canvas, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Cette photo ne peut pas être compressée sur ce navigateur.")), "image/webp", quality);
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Impossible de préparer cette photo."));
      reader.readAsDataURL(blob);
    });
  }

  async function compressPhoto(file) {
    const bitmap = await loadImage(file);
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", {alpha: false});
    if (!context) {
      bitmap.close?.();
      throw new Error("La compression d’image n’est pas disponible dans ce navigateur.");
    }

    let scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
    let blob = null;
    try {
      for (let attempt = 0; attempt < 7; attempt += 1) {
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        context.drawImage(bitmap.image || bitmap, 0, 0, canvas.width, canvas.height);
        const qualities = [0.82, 0.74, 0.67, 0.61, 0.56, 0.52, 0.48];
        blob = await canvasToWebp(canvas, qualities[attempt]);
        if (blob.size <= PHOTO_TARGET_SIZE) break;
        if (attempt === 2 || attempt === 4) scale *= 0.82;
      }
    } finally {
      bitmap.close?.();
    }

    if (!blob || blob.size > 360 * 1024) {
      throw new Error(`${file.name} est trop grande après compression. Essaie une image plus petite.`);
    }
    return {name: file.name, dataUrl: await blobToDataUrl(blob)};
  }

  function openComposer() {
    if (!api.getSession()) {
      api.toast("Connecte-toi ou crée un compte pour publier.");
      return;
    }
    document.querySelector("#composer-modal").hidden = false;
    document.querySelector("#composer-text").focus();
  }

  function closeComposer() {
    document.querySelector("#composer-modal").hidden = true;
  }

  function clearPhotoSelection() {
    selectedPhotos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    selectedPhotos = [];
    renderPhotoPreviews();
  }

  function updatePhotoViewer() {
    const photo = viewerPhotos[viewerIndex];
    if (!photo) return;
    const image = document.querySelector("#photo-viewer-image");
    image.src = photo.dataUrl;
    image.alt = photo.name || "Photo d’une publication UMECI";
    document.querySelector("#photo-viewer-position").textContent = `${viewerIndex + 1} / ${viewerPhotos.length} · ${photo.name || "Photo du campus"}`;
  }

  function openPhotoViewer(photos, index, sourceButton) {
    if (!photos?.length) return;
    viewerPhotos = photos;
    viewerIndex = index;
    viewerReturnFocus = sourceButton;
    updatePhotoViewer();
    document.querySelector("#photo-viewer").hidden = false;
    document.querySelector("#photo-viewer-close").focus();
  }

  function closePhotoViewer() {
    document.querySelector("#photo-viewer").hidden = true;
    viewerPhotos = [];
    viewerReturnFocus?.focus?.();
    viewerReturnFocus = null;
  }

  function movePhotoViewer(direction) {
    if (!viewerPhotos.length) return;
    viewerIndex = (viewerIndex + direction + viewerPhotos.length) % viewerPhotos.length;
    updatePhotoViewer();
  }

  function refreshEventButtons() {
    document.querySelectorAll("[data-event-save]").forEach((button) => {
      const eventId = button.dataset.eventId;
      const joined = eventRsvps.has(eventId);
      button.classList.toggle("saved", joined);
      button.setAttribute("aria-pressed", String(joined));
      button.setAttribute("aria-label", joined ? "Annuler ma participation" : "Participer à l’événement");
      button.textContent = joined ? "Inscrit ✓" : "Participer";
      const attendeeCount = document.querySelector(`[data-event-attendees="${eventId}"]`);
      if (attendeeCount) {
        const baseCount = Number(attendeeCount.dataset.baseCount || attendeeCount.dataset.count || 0);
        attendeeCount.dataset.baseCount = String(baseCount);
        attendeeCount.textContent = `${baseCount + (joined ? 1 : 0)} étudiants intéressés`;
      }
    });
  }

  function closeExtraModals() {
    document.querySelector("#edit-post-modal").hidden = true;
    document.querySelector("#report-post-modal").hidden = true;
  }

  renderStories();
  renderSuggestions();
  renderPosts();
  if (api.isSupabaseConfigured()) loadCloudPosts().catch(function (error) { api.toast(error.message || "Impossible de charger le fil partagé."); });
  refreshEventButtons();
  showMotion([...document.querySelectorAll(".welcome-banner,.composer-card,.campus-status,.event-card,.rail-quote")]);

  document.querySelectorAll("[data-open-composer]").forEach((button) => button.addEventListener("click", openComposer));
  document.querySelectorAll("[data-close-modal]").forEach((button) => button.addEventListener("click", closeComposer));
  document.querySelector("#composer-modal").addEventListener("click", (event) => {
    if (event.target.id === "composer-modal") closeComposer();
  });
  document.querySelectorAll("[data-close-extra-modal]").forEach((button) => button.addEventListener("click", closeExtraModals));
  document.querySelectorAll("#edit-post-modal,#report-post-modal").forEach((modal) => modal.addEventListener("click", (event) => {
    if (event.target === modal) modal.hidden = true;
  }));
  document.querySelector("#edit-post-text").addEventListener("input", (event) => {
    document.querySelector("#edit-post-count").textContent = `${event.target.value.length} / 500`;
  });
  document.querySelector("#edit-post-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const post = posts.find((item) => item.id === activeEditPostId);
    if (!post || !isOwnPost(post)) return;
    const text = document.querySelector("#edit-post-text").value.trim();
    if (!text && !post.photos?.length) {
      api.toast("Garde un message ou une photo dans la publication.");
      return;
    }
    post.text = text;
    post.time = "Modifié à l’instant";
    try {
      if (api.isSupabaseConfigured()) await updateCloudPost(post);
      else { persistPosts(); renderPosts(); }
      activeEditPostId = null;
      closeExtraModals();
      api.toast("Ta publication a été modifiée.");
    } catch (error) { api.toast(error.message || "Impossible de modifier cette publication."); }
  });
  document.querySelector("#report-post-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const post = posts.find((item) => item.id === pendingReportPostId);
    if (!post) return;
    const formData = new FormData(event.currentTarget);
    const report = {post_id: post.id, reporter_id: api.getSession()?.id, reason: formData.get("reason"), details: String(formData.get("details") || "").trim()};
    try {
      if (api.isSupabaseConfigured()) {
        const client = await api.getSupabaseClient();
        const result = await client.from("post_reports").insert(report);
        if (result.error) throw result.error;
      } else {
        const reports = api.read("campusconnect.reports", []);
        reports.push(Object.assign({}, report, {reportedAt: new Date().toISOString()}));
        api.write("campusconnect.reports", reports);
      }
      event.currentTarget.reset();
      pendingReportPostId = null;
      closeExtraModals();
      api.toast(api.isSupabaseConfigured() ? "Merci. Le signalement a été enregistré." : "Merci. Le signalement a été noté sur cet appareil.");
    } catch (error) { api.toast(error.message || "Impossible d’envoyer le signalement."); }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeComposer();
      closePhotoViewer();
      closeExtraModals();
      document.querySelector(".search-box")?.classList.remove("search-open");
    }
    if (!document.querySelector("#photo-viewer").hidden && event.key === "ArrowRight") movePhotoViewer(1);
    if (!document.querySelector("#photo-viewer").hidden && event.key === "ArrowLeft") movePhotoViewer(-1);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      document.querySelector(".search-box")?.classList.add("search-open");
      document.querySelector("#feed-search").focus();
    }
  });

  document.querySelector("#photo-viewer").addEventListener("click", (event) => {
    if (event.target.id === "photo-viewer") closePhotoViewer();
  });
  document.querySelector("#photo-viewer-close").addEventListener("click", closePhotoViewer);
  document.querySelector("#photo-viewer-prev").addEventListener("click", () => movePhotoViewer(-1));
  document.querySelector("#photo-viewer-next").addEventListener("click", () => movePhotoViewer(1));

  document.querySelector(".search-box").addEventListener("click", (event) => {
    if (window.matchMedia("(max-width: 760px)").matches) {
      event.currentTarget.classList.add("search-open");
      document.querySelector("#feed-search").focus();
    }
  });

  const photoInput = document.querySelector("#photo-input");
  const dropzone = document.querySelector("#photo-dropzone");
  photoInput.addEventListener("change", (event) => addPhotos(event.target.files));
  ["dragenter", "dragover"].forEach((name) => dropzone.addEventListener(name, (event) => {
    event.preventDefault();
    dropzone.classList.add("is-dragover");
  }));
  ["dragleave", "drop"].forEach((name) => dropzone.addEventListener(name, (event) => {
    event.preventDefault();
    dropzone.classList.remove("is-dragover");
  }));
  dropzone.addEventListener("drop", (event) => addPhotos(event.dataTransfer.files));
  document.querySelector("#photo-previews").addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-photo]");
    if (!button) return;
    const [removed] = selectedPhotos.splice(Number(button.dataset.removePhoto), 1);
    if (removed) URL.revokeObjectURL(removed.previewUrl);
    renderPhotoPreviews();
  });
  document.querySelector("#composer-text").addEventListener("input", (event) => {
    document.querySelector("#composer-count").textContent = `${event.target.value.length} / 500`;
  });

  document.querySelector("#publish-post").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    const text = document.querySelector("#composer-text").value.trim();
    if (!text && !selectedPhotos.length) {
      api.toast("Ajoute un message ou une photo avant de publier.");
      document.querySelector("#composer-text").focus();
      return;
    }

    const user = api.getSession();
    if (!user) {
      api.toast("Reconnecte-toi pour publier.");
      closeComposer();
      return;
    }

    button.disabled = true;
    button.textContent = selectedPhotos.length ? "Préparation des photos…" : "Publication…";
    try {
      const photos = [];
      for (const photo of selectedPhotos) photos.push(await compressPhoto(photo.file));

      if (api.isSupabaseConfigured()) {
        await publishCloudPost(text, photos);
        document.querySelector("#composer-text").value = "";
        document.querySelector("#composer-count").textContent = "0 / 500";
        clearPhotoSelection();
        closeComposer();
        filter = "all";
        document.querySelectorAll("[data-feed-filter]").forEach((tab) => {
          const active = tab.dataset.feedFilter === "all";
          tab.classList.toggle("active", active);
          tab.setAttribute("aria-selected", String(active));
        });
        renderPosts();
        api.toast("Ta publication est partagée avec la communauté.");
        document.querySelector(".feed-toolbar").scrollIntoView({behavior: "smooth", block: "start"});
        return;
      }
      const post = {
        id: `post-${Date.now()}`,
        name: `${user.firstName} ${user.lastName}`,
        program: `${user.program || "Étudiant·e"} · ${user.year || "UMECI"}`,
        initials: api.initials(user),
        ownerMatricule: user.matricule,
        avatarDataUrl: user.avatarDataUrl || "",
        time: "À l’instant",
        text,
        tags: ["#CampusConnect"],
        photos,
        likes: 0,
        comments: [],
        following: true,
        liked: false
      };

      posts.unshift(post);
      try {
        persistPosts();
      } catch (error) {
        posts.shift();
        throw new Error("L’espace de stockage est plein. Essaie de publier moins de photos ou de supprimer de vieux éléments du navigateur.");
      }

      document.querySelector("#composer-text").value = "";
      document.querySelector("#composer-count").textContent = "0 / 500";
      clearPhotoSelection();
      closeComposer();
      filter = "all";
      document.querySelectorAll("[data-feed-filter]").forEach((tab) => {
        const active = tab.dataset.feedFilter === "all";
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      renderPosts();
      api.toast("Ta publication est en ligne sur ce navigateur.");
      document.querySelector(".feed-toolbar").scrollIntoView({behavior: "smooth", block: "start"});
    } catch (error) {
      api.toast(error.message || "Impossible de publier. Réessaie avec une image plus légère.");
    } finally {
      button.disabled = false;
      button.innerHTML = 'Publier <span>↗</span>';
    }
  });

  document.querySelectorAll("[data-feed-filter]").forEach((tab) => tab.addEventListener("click", () => {
    filter = tab.dataset.feedFilter;
    document.querySelectorAll("[data-feed-filter]").forEach((item) => {
      const active = item === tab;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
    });
    renderPosts();
  }));

  document.querySelector("#feed-search").addEventListener("input", (event) => {
    search = event.target.value.trim();
    renderPosts();
  });

  document.querySelector("[data-sort-feed]").addEventListener("click", (event) => {
    sortMode = (sortMode + 1) % 3;
    event.currentTarget.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M7 12h10m-7 6h4"/></svg> ${["Les plus récents", "Les plus aimés", "Les plus anciens"][sortMode]} <span>⌄</span>`;
    renderPosts();
  });

  document.querySelector("#feed-posts").addEventListener("click", async (event) => {
    const card = event.target.closest("[data-post-id]");
    if (!card) return;
    const post = posts.find((item) => item.id === card.dataset.postId);
    if (!post) return;

    const photoButton = event.target.closest("[data-photo-view]");
    if (photoButton) {
      openPhotoViewer(post.photos || [], Number(photoButton.dataset.photoIndex), photoButton);
      return;
    }
    if (event.target.closest("[data-reaction-trigger]")) {
      const picker = card.querySelector("[data-reaction-picker]");
      picker.hidden = !picker.hidden;
      return;
    }
    const reactionButton = event.target.closest("[data-reaction]");
    if (reactionButton) {
      const user = api.getSession();
      if (!user) { api.toast("Connecte-toi pour réagir à une publication."); return; }
      const nextReaction = reactionButton.dataset.reaction;
      if (api.isSupabaseConfigured()) {
        try { await setCloudReaction(post, nextReaction); }
        catch (error) { api.toast(error.message || "Impossible d’enregistrer ta réaction."); }
        return;
      }
      const oldReaction = post.userReaction;
      post.reactions ||= {"❤️": Number(post.likes) || 0};
      if (oldReaction) post.reactions[oldReaction] = Math.max(0, (post.reactions[oldReaction] || 0) - 1);
      post.userReaction = oldReaction === nextReaction ? "" : nextReaction;
      if (post.userReaction) post.reactions[post.userReaction] = (post.reactions[post.userReaction] || 0) + 1;
      post.likes = Object.values(post.reactions).reduce((total, count) => total + (Number(count) || 0), 0);
      persistPosts();
      renderPosts();
      return;
    }
    if (event.target.closest("[data-post-more]")) {
      const button = event.target.closest("[data-post-more]");
      const menu = card.querySelector("[data-post-menu]");
      menu.hidden = !menu.hidden;
      button.setAttribute("aria-expanded", String(!menu.hidden));
      return;
    }
    if (event.target.closest("[data-edit-post]")) {
      if (!isOwnPost(post)) return;
      activeEditPostId = post.id;
      document.querySelector("#edit-post-text").value = post.text || "";
      document.querySelector("#edit-post-count").textContent = `${(post.text || "").length} / 500`;
      card.querySelector("[data-post-menu]").hidden = true;
      document.querySelector("#edit-post-modal").hidden = false;
      document.querySelector("#edit-post-text").focus();
      return;
    }
    if (event.target.closest("[data-delete-post]")) {
      if (!isOwnPost(post) || !window.confirm("Supprimer cette publication ?")) return;
      try {
        if (api.isSupabaseConfigured()) {
          await deleteCloudPost(post);
          posts = posts.filter((item) => item.id !== post.id);
        } else {
          posts = posts.filter((item) => item.id !== post.id);
          saved.delete(post.id);
          api.write(SAVED_KEY, [...saved]);
          persistPosts();
        }
        renderPosts();
        api.toast("La publication a été supprimée.");
      } catch (error) { api.toast(error.message || "Impossible de supprimer cette publication."); }
      return;
    }
    if (event.target.closest("[data-report-post]")) {
      pendingReportPostId = post.id;
      card.querySelector("[data-post-menu]").hidden = true;
      document.querySelector("#report-post-modal").hidden = false;
      document.querySelector("#report-post-form [name=reason]").focus();
      return;
    }
    if (event.target.closest("[data-block-post]")) {
      if (!window.confirm(`Bloquer ${post.name} ? Ses publications seront masquées dans ce navigateur.`)) return;
      blockedUsers.add(post.name);
      api.write("campusconnect.blockedUsers", [...blockedUsers]);
      renderPosts();
      renderSuggestions();
      api.toast(`${post.name} est maintenant bloqué·e dans ce navigateur.`);
      return;
    }
    if (event.target.closest("[data-comments]")) {
      post.showComments = !post.showComments;
      renderPosts();
      if (post.showComments) document.querySelector(`[data-post-id="${CSS.escape(post.id)}"] .comment-form input`)?.focus();
    }
    if (event.target.closest("[data-save]")) {
      if (api.isSupabaseConfigured()) {
        try {
          const wasSaved = saved.has(post.id);
          await toggleCloudSaved(post);
          api.toast(wasSaved ? "Publication retirée des enregistrés." : "Publication enregistrée.");
        } catch (error) { api.toast(error.message || "Impossible d’enregistrer cette publication."); }
        return;
      }
      saved.has(post.id) ? saved.delete(post.id) : saved.add(post.id);
      api.write(SAVED_KEY, [...saved]);
      renderPosts();
      api.toast(saved.has(post.id) ? "Publication enregistrée." : "Publication retirée des enregistrés.");
    }
    if (event.target.closest("[data-share]")) {
      const url = `${location.origin}${location.pathname}#${post.id}`;
      try {
        await navigator.clipboard.writeText(url);
        api.toast("Lien de la publication copié.");
      } catch {
        api.toast("Tu peux partager cette publication depuis le lien de la page.");
      }
    }
  });

  document.querySelector("#feed-posts").addEventListener("submit", async (event) => {
    const isReply = event.target.matches("[data-reply-form]");
    if (!isReply && !event.target.matches("[data-comment-form]")) return;
    event.preventDefault();
    const card = event.target.closest("[data-post-id]");
    const post = posts.find((item) => item.id === card.dataset.postId);
    const fieldName = isReply ? "reply" : "comment";
    const text = String(new FormData(event.target).get(fieldName) || "").trim();
    if (!text) return;
    const user = api.getSession();
    if (!user) {
      api.toast("Connecte-toi pour ajouter un commentaire.");
      return;
    }
    if (api.isSupabaseConfigured()) {
      const parentId = isReply ? event.target.closest("[data-comment-id]").dataset.commentId : null;
      event.target.reset();
      post.showComments = true;
      try {
        await addCloudComment(post, text, parentId);
        api.toast("Commentaire partagé.");
      } catch (error) { api.toast(error.message || "Impossible d’ajouter ce commentaire."); }
      return;
    }
    post.comments ||= [];
    const comment = {id: `comment-${Date.now()}`, name: `${user.firstName} ${user.lastName}`, initials: api.initials(user), avatarDataUrl: user.avatarDataUrl || "", text, replies: []};
    if (isReply) {
      const commentId = event.target.closest("[data-comment-id]").dataset.commentId;
      const parentComment = post.comments.find((item) => item.id === commentId);
      if (!parentComment) return;
      parentComment.replies ||= [];
      parentComment.replies.push(comment);
      parentComment.showReplyForm = false;
    } else {
      post.comments.push(comment);
    }
    post.showComments = true;
    persistPosts();
    renderPosts();
  });

  document.querySelector("#suggestions-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-follow-index]");
    if (!button) return;
    const person = suggestions[Number(button.dataset.followIndex)];
    followed.has(person.name) ? followed.delete(person.name) : followed.add(person.name);
    api.write("campusconnect.following", [...followed]);
    renderSuggestions();
    renderPosts();
  });

  document.querySelector("#feed-posts").addEventListener("click", (event) => {
    const replyButton = event.target.closest("[data-reply-toggle]");
    if (!replyButton) return;
    const card = replyButton.closest("[data-post-id]");
    const post = posts.find((item) => item.id === card?.dataset.postId);
    const commentId = replyButton.closest("[data-comment-id]")?.dataset.commentId;
    const comment = post?.comments?.find((item) => item.id === commentId);
    if (!comment) return;
    comment.showReplyForm = !comment.showReplyForm;
    renderPosts();
    if (comment.showReplyForm) document.querySelector(`[data-post-id="${CSS.escape(post.id)}"] [data-comment-id="${CSS.escape(comment.id)}"] .reply-form input`)?.focus();
  });

  document.querySelectorAll("[data-event-save]").forEach((button) => button.addEventListener("click", () => {
    const eventId = button.dataset.eventId;
    if (eventRsvps.has(eventId)) eventRsvps.delete(eventId);
    else eventRsvps.add(eventId);
    api.write("campusconnect.eventRsvps", [...eventRsvps]);
    refreshEventButtons();
    api.toast(eventRsvps.has(eventId) ? "Tu participes à cet événement." : "Ta participation a été annulée.");
  }));
})();
