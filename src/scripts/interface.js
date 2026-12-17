// Refresh the game panels. The communication forms are mounted in the HTML.
function renderAll() {
  const p = gameState.player;
  const currBlock = getBlockState(p.x, p.y);
  const suburbName = getSuburbName(p.x, p.y);
  const localNpcs = gameState.npcs.filter(npc =>
    npc.x === p.x && npc.y === p.y && (npc.inside === p.inside || (p.inside && p.binocularsActive))
  );
  const locHumans = localNpcs.filter(npc => npc.faction === "human");
  const locZeds = localNpcs.filter(npc => npc.faction === "zombie");

  renderPlayerStatus(p);
  renderCityGrid(p, suburbName);
  renderSafehouse(p, currBlock);
  renderLocation(p, currBlock, suburbName, locHumans, locZeds);
  renderEventLog();
  renderLocationActions(p, currBlock);
  renderCombatActions(p, locHumans, locZeds);
  renderInventory(p, locHumans, locZeds);
  renderCommunications(p, currBlock);
  saveMasterStore();
}

function renderPlayerStatus(p) {
  document.getElementById("nav-xp").textContent = p.xp;
  document.getElementById("nav-slot").textContent = gameState.slotLabel;
  document.getElementById("lbl-coords").textContent = "[" + p.x + ", " + p.y + "]";
  document.getElementById("lbl-tick").textContent = gameState.worldTick;

  const totalWeight = p.inventory.reduce((sum, it) => sum + (ITEMS_INFO[it.name]?.weight || 1), 0);
  const encPct = Math.round((totalWeight / 24) * 100);
  document.getElementById("enc-line").textContent = "You are " + encPct + "% encumbered.";

  document.getElementById("btn-revive-me").style.display = (p.isZombie || p.hp < p.maxHp) ? "inline-block" : "none";

  document.getElementById("status-box").innerHTML = p.isZombie
    ? `You are <a href="#" onclick="event.preventDefault();openModal('modal-profile')" style="color:#f99;font-weight:bold;">${p.name}</a> and you are <b>dead</b>. You have <b>${p.ap}</b> Action Points remaining.`
    : `You are <a href="#" onclick="event.preventDefault();openModal('modal-profile')" style="color:#f99;font-weight:bold;">${p.name}</a>. You have <b>${p.hp}</b> Hit Points and <b>${p.xp}</b> Experience Points. You have <b>${p.ap}</b> Action Points remaining. ${p.infected ? '<span class="hl-warn">[INFECTED]</span>' : ''}`;
}

function renderCityGrid(p, suburbName) {
  document.getElementById("suburb-banner").textContent = suburbName;
  const gridBody = document.getElementById("city-grid-body");
  gridBody.innerHTML = "";

  for (let dy = -1; dy <= 1; dy++) {
    const tr = document.createElement("tr");
    for (let dx = -1; dx <= 1; dx++) {
      const gx = p.x + dx;
      const gy = p.y + dy;
      const td = document.createElement("td");
      td.className = "b";
      if (dx === 0 && dy === 0) td.classList.add("here");

      if (gx < 0 || gx > 99 || gy < 0 || gy > 99) {
        td.classList.add("wasteland0");
        td.innerHTML = `<span class="grid-btn-move">Quarantine Wall</span>`;
      } else {
        const b = getBlockState(gx, gy);
        td.classList.add(b.cls);
        if (b.mod.ruined) td.classList.add("ruined");

        const displayTitle = b.name + (b.cls === "building1" ? " [NT]" : "");
        const btnClass = (dx === 0 && dy === 0) ? "grid-btn-here" : (b.info.enterable ? "grid-btn-enter" : "grid-btn-move");

        const hereHumans = gameState.npcs.filter(n => n.x === gx && n.y === gy && n.faction === "human");
        const hereZeds = gameState.npcs.filter(n => n.x === gx && n.y === gy && n.faction === "zombie");

        let tagsHtml = "";
        if (dx === 0 && dy === 0 && hereHumans.length > 0) {
          tagsHtml += "<br>" + hereHumans.slice(0, 3).map((h, i) => `<a class="f${(i % 3) + 1}" onclick="event.stopPropagation(); inspectNPC('${h.id}')">${h.name}</a>`).join(" ");
        } else {
          let bits = [];
          if (b.info.enterable && gameState.settings.showCoords) bits.push(BARRICADE_SHORT[b.mod.barricade]);
          if (hereHumans.length > 0) bits.push(hereHumans.length + " surv");
          if (hereZeds.length > 0) bits.push(hereZeds.length + " zed");
          if (gameState.settings.showCoords) bits.push("[" + gx + "," + gy + "]");
          if (bits.length > 0) tagsHtml = `<div class="grid-sub">${bits.join(" | ")}</div>`;
        }

        td.innerHTML = `<span class="${btnClass}">${displayTitle}</span>${tagsHtml}`;
        if (dx !== 0 || dy !== 0) {
          td.onclick = () => movePlayer(gx, gy);
        }
      }
      tr.appendChild(td);
    }
    gridBody.appendChild(tr);
  }
}

function renderSafehouse(p, currBlock) {
  const shBar = document.getElementById("safehouse-bar");
  if (p.safehouse) {
    const ddx = p.safehouse.x - p.x;
    const ddy = p.safehouse.y - p.y;
    let dirParts = [];
    if (ddx !== 0) dirParts.push(Math.abs(ddx) + " block" + (Math.abs(ddx) > 1 ? "s" : "") + (ddx > 0 ? " east" : " west"));
    if (ddy !== 0) dirParts.push(Math.abs(ddy) + " block" + (Math.abs(ddy) > 1 ? "s" : "") + (ddy > 0 ? " south" : " north"));
    const distStr = dirParts.length === 0 ? "right here" : dirParts.join(" and ");
    shBar.innerHTML = `Your safehouse is <b>${p.safehouse.name}</b>, ${distStr}. ${(p.inside && currBlock.info.enterable) ? '<button onclick="setSafehouseHere()" style="font-size:10px; padding:1px 4px;">Set here</button>' : ''}`;
  } else {
    shBar.innerHTML = `No safehouse set. ${(p.inside && currBlock.info.enterable) ? '<button onclick="setSafehouseHere()" style="font-size:10px; padding:1px 4px;">Set here</button>' : ''}`;
  }
}

function renderLocation(p, currBlock, suburbName, locHumans, locZeds) {
  let descHtml = `You are ${p.inside ? "inside" : "standing outside"} <b>${currBlock.name}</b>${currBlock.cls === "building1" ? " [NT]" : ""} (${suburbName} [${p.x}, ${p.y}]). `;
  if (p.inside && BUILDING_FLAVOR[currBlock.cls]) {
    descHtml += BUILDING_FLAVOR[currBlock.cls] + " ";
  }
  if (currBlock.info.enterable) {
    descHtml += BARRICADE_NAMES[currBlock.mod.barricade];
  }
  if (currBlock.mod.graffiti) {
    descHtml += `<br><br>Somebody has spraypainted <i>${currBlock.mod.graffiti}</i> onto a wall.`;
  }
  if (locHumans.length > 0) {
    const hList = locHumans.map(h => {
      const hpSub = hasSkill("diagnosis") ? ` <span>(${h.hp}<sub>HP</sub>)</span>` : "";
      return `<a class="name-human" onclick="inspectNPC('${h.id}')">${h.name}${p.inside && !h.inside ? " (outside)" : ""}</a>${hpSub}`;
    });
    descHtml += `<br><br>Also here are ${hList.join(", ")}.`;
  }
  if (locZeds.length > 0) {
    const zList = locZeds.map(z => {
      const hpSub = (hasSkill("diagnosis") || p.isZombie) ? ` <span>(${z.hp}<sub>HP</sub>${z.prone ? ', prone' : ''})</span>` : (z.prone ? " (prone)" : "");
      return `<a class="name-zombie" onclick="inspectNPC('${z.id}')">${z.name}${p.inside && !z.inside ? " (outside)" : ""}</a>${hpSub}`;
    });
    descHtml += `<br><br>Zombies here: ${zList.join(", ")}.`;
  }
  if (p.inside && currBlock.mod.generator) {
    descHtml += currBlock.mod.fuel > 0
      ? `<br><br>A portable generator has been set up here. It is running (Fuel: ${currBlock.mod.fuel}/10).`
      : `<br><br>A portable generator has been set up here, but it is out of fuel.`;
  }
  document.getElementById("desc-box").innerHTML = descHtml;
}

function renderEventLog() {
  const filters = gameState.settings.logFilters ?? {};
  const visibleLogs = gameState.logs.filter(({ text, type }) => {
    if (filters.hideMove && /^(You move to|You step outside|You enter|You free-run|You climb out|Fast-traveled)/i.test(text)) return false;
    if (filters.hideSearch && /^(Searching |You search |Automatically discarded)/i.test(text)) return false;
    if (filters.hideCombat && type === "combat") return false;
    if (filters.hideSpeech && (type === "speech" || type === "radio")) return false;
    return !(filters.hideSys && type === "sys");
  });
  const entries = filters.onlyLast ? visibleLogs.slice(0, 1) : visibleLogs;
  document.getElementById("event-log").innerHTML = entries.map(({ text, tick, type }) => {
    const cls = ["combat", "heal", "speech", "radio", "sys"].includes(type) ? "l-" + type : "";
    return `<li class="${cls}">${text} <i class="ls">(Turn ${tick})</i></li>`;
  }).join("");
}

function renderLocationActions(p, currBlock) {
  let actHtml = `<div class="action-row">`;
  if (p.isZombie && p.prone) {
    let standCost = (hasSkill("ankle_grab") ? 1 : 10) + (p.headshot ? 5 : 0);
    actHtml += `<button onclick="standUpZombie()">Stand up (${standCost} AP)</button>`;
  } else {
    if (currBlock.info.enterable && !p.inside) {
      actHtml += `<button onclick="enterBuilding()">Enter ${currBlock.name}</button>`;
    }
    if (p.inside) {
      actHtml += `<button onclick="exitBuilding()">Leave ${currBlock.name}</button>`;
    }
    if (!p.isZombie) {
      actHtml += `<button onclick="searchArea()">Search the area</button>`;
    }
    if (p.inside && !p.isZombie && currBlock.cls === "building1" && currBlock.mod.generator && currBlock.mod.fuel > 0) {
      actHtml += `<button onclick="necronetScan()">Access NecroNet</button>`;
      actHtml += `<button onclick="manufactureSyringe()">Manufacture Syringe (10 AP)</button>`;
    }
    if (p.inside && !p.isZombie) {
      if (currBlock.mod.barricade === 0) actHtml += `<button onclick="closeDoors()">Close the doors</button>`;
      else if (currBlock.mod.barricade === 1) actHtml += `<button onclick="openDoors()">Open the doors</button>`;
      actHtml += `<button onclick="barricadeBuilding()">Barricade the building</button>`;
    }
    if (currBlock.info.enterable && currBlock.mod.barricade > 0) {
      actHtml += `<button onclick="dismantleBarricade()">${p.isZombie ? "Attack the barricades" : "Dismantle barricades"}</button>`;
    }
    if (!p.isZombie && p.inventory.some(i => i.name === "Spray Can")) {
      actHtml += `<button onclick="sprayGraffiti()">Spray graffiti</button>`;
    }
  }
  actHtml += `</div>`;
  document.getElementById("location-actions").innerHTML = actHtml;
  document.getElementById("extra-actions").replaceChildren();
}

function appendAction(html) {
  document.getElementById("extra-actions").insertAdjacentHTML("beforeend", html);
}

function renderJumpRecovery(message) {
  document.getElementById("location-actions").innerHTML = '<p>' + message + '</p>';
  document.getElementById("combat-actions").replaceChildren();
  document.getElementById("extra-actions").replaceChildren();
  appendAction('<div class="action-row"><button onclick="riseAfterJump()">Rise as a Zombie</button></div>');
}

function renderCombatActions(p, locHumans, locZeds) {
  let actHtml = "";
  const targets = [...locZeds, ...locHumans];
  if (targets.length > 0 && !p.prone) {
    actHtml += `<div class="action-row">`;
    if (p.isZombie) {
      actHtml += `<button onclick="attackNPC(document.getElementById('sel-target').value, 'claw')">Claw</button>`;
      actHtml += `<button onclick="attackNPC(document.getElementById('sel-target').value, 'bite')">Bite</button>`;
      actHtml += `<select id="sel-target">`;
      targets.forEach(t => { actHtml += `<option value="${t.id}">${t.name}</option>`; });
      actHtml += `</select>`;
    } else {
      actHtml += `<button onclick="attackNPC(document.getElementById('sel-target').value, document.getElementById('sel-weapon').value)">Attack</button>`;
      actHtml += `<select id="sel-target">`;
      targets.forEach(t => { actHtml += `<option value="${t.id}">${t.name}</option>`; });
      actHtml += `</select> with <select id="sel-weapon">`;
      actHtml += `<option value="punch">punch (25%, 1 dam)</option>`;
      p.inventory.forEach((it, idx) => {
        const w = ITEMS_INFO[it.name];
        if (w && (w.type === "weapon" || w.type === "melee")) {
          const ammoStr = w.type === "weapon" ? `, ${it.ammo} rounds` : "";
          actHtml += `<option value="${idx}">${it.name.toLowerCase()} (${w.dmg} dam${ammoStr})</option>`;
        }
      });
      actHtml += `</select>`;
    }
    actHtml += `</div>`;
  }
  document.getElementById("combat-actions").innerHTML = actHtml;
}

function renderInventory(p, locHumans, locZeds) {
  const invEl = document.getElementById("inv-box");
  if (p.inventory.length === 0) {
    invEl.innerHTML = "<span>You are carrying nothing.</span>";
    return;
  }

  const sortedEntries = p.inventory
    .map((it, idx) => ({ it, idx }))
    .sort((a, bItem) => a.it.name.localeCompare(bItem.it.name));

  let invHtml = sortedEntries.map(({ it, idx }) => {
    const info = ITEMS_INFO[it.name] || {};
    let label = it.name;
    if (it.ammo !== undefined) {
      const maxC = info.cap || it.ammo;
      label += ` (${it.ammo}/${maxC})`;
    }
    if (it.name === 'GPS Unit') label += ` [${p.x}, ${p.y}]`;
    const usable = ['ammo', 'heal', 'revive', 'utility', 'generator', 'fuel', 'drink', 'read'].includes(info.type);
    if (it.name === 'First Aid Kit' && !p.isZombie) {
      const opts = `<option value="self">yourself</option>` + locHumans.map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('');
      return `<span class="inv-chip"><button onclick="useItem(${idx}, document.getElementById('fak-tgt-${idx}').value)">${esc(label)}</button> on <select id="fak-tgt-${idx}">${opts}</select></span>`;
    }
    if (it.name === 'Revivification Syringe' && !p.isZombie) {
      if (locZeds.length === 0) return `<button disabled title="No zombies available">${esc(label)}</button>`;
      const zOpts = locZeds.map(z => `<option value="${z.id}">${esc(z.name)}</option>`).join('');
      return `<span class="inv-chip"><button onclick="useItem(${idx}, document.getElementById('syr-tgt-${idx}').value)">${esc(label)}</button> on <select id="syr-tgt-${idx}">${zOpts}</select></span>`;
    }
    if (usable && !p.isZombie) {
      return `<button onclick="useItem(${idx})" title="${esc(info.desc || '')}">${esc(label)}</button>`;
    }
    return `<button onclick="addLog('${esc(it.name)}: ${esc(info.desc || '')}', 'sys'); renderAll();">${esc(label)}</button>`;
  }).join(' ');

  const dropOpts = `<option value="">-----</option>` + sortedEntries
    .map(({ it, idx }) => `<option value="${idx}">${esc(it.name)}${it.ammo !== undefined ? ' (' + it.ammo + ')' : ''}</option>`)
    .join('');
  invHtml += `<div style="width:100%; margin-top:6px;"><button onclick="dropSelectedItem()">Drop</button> <select id="drop-select">${dropOpts}</select> (0 AP)</div>`;
  invEl.innerHTML = invHtml;
}

function clearLog() {
  gameState.logs = [];
  renderAll();
}

// MODALS
function openModal(id) {
  closeModals();
  if (id === "modal-skills") renderSkillsModal();
  if (id === "modal-profile") inspectPlayerProfile();
  if (id === "modal-map") renderMaltonMapModal();
  if (id === "modal-contacts") renderContactsModal();
  if (id === "modal-saves") renderSavesModal();
  if (id === "modal-settings") renderSettingsModal();
  document.getElementById(id).style.display = "block";
}

function closeModals() {
  document.querySelectorAll(".modal-bg").forEach(m => m.style.display = "none");
}

function getSkillCost(skill) {
  const cls = gameState.player.charClass;
  if (skill.cat === "Zombie" || skill.cat === "Civilian" || skill.cat === "Zombie Hunter") return 100;
  const isMil = ["Private", "Medic", "Scout"].includes(cls);
  const isSci = ["Doctor", "Lab Tech"].includes(cls);
  if (skill.cat === "Military") return isMil ? 75 : (isSci ? 150 : 100);
  if (skill.cat === "Science") return isSci ? 75 : (isMil ? 150 : 100);
  return 100;
}

function renderSkillsModal() {
  const p = gameState.player;
  document.getElementById("skill-modal-xp").textContent = p.xp;
  const container = document.getElementById("skills-grid");
  const categories = ["Military", "Science", "Civilian", "Zombie Hunter", "Zombie"];

  container.innerHTML = categories.map(cat => {
    const list = SKILLS_DB.filter(s => s.cat === cat);
    const rows = list.map(sk => {
      const owned = hasSkill(sk.id);
      const cost = getSkillCost(sk);
      const reqMet = !sk.req || hasSkill(sk.req);
      const lvlMet = !sk.minLvl || p.level >= sk.minLvl;
      const formMatch = (cat === "Zombie") ? p.isZombie : !p.isZombie;
      const canBuy = !owned && reqMet && lvlMet && formMatch && p.xp >= cost;

      let statusHtml = "";
      if (owned) statusHtml = `<span class="hl-good">[OWNED]</span>`;
      else if (!formMatch) statusHtml = `<span>(${cat === "Zombie" ? "Dead only" : "Alive only"})</span>`;
      else if (!lvlMet) statusHtml = `<span>(Level ${sk.minLvl}+)</span>`;
      else if (!reqMet) {
        const reqObj = SKILLS_DB.find(x => x.id === sk.req);
        statusHtml = `<span>(Req: ${reqObj ? reqObj.name : sk.req})</span>`;
      } else {
        statusHtml = `<button ${canBuy ? "" : "disabled"} onclick="buySkill('${sk.id}')">Buy (${cost} XP)</button>`;
      }

      return `<div class="skill-item"><div><b>${sk.name}</b> ${statusHtml}</div><div style="font-size:11px;">${sk.desc}</div></div>`;
    }).join("");

    return `<div class="skill-group"><h4>${cat} Skills</h4>${rows}</div>`;
  }).join("");
}

function buySkill(skillId) {
  const p = gameState.player;
  const sk = SKILLS_DB.find(s => s.id === skillId);
  if (!sk || hasSkill(skillId)) return;
  const cost = getSkillCost(sk);
  if (p.xp < cost) return;
  p.xp -= cost;
  p.skills.push(skillId);
  if (skillId === "body_building" || skillId === "flesh_rot") {
    p.maxHp = 60;
    p.hp = Math.min(60, p.hp + 10);
  }
  addLog("Skill unlocked: " + sk.name + " (-" + cost + " XP).", "heal");
  renderSkillsModal();
  renderAll();
}

function inspectPlayerProfile() {
  const p = gameState.player;
  const skillNames = p.skills.map(id => SKILLS_DB.find(s => s.id === id)?.name || id);
  document.getElementById("prof-title").textContent = "Profile: " + p.name;
  document.getElementById("prof-body").innerHTML = `
    <table style="width:100%; border-collapse:collapse; margin-bottom:8px;">
      <tr><td style="width:130px;"><b>Name:</b></td><td>${p.name}</td></tr>
      <tr><td><b>Class:</b></td><td>${p.isZombie ? "Zombie" : p.charClass} (Level ${p.level})</td></tr>
      <tr><td><b>Group:</b></td><td><input type="text" id="edit-grp" value="${p.group}" style="width:240px;"></td></tr>
      <tr><td><b>Total XP:</b></td><td>${p.totalXp} XP (${p.xp} available)</td></tr>
      <tr><td><b>Skills (${skillNames.length}):</b></td><td>${skillNames.join(", ") || "None"}</td></tr>
    </table>
    <div><b>Description:</b></div>
    <textarea id="edit-bio" rows="3" style="width:100%; margin:4px 0;">${p.bio}</textarea>
    <button onclick="saveProfileEdits()">Save Profile</button>
  `;
}

function saveProfileEdits() {
  gameState.player.group = document.getElementById("edit-grp").value;
  gameState.player.bio = document.getElementById("edit-bio").value;
  addLog("Profile updated.", "sys");
  closeModals();
  renderAll();
}

function inspectNPC(npcId) {
  const npc = gameState.npcs.find(n => n.id === npcId);
  if (!npc) return;
  const isContact = !!gameState.player.contacts[npc.id];
  document.getElementById("prof-title").textContent = "Profile: " + npc.name;
  document.getElementById("prof-body").innerHTML = `
    <table style="width:100%; border-collapse:collapse; margin-bottom:8px;">
      <tr><td style="width:130px;"><b>Name:</b></td><td>${npc.name}</td></tr>
      <tr><td><b>Class:</b></td><td>${npc.role} (Level ${npc.level})</td></tr>
      <tr><td><b>Status:</b></td><td>${npc.faction === "zombie" ? "Undead" : "Living"} — ${npc.hp}/${npc.maxHp} HP</td></tr>
      <tr><td><b>Weapon:</b></td><td>${npc.weapon}</td></tr>
      <tr><td><b>Location:</b></td><td>${getSuburbName(npc.x, npc.y)} [${npc.x}, ${npc.y}] (${npc.inside ? "Indoors" : "Street"})</td></tr>
    </table>
    <p class="gt"><i>"${npc.bio}"</i></p>
    <button onclick="toggleContact('${npc.id}')">${isContact ? "Remove Contact" : "Add to Contacts"}</button>
  `;
  document.getElementById("modal-profile").style.display = "block";
}

function toggleContact(npcId) {
  const npc = gameState.npcs.find(n => n.id === npcId);
  if (!npc) return;
  if (gameState.player.contacts[npcId]) delete gameState.player.contacts[npcId];
  else gameState.player.contacts[npcId] = { name: npc.name, role: npc.role };
  inspectNPC(npcId);
}

function renderContactsModal() {
  const cIds = Object.keys(gameState.player.contacts);
  const el = document.getElementById("contacts-body");
  if (cIds.length === 0) {
    el.innerHTML = "<p>No contacts saved yet. Click any survivor or zombie name to open their profile and add them.</p>";
    return;
  }
  el.innerHTML = cIds.map(id => {
    const npc = gameState.npcs.find(n => n.id === id);
    if (!npc) return "";
    return `<div class="slot-box">
      <div><b>${npc.name}</b> (${npc.role}) — ${npc.faction === "zombie" ? "Undead" : "Alive"} in ${getSuburbName(npc.x, npc.y)} [${npc.x}, ${npc.y}]</div>
      <button onclick="inspectNPC('${npc.id}')">Inspect</button>
    </div>`;
  }).join("");
}

function renderMaltonMapModal() {
  const p = gameState.player;
  const currIdx = getSuburbIndex(p.x, p.y);
  const grid = document.getElementById("malton-grid");
  grid.innerHTML = MALTON_SUBURBS.map((name, idx) => {
    const active = idx === currIdx ? "cur-sub" : "";
    return `<div class="sub-cell ${active}" onclick="selectMapSuburb(${idx})" title="${name}">${name}</div>`;
  }).join("");
  selectMapSuburb(currIdx);
}

function selectMapSuburb(idx) {
  const name = MALTON_SUBURBS[idx];
  const sx = (idx % 10) * 10;
  const sy = Math.floor(idx / 10) * 10;
  let subGridHtml = `<table style="width:100%; border-collapse:collapse; margin-top:6px; font-size:9px; text-align:center; color:#000;">`;
  for (let r = 0; r < 10; r++) {
    subGridHtml += `<tr>`;
    for (let c = 0; c < 10; c++) {
      const bx = sx + c;
      const by = sy + r;
      const t = getAuthenticTile(bx, by);
      const clickAttr = gameState.settings.fastTravel ? `onclick="fastTravelTo(${bx}, ${by})" style="cursor:pointer;"` : "";
      subGridHtml += `<td class="${t.cls}" ${clickAttr} title="${t.name} [${bx}, ${by}]" style="padding:3px 2px; border:1px solid #333;">${t.name}<br>[${bx},${by}]</td>`;
    }
    subGridHtml += `</tr>`;
  }
  subGridHtml += `</table>`;

  const infoEl = document.getElementById("map-detail");
  infoEl.innerHTML = `
    <div><b>${name}</b> (Suburb #${idx + 1} — Coords [${sx}..${sx+9}, ${sy}..${sy+9}])${gameState.settings.fastTravel ? " — Click any block below to fast-travel there:" : ""}</div>
    ${subGridHtml}
  `;
}

function fastTravelTo(tx, ty) {
  const p = gameState.player;
  p.x = tx;
  p.y = ty;
  p.inside = false;
  addLog("Fast-traveled to " + getAuthenticTile(tx, ty).name + " [" + tx + ", " + ty + "] in " + getSuburbName(tx, ty) + ".", "sys");
  closeModals();
  renderAll();
}

// MULTI-SLOT SAVE MANAGER
function renderSavesModal() {
  const container = document.getElementById("slots-list");
  const slotIds = ["slot_1", "slot_2", "slot_3", "slot_4", "slot_5"];
  container.innerHTML = slotIds.map((sid, i) => {
    const slotData = masterStore.slots[sid];
    const isActive = masterStore.activeSlotId === sid;
    const label = slotData ? `${slotData.player.name} (${slotData.player.isZombie ? "Zombie" : slotData.player.charClass}, Lvl ${slotData.player.level} — ${getSuburbName(slotData.player.x, slotData.player.y)})` : "Empty Slot";
    return `
      <div class="slot-box ${isActive ? "cur-slot" : ""}">
        <div><b>Slot ${i + 1}:</b> ${label} ${isActive ? '<span class="hl-good">[ACTIVE]</span>' : ""}</div>
        <div><button onclick="switchSaveSlot('${sid}', ${i + 1})">${isActive ? "Reload" : "Load / Switch"}</button></div>
      </div>
    `;
  }).join("");

  const subSelect = document.getElementById("nc-suburb");
  if (subSelect.options.length === 0) {
    MALTON_SUBURBS.forEach((s, idx) => {
      const opt = document.createElement("option");
      opt.value = idx;
      opt.textContent = s;
      if (idx === 14) opt.selected = true;
      subSelect.appendChild(opt);
    });
  }
}

function switchSaveSlot(slotId, slotNum) {
  saveMasterStore();
  masterStore.activeSlotId = slotId;
  if (!masterStore.slots[slotId]) {
    masterStore.slots[slotId] = createFreshGameState("Slot " + slotNum, "survivor_" + slotNum, "Private", 14);
  }
  gameState = masterStore.slots[slotId];
  saveMasterStore();
  renderSavesModal();
  renderAll();
}

function createNewCharInSlot() {
  const name = document.getElementById("nc-name").value.trim() || "DonnieBaker'";
  const cls = document.getElementById("nc-class").value;
  const subIdx = parseInt(document.getElementById("nc-suburb").value, 10);
  const slotNum = masterStore.activeSlotId.split("_")[1] || "1";
  gameState = createFreshGameState("Slot " + slotNum + " (" + name + ")", name, cls, isNaN(subIdx) ? 14 : subIdx);
  masterStore.slots[masterStore.activeSlotId] = gameState;
  saveMasterStore();
  closeModals();
  renderAll();
}

function exportSaveJSON() {
  const jsonStr = JSON.stringify(gameState);
  document.getElementById("save-text").value = jsonStr;
  const blob = new Blob([jsonStr], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "urbandead_" + gameState.player.name.replace(/[^a-z0-9]/gi, "_") + ".json";
  a.click();
  URL.revokeObjectURL(url);
}

function copySaveString() {
  const jsonStr = JSON.stringify(gameState);
  const ta = document.getElementById("save-text");
  ta.value = jsonStr;
  ta.select();
  navigator.clipboard?.writeText(jsonStr);
  addLog("Save string copied to clipboard.", "sys");
}

function renderSettingsModal() {
  document.getElementById("set-autotick").checked = !!gameState.settings.autoTick;
  document.getElementById("set-infap").checked = !!gameState.settings.infiniteAP;
  document.getElementById("set-fasttravel").checked = !!gameState.settings.fastTravel;
  document.getElementById("set-coords").checked = !!gameState.settings.showCoords;
}

function setOpt(key, val) {
  gameState.settings[key] = val;
  saveMasterStore();
  renderAll();
}

// The automatic timer uses the same turn runner as the manual controls.
let autoTurnTimer = null;

function autoTurnDelay() {
  return Math.max(1000, Math.min(2147483000, Number(gameState.settings.autoTickInterval) || 12000));
}

function restartUrbanAutoTimer() {
  clearTimeout(autoTurnTimer);
  autoTurnTimer = gameState.settings.autoTick ? setTimeout(runAutomaticTurn, autoTurnDelay()) : null;
}

function runAutomaticTurn() {
  if (!gameState.settings.autoTick) return;
  advanceWorldTurn();
  restartUrbanAutoTimer();
}

renderAll();
