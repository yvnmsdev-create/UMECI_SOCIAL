(function () {
  const api = window.CampusConnect;
  const JOINED_KEY = "campusconnect.joinedCommunities";
  const communityData = [
    {id: "debate-umeci", type: "association", title: "Club de débat UMECI", icon: "↗", color: "coral", count: 42, description: "Prendre la parole, écouter les autres et défendre ses idées dans une ambiance bienveillante.", tags: ["Prise de parole", "Rencontres", "Débats"]},
    {id: "umeci-digital", type: "association", title: "UMECI Digital Lab", icon: "✳", color: "mint", count: 36, description: "Un atelier étudiant pour apprendre, créer des projets numériques et partager ses compétences.", tags: ["Technologie", "Projets", "Ateliers"]},
    {id: "campus-photo", type: "association", title: "Photo & regards du campus", icon: "◉", color: "gold", count: 28, description: "Raconter la vie de l’UMECI en images et progresser ensemble derrière l’objectif.", tags: ["Photographie", "Créativité", "Campus"]},
    {id: "communication", type: "filiere", title: "Communication", icon: "C", color: "coral", count: 146, description: "Échange autour des médias, de la stratégie de marque, de la création et de la communication digitale.", tags: ["Création", "Médias", "Projets"]},
    {id: "informatique", type: "filiere", title: "Informatique", icon: "</>", color: "mint", count: 118, description: "Retrouve les étudiants en programmation, réseaux, systèmes et innovation numérique.", tags: ["Code", "Numérique", "Entraide"]},
    {id: "gestion", type: "filiere", title: "Gestion & marketing", icon: "↗", color: "gold", count: 164, description: "Partage des ressources et des idées en gestion, marketing, comptabilité et entrepreneuriat.", tags: ["Marketing", "Gestion", "Entreprendre"]},
    {id: "revision-gestion", type: "study", title: "Révisions gestion — L2", icon: "✎", color: "mint", count: 12, description: "Un petit groupe pour préparer les examens, s’expliquer les cours et garder le rythme.", tags: ["2ème année", "Gestion", "Examens"]},
    {id: "projet-com", type: "study", title: "Projets de communication", icon: "✦", color: "coral", count: 9, description: "Trouve des partenaires pour tes travaux de groupe, projets créatifs ou présentations.", tags: ["Communication", "Travaux de groupe", "Idées"]}
  ];

  const sampleStudents = [
    {firstName: "Aïcha", lastName: "Koné", matricule: "DEMO-AK", initials: "AK", program: "Marketing", year: "3ème année", bio: "Curieuse de stratégie, de marques locales et de nouvelles idées.", interests: ["Marketing", "Lecture"], profileVisibility: "students"},
    {firstName: "Jean-Marc", lastName: "Yao", matricule: "DEMO-JY", initials: "JY", program: "Informatique", year: "2ème année", bio: "J’aime apprendre en construisant des petits projets numériques.", interests: ["Code", "Jeux vidéo"], profileVisibility: "students"},
    {firstName: "Salomé", lastName: "N’Guessan", matricule: "DEMO-SN", initials: "SN", program: "Communication", year: "1ère année", bio: "Photo, culture et communication digitale.", interests: ["Photographie", "Culture"], profileVisibility: "students"},
    {firstName: "Koffi", lastName: "Tano", matricule: "DEMO-KT", initials: "KT", program: "Gestion", year: "3ème année", bio: "En route pour lancer un projet étudiant autour de l’entrepreneuriat.", interests: ["Entrepreneuriat", "Football"], profileVisibility: "students"}
  ];

  let joined = new Set(api.read(JOINED_KEY, []));
  let blocked = new Set(api.read("campusconnect.blockedUsers", []));
  let cloudStudents = [];
  let filter = "all";
  let search = "";

  function nameOf(person) {
    return `${person.firstName || ""} ${person.lastName || ""}`.trim();
  }

  function userInitials(person) {
    return person.initials || `${person.firstName?.[0] || ""}${person.lastName?.[0] || ""}`.toUpperCase() || "É";
  }

  function visibleStudents() {
    const session = api.getSession();
    const accounts = api.getAccounts();
    const currentStudent = session ? [session] : [];
    const allStudents = [...accounts, ...cloudStudents, ...currentStudent, ...sampleStudents].filter(Boolean).filter((person, index, list) =>
      list.findIndex((item) => (person.matricule && item.matricule === person.matricule) || nameOf(item) === nameOf(person)) === index,
    );
    return allStudents.filter((person) => {
      const fullName = nameOf(person);
      const isSelf = session?.id ? session.id === person.id : session?.matricule === person.matricule;
      return !blocked.has(fullName) && (person.profileVisibility !== "private" || isSelf);
    });
  }

  function studentCard(person) {
    const fullName = nameOf(person);
    const avatar = person.avatarDataUrl
      ? `<img class="community-avatar-photo" src="${api.escapeHtml(person.avatarDataUrl)}" alt="">`
      : api.escapeHtml(userInitials(person));
    const interests = (person.interests || []).slice(0, 2).map((item) => `<span>${api.escapeHtml(item)}</span>`).join("");
    return `<article class="community-student-card"><span class="avatar community-student-avatar">${avatar}</span><div class="community-student-copy"><strong>${api.escapeHtml(fullName)}</strong><small>${api.escapeHtml(person.program || "Filière à compléter")} · ${api.escapeHtml(person.year || "UMECI")}</small><p>${api.escapeHtml(person.bio || "Étudiant·e de la communauté UMECI.")}</p><div class="community-student-tags">${interests}</div></div><span class="student-dot" title="Profil étudiant"></span></article>`;
  }

  function cardMarkup(community) {
    const isJoined = joined.has(community.id);
    const action = community.type === "filiere"
      ? `<a class="community-card-action" href="?filiere=${encodeURIComponent(community.id)}">Explorer la filière <span>↗</span></a>`
      : `<button class="community-join${isJoined ? " joined" : ""}" type="button" data-join-community="${api.escapeHtml(community.id)}">${isJoined ? "Membre ✓" : "Rejoindre +"}</button>`;
    return `<article class="community-card" data-community-type="${api.escapeHtml(community.type)}" data-community-search="${api.escapeHtml(`${community.title} ${community.description} ${community.tags.join(" ")}`.toLowerCase())}"><a class="community-card-top" href="?groupe=${encodeURIComponent(community.id)}"><span class="community-icon icon-${api.escapeHtml(community.color)}">${api.escapeHtml(community.icon)}</span><span class="community-card-kind">${community.type === "association" ? "ASSOCIATION" : community.type === "study" ? "GROUPE D’ÉTUDE" : "FILIÈRE UMECI"}</span></a><h3><a href="?${community.type === "filiere" ? "filiere" : "groupe"}=${encodeURIComponent(community.id)}">${api.escapeHtml(community.title)}</a></h3><p>${api.escapeHtml(community.description)}</p><div class="community-tags">${community.tags.map((tag) => `<span>${api.escapeHtml(tag)}</span>`).join("")}</div><div class="community-card-footer"><span class="community-member-count"><strong>${community.count + (isJoined ? 1 : 0)}</strong> étudiant${community.count + (isJoined ? 1 : 0) > 1 ? "·e·s" : "·e"}</span>${action}</div></article>`;
  }

  function filteredCommunities() {
    return communityData.filter((community) => {
      const matchesType = filter === "all" || community.type === filter;
      const query = `${community.title} ${community.description} ${community.tags.join(" ")}`.toLowerCase();
      return matchesType && query.includes(search.toLowerCase());
    });
  }

  function renderDirectory() {
    const grid = document.querySelector("#community-grid");
    const studentsSection = document.querySelector("#community-students-section");
    const studentGrid = document.querySelector("#community-student-grid");
    const emptyMessage = document.querySelector("#community-empty");
    const results = filteredCommunities();
    grid.innerHTML = results.map(cardMarkup).join("");
    document.querySelector("#community-count").textContent = `${results.length} espace${results.length === 1 ? "" : "s"} à découvrir`;

    const shouldShowStudents = filter === "all" || filter === "students";
    studentsSection.hidden = !shouldShowStudents;
    if (shouldShowStudents) {
      const session = api.getSession();
      if (!session) {
        studentGrid.innerHTML = "";
        emptyMessage.hidden = false;
        document.querySelector("#community-count").textContent = `${results.length} espaces · connecte-toi pour voir les profils`;
      } else {
        const students = visibleStudents().filter((person) => {
          const query = `${nameOf(person)} ${person.program} ${person.year} ${person.bio || ""} ${(person.interests || []).join(" ")}`.toLowerCase();
          return query.includes(search.toLowerCase());
        });
        studentGrid.innerHTML = students.map(studentCard).join("");
        emptyMessage.hidden = students.length > 0;
      }
    }
  }

  function updateJoinedButtons() {
    document.querySelectorAll("[data-join-community]").forEach((button) => {
      const isJoined = joined.has(button.dataset.joinCommunity);
      button.classList.toggle("joined", isJoined);
      button.textContent = isJoined ? "Membre ✓" : "Rejoindre +";
      const community = communityData.find((item) => item.id === button.dataset.joinCommunity);
      const count = button.closest(".community-card")?.querySelector(".community-member-count strong");
      if (community && count) count.textContent = String(community.count + (isJoined ? 1 : 0));
    });
  }

  function toggleJoin(communityId) {
    if (!api.getSession()) {
      api.toast("Connecte-toi ou crée un compte pour rejoindre ce groupe.");
      return;
    }
    if (joined.has(communityId)) joined.delete(communityId);
    else joined.add(communityId);
    api.write(JOINED_KEY, [...joined]);
    updateJoinedButtons();
    const community = communityData.find((item) => item.id === communityId);
    api.toast(joined.has(communityId) ? `Tu as rejoint ${community.title}.` : `Tu as quitté ${community.title}.`);
  }

  function renderDetail() {
    const params = new URLSearchParams(location.search);
    const groupId = params.get("groupe");
    const programId = params.get("filiere");
    const entry = communityData.find((item) => item.id === (groupId || programId));
    if (!entry) return false;

    document.querySelector(".community-hero").hidden = true;
    document.querySelector(".community-toolbar").hidden = true;
    document.querySelector(".community-countline").hidden = true;
    document.querySelector("#community-grid").hidden = true;
    document.querySelector("#community-students-section").hidden = true;
    const detail = document.querySelector("#community-detail");
    detail.hidden = false;
    const isProgram = entry.type === "filiere";
    const isJoined = joined.has(entry.id);
    const joinButton = isProgram ? "" : `<button type="button" class="button button-primary detail-join${isJoined ? " joined" : ""}" data-detail-join="${api.escapeHtml(entry.id)}">${isJoined ? "Membre ✓" : "Rejoindre cette communauté"}</button>`;
    document.querySelector("#detail-heading").innerHTML = `<span class="community-icon icon-${api.escapeHtml(entry.color)} detail-icon">${api.escapeHtml(entry.icon)}</span><div><span class="community-card-kind">${isProgram ? "FILIÈRE UMECI" : entry.type === "association" ? "ASSOCIATION ÉTUDIANTE" : "GROUPE D’ÉTUDE"}</span><h1>${api.escapeHtml(entry.title)}</h1><p>${api.escapeHtml(entry.description)}</p></div>${joinButton}`;

    const matchingStudents = api.getSession() ? visibleStudents().filter((student) => {
      if (isProgram) return (student.program || "").toLowerCase().includes(entry.title.split(" ")[0].toLowerCase());
      const interestText = `${student.program || ""} ${(student.interests || []).join(" ")}`.toLowerCase();
      return entry.tags.some((tag) => interestText.includes(tag.toLowerCase())) || student.profileVisibility === "students";
    }) : [];
    const memberSection = matchingStudents.length
      ? `<div class="detail-students-heading"><div><span class="eyebrow"><span class="eyebrow-line"></span> COMMUNAUTÉ</span><h2>${isProgram ? "Étudiants de cette filière" : "Quelques membres"}</h2></div><span>${matchingStudents.length} profils visibles</span></div><div class="community-student-grid">${matchingStudents.map(studentCard).join("")}</div>`
      : `<div class="community-empty">Connecte-toi pour découvrir les profils autorisés par leurs réglages de confidentialité.</div>`;
    document.querySelector("#detail-content").innerHTML = `<div class="detail-tags">${entry.tags.map((tag) => `<span>${api.escapeHtml(tag)}</span>`).join("")}<span>${entry.count + (isJoined ? 1 : 0)} membres</span></div><div class="detail-intro"><h2>${isProgram ? "Ta filière, tes rencontres." : "Un espace pour avancer ensemble."}</h2><p>${isProgram ? "Échange avec les étudiants de ton parcours et découvre des projets proches de tes cours." : "Présente-toi, partage tes idées et participe aux activités de ce collectif étudiant."}</p></div>${memberSection}`;
    document.querySelector(".community-footer").hidden = true;
    return true;
  }

  document.querySelectorAll("[data-community-filter]").forEach((button) => button.addEventListener("click", () => {
    filter = button.dataset.communityFilter;
    document.querySelectorAll("[data-community-filter]").forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-selected", String(active));
    });
    renderDirectory();
  }));
  document.querySelector("#community-search").addEventListener("input", (event) => {
    search = event.target.value.trim();
    renderDirectory();
  });
  document.querySelector("#community-grid").addEventListener("click", (event) => {
    const button = event.target.closest("[data-join-community]");
    if (button) toggleJoin(button.dataset.joinCommunity);
  });
  document.querySelector("#detail-heading").addEventListener("click", (event) => {
    const button = event.target.closest("[data-detail-join]");
    if (!button) return;
    toggleJoin(button.dataset.detailJoin);
    button.classList.toggle("joined", joined.has(button.dataset.detailJoin));
    button.textContent = joined.has(button.dataset.detailJoin) ? "Membre ✓" : "Rejoindre cette communauté";
    const count = document.querySelector("#detail-content .detail-tags span:last-child");
    const community = communityData.find((item) => item.id === button.dataset.detailJoin);
    if (count && community) count.textContent = `${community.count + (joined.has(community.id) ? 1 : 0)} membres`;
  });

  if (!renderDetail()) renderDirectory();
  if (api.isSupabaseConfigured()) {
    (async function loadCloudStudents() {
      const client = await api.getSupabaseClient();
      const auth = await client.auth.getSession();
      if (!auth.data.session) return;
      const result = await client.from("profiles").select("id,first_name,last_name,program,year,bio,interests,profile_visibility").order("created_at", {ascending: false}).limit(80);
      if (result.error) throw result.error;
      cloudStudents = (result.data || []).map((person) => ({
        id: person.id, firstName: person.first_name, lastName: person.last_name,
        program: person.program, year: person.year, bio: person.bio,
        interests: person.interests || [], profileVisibility: person.profile_visibility
      }));
      if (!renderDetail()) renderDirectory();
    })().catch((error) => api.toast(error.message || "Impossible de charger l’annuaire étudiant."));
  }
})();
