function profileDetails(entries) {
  return `<dl class="profile-details">${entries.map(([label, value]) =>
    `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join("")}</dl>`;
}

function renderCombatRecord(character, isPlayer) {
  if (!gameState.settings.showCombatRecord) return "";
  const stats = ensureCombatStats(character);
  const kills = isPlayer ? `
    <div class="profile-columns">
      <div><h5>As a survivor</h5>${profileDetails([
        ["Survivors killed", stats.survivorsKilledAsSurvivor], ["Zombies killed", stats.zombiesKilledAsSurvivor]
      ])}</div>
      <div><h5>As a zombie</h5>${profileDetails([
        ["Survivors killed", stats.survivorsKilledAsZombie], ["Zombies killed", stats.zombiesKilledAsZombie]
      ])}</div>
    </div>` : profileDetails([["Survivors killed", stats.survivorsKilled], ["Zombies killed", stats.zombiesKilled]]);
  const outcomes = [["Revives given", stats.revivesGiven], ["Times died", stats.deaths]];
  if (isPlayer && character.startedAsZombie) outcomes.push(["First died", character.firstDied || "during the early outbreaks"]);
  return `<section class="profile-section"><h4>Combat record</h4>${kills}${profileDetails(outcomes)}</section>`;
}

function profileButton(label, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function profileEditor(character, isPlayer) {
  return `<form class="profile-section profile-form">
    <h4>Edit profile</h4>
    <div class="profile-columns">
      <label>Character name<input name="name" required maxlength="${isPlayer ? 40 : 48}" value="${esc(character.name)}"></label>
      <label>Group<input name="group" value="${esc(character.group)}"></label>
    </div>
    <label>${isPlayer ? "Human appearance" : "Description"}<textarea name="bio" rows="3" maxlength="500">${esc(character.bio)}</textarea></label>
    ${isPlayer ? `<label>Zombie appearance<textarea name="zombieBio" rows="3" maxlength="500">${esc(character.zombieBio)}</textarea></label>` : ""}
    <button type="submit">Save Profile</button>
    <p class="profile-message" role="status"></p>
  </form>`;
}

function bindProfileEditor(body, character, isPlayer) {
  const form = body.querySelector("form");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const fields = new FormData(form);
    const name = fields.get("name").trim();
    const message = form.querySelector("[role=status]");
    if (!name) {
      message.textContent = "Enter a character name.";
      form.elements.namedItem("name").focus();
      return;
    }

    message.textContent = "";
    const occupiedNames = isPlayer ? new Set() : new Set(gameState.npcs.filter(npc => npc !== character)
      .map(npc => String(npc.name).toLowerCase()));
    let displayName = name;
    for (let suffix = 2; occupiedNames.has(displayName.toLowerCase()); suffix++) displayName = `${name} ${suffix}`;
    character.name = displayName;
    character.group = fields.get("group");
    character.bio = fields.get("bio");
    if (isPlayer) {
      character.zombieBio = fields.get("zombieBio");
      gameState.slotLabel = displayName;
    } else if (Object.hasOwn(gameState.player.contacts, character.id)) {
      gameState.player.contacts[character.id] = { name: displayName, role: character.role };
    }
    form.elements.namedItem("name").value = displayName;
    document.getElementById("prof-title").textContent = `Profile: ${displayName}`;
    addLog(isPlayer ? "Character profile updated." : "AI character profile updated.", "sys");
    renderAll();
  });
}

function inspectPlayerProfile() {
  const player = gameState.player;
  const category = {
    Private: "Military", Medic: "Military", Scout: "Military", Doctor: "Science", "Lab Tech": "Science",
    Cop: "Civilian", Firefighter: "Civilian", Consumer: "Civilian", Zombie: "Dead"
  }[player.charClass] || "Civilian";
  const charClass = player.isZombie ? "Zombie" : `${category} (${player.charClass})`;
  const skills = player.skills.map(id => SKILLS_DB.find(skill => skill.id === id)?.name || id);
  document.getElementById("prof-title").textContent = `Profile: ${player.name}`;
  const body = document.getElementById("prof-body");
  body.innerHTML = profileDetails([
    ["Class", `${charClass} · Level ${player.level}`], ["Total XP", `${player.totalXp} XP (${player.xp} available)`],
    ["Skills", skills.join(", ") || "None"]
  ]) + renderCombatRecord(player, true) + profileEditor(player, true);
  bindProfileEditor(body, player, true);
}

function npcProfileStatus(npc) {
  if (npc.prone) return npc.jumpPending ? "Awaiting rise" : "Prone";
  return npc.faction === "zombie" ? "Undead" : "Living";
}

function inspectNPC(id, fromContacts = false) {
  const npc = gameState.npcs.find(character => character.id === id);
  if (!npc) return;
  const modal = showModal("modal-profile");
  renderNPCProfile(npc, fromContacts);
  focusModalHeading(modal);
}

function renderNPCProfile(npc, fromContacts) {
  const known = isKnownNPC(npc);
  const name = known ? npc.name || "Unnamed character" : "Unknown Zombie";
  const body = document.getElementById("prof-body");
  document.getElementById("prof-title").textContent = `Profile: ${name}`;
  body.innerHTML = known ? profileDetails([
    ["Class", `${npc.role || "Unknown"} · Level ${npc.level ?? 1}`],
    ["Status", `${npcProfileStatus(npc)} · ${npc.hp ?? "?"}/${npc.maxHp ?? "?"} HP`],
    ["Weapon", npc.weapon || "None"],
    ["Location", `${getSuburbName(npc.x, npc.y)} [${npc.x}, ${npc.y}] · ${npc.inside ? "Indoors" : "Street"}`]
  ]) + renderCombatRecord(npc, false) + profileEditor(npc, false)
    : "<p>An unidentified zombie. Add it to Contacts, scan it with a DNA Extractor, or interact with it to learn its name.</p>";

  const actions = document.createElement("div");
  actions.className = "profile-actions";
  if (fromContacts) actions.append(profileButton("← Back to Contacts", () => openModal("modal-contacts")));
  const contacts = gameState.player.contacts;
  const isContact = Object.hasOwn(contacts, npc.id);
  const contact = profileButton(isContact ? "Remove Contact" : "Add to Contacts", () => {
    revealZombie(npc);
    if (isContact) delete contacts[npc.id];
    else gameState.player.contacts = { ...contacts, [npc.id]: { name: npc.name, role: npc.role } };
    saveMasterStore();
    renderNPCProfile(npc, fromContacts);
    document.getElementById("prof-title").focus();
  });
  actions.append(contact);

  const npcAction = getNPCProfileAction(npc);
  if (npcAction) actions.append(profileButton(npcAction.label, () => {
    const currentAction = getNPCProfileAction(npc);
    if (currentAction?.label === npcAction.label) {
      currentAction.perform();
      renderAll();
    }
    renderNPCProfile(npc, fromContacts);
    document.getElementById("prof-title").focus();
  }));
  body.prepend(actions);
  if (known) bindProfileEditor(body, npc, false);
}

function getNPCProfileAction(npc) {
  if (npc.faction !== "human") return null;
  if (npc.jumpPending && npc.prone) {
    return { label: "Rise as a Zombie", perform() {
      const maxHp = npc.maxHp || 50;
      Object.assign(npc, { faction: "zombie", role: "Undead", behavior: "zombie", weapon: "Claws & Teeth",
        prone: false, jumpPending: false, hp: maxHp, maxHp });
      addLog(`${esc(npc.name)} rises as a zombie.`, "combat");
    } };
  }
  if (npc.prone || !npc.inside) return null;
  const block = getBlockState(npc.x, npc.y);
  const eligible = ["hotel0", "building1", "towers0"].includes(block.cls) ||
    (block.cls === "building0" && /\bBuilding\b/i.test(block.name || ""));
  if (!eligible) return null;
  return { label: "Jump from Building", perform() {
    Object.assign(npc, { hp: 0, prone: true, jumpPending: true, infected: false });
    addLog(`${esc(npc.name)} jumps from the building and lies prone.`, "combat");
  } };
}

function renderContactsModal() {
  const body = document.getElementById("contacts-body");
  const contacts = gameState.player.contacts;
  const npcs = new Map(gameState.npcs.map(npc => [String(npc.id), npc]));
  const entries = Object.entries(contacts).map(([id, saved]) => {
    const npc = npcs.get(id);
    return { id, npc, name: String(npc?.name || saved?.name || "Unknown contact"), role: npc?.role || saved?.role };
  }).sort((a, b) => a.name.localeCompare(b.name));

  if (!entries.length) {
    body.innerHTML = "<p>No contacts yet. Open a character’s profile and choose Add to Contacts.</p>";
    return;
  }
  const list = document.createElement("ul");
  list.className = "contacts-list";
  for (const { id, npc, name, role } of entries) {
    const row = document.createElement("li");
    row.className = "contact-row";
    const details = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = name;
    const summary = document.createElement("p");
    const status = npc ? `${npcProfileStatus(npc)} · ${getSuburbName(npc.x, npc.y)} [${npc.x}, ${npc.y}]`
      : "Unavailable in this save";
    summary.textContent = role ? `${role} · ${status}` : status;
    details.append(title, summary);
    const actions = document.createElement("div");
    actions.className = "profile-actions";
    if (npc) actions.append(profileButton("Open Profile", () => inspectNPC(npc.id, true)));
    const remove = profileButton("Remove", () => {
      delete contacts[id];
      saveMasterStore();
      renderContactsModal();
      document.getElementById("contacts-title").focus();
    });
    remove.setAttribute("aria-label", `Remove ${name} from Contacts`);
    actions.append(remove);
    row.append(details, actions);
    list.append(row);
  }
  body.replaceChildren(list);
}
