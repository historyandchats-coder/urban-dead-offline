// MOVEMENT & FREE RUNNING
function movePlayer(nx, ny) {
  if (nx < 0 || nx > 99 || ny < 0 || ny > 99) return;
  const p = gameState.player;
  if (p.prone) {
    p.prone = false;
    p.hp = Math.max(1, p.hp);
    addLog("You get back on your feet.", "sys");
  }

  const dest = getBlockState(nx, ny);
  const curr = getBlockState(p.x, p.y);
  const moveCost = (p.isZombie && !hasSkill("lurching_gait")) ? 2 : 1;

  if (p.inside && !p.isZombie && hasSkill("free_running")) {
    if (!spendAP(moveCost)) return;
    p.x = nx;
    p.y = ny;
    p.inside = !!dest.info.enterable;
    if (dest.info.enterable) {
      addLog("You free-run across from " + curr.name + " into " + dest.name + " [" + nx + ", " + ny + "].", "normal");
    } else {
      addLog("You free-run across from " + curr.name + " and drop down to " + dest.name + " [" + nx + ", " + ny + "].", "normal");
    }
    advanceWorldTurn(1, "action");
    return;
  }

  if (p.inside) {
    if (!spendAP(1)) return;
    p.inside = false;
    addLog("You step outside " + curr.name + ".", "normal");
  }

  if (!spendAP(moveCost)) return;
  p.x = nx;
  p.y = ny;
  p.inside = false;
  addLog("You move to " + dest.name + " [" + nx + ", " + ny + "] in " + getSuburbName(nx, ny) + ".", "normal");
  advanceWorldTurn(1, "action");
}

function enterBuilding() {
  const p = gameState.player;
  if (p.prone) { addLog("Stand up first.", "sys"); renderAll(); return; }
  const b = getBlockState(p.x, p.y);
  if (!b.info.enterable || p.inside) return;

  if (p.isZombie && b.mod.barricade === 1 && !hasSkill("memories_life")) {
    addLog("The doors to " + b.name + " are closed. Without Memories of Life, you cannot open them.", "sys");
    renderAll();
    return;
  }
  if (p.isZombie && b.mod.barricade >= 2) {
    addLog("The doors to " + b.name + " are barricaded (" + BARRICADE_SHORT[b.mod.barricade] + "). Smash the barricades first.", "combat");
    renderAll();
    return;
  }
  if (!spendAP(1)) return;
  p.inside = true;
  addLog(b.mod.barricade >= 2 ? ("You slip past the " + BARRICADE_SHORT[b.mod.barricade] + " barricades into " + b.name + ".") : ("You enter " + b.name + "."), "normal");
  advanceWorldTurn(1, "action");
}

function exitBuilding() {
  const p = gameState.player;
  if (!p.inside) return;
  const b = getBlockState(p.x, p.y);
  if (p.isZombie && b.mod.barricade >= 2) {
    addLog("You are trapped inside by barricades! Smash the barricades to break out.", "combat");
    renderAll();
    return;
  }
  if (!spendAP(1)) return;
  p.inside = false;
  addLog("You step outside onto the street.", "normal");
  advanceWorldTurn(1, "action");
}

function standUpZombie() {
  const p = gameState.player;
  if (!p.isZombie || !p.prone) return;
  let cost = (hasSkill("ankle_grab") ? 1 : 10) + (p.headshot ? 5 : 0);
  if (!spendAP(cost)) return;
  p.prone = false;
  p.headshot = false;
  p.hp = p.maxHp;
  addLog("You lurch back to your feet (" + cost + " AP spent), ready to hunt again.", "combat");
  renderAll();
}

function closeDoors() {
  const p = gameState.player;
  const b = getBlockState(p.x, p.y);
  if (p.isZombie || !p.inside || b.mod.barricade !== 0) return;
  if (!spendAP(1)) return;
  b.mod.barricade = 1;
  addLog("You pull the doors of " + b.name + " shut.", "normal");
  advanceWorldTurn(1, "action");
}

function openDoors() {
  const p = gameState.player;
  const b = getBlockState(p.x, p.y);
  if (p.isZombie || !p.inside || b.mod.barricade !== 1) return;
  if (!spendAP(1)) return;
  b.mod.barricade = 0;
  addLog("You open the doors of " + b.name + ".", "normal");
  advanceWorldTurn(1, "action");
}

function barricadeBuilding() {
  const p = gameState.player;
  const b = getBlockState(p.x, p.y);
  if (p.isZombie || !p.inside) return;
  const maxAllowed = hasSkill("construction") ? 9 : 7;
  if (b.mod.barricade >= maxAllowed) {
    addLog("You cannot reinforce this barricade any further without Construction (or it is already at EHB).", "sys");
    renderAll();
    return;
  }
  if (!spendAP(1)) return;
  b.mod.barricade++;
  gainXP(1);
  addLog("You reinforce the barricades (+1 XP). " + BARRICADE_NAMES[b.mod.barricade], "normal");
  advanceWorldTurn(1, "action");
}

function dismantleBarricade() {
  const p = gameState.player;
  const b = getBlockState(p.x, p.y);
  if (b.mod.barricade <= 0) return;
  if (!spendAP(1)) return;
  const hasCrowbar = p.inventory.some(i => i.name === "Crowbar");
  const drop = (p.isZombie || hasCrowbar || Math.random() < 0.65) ? 1 : 0;
  if (drop > 0) {
    b.mod.barricade = Math.max(0, b.mod.barricade - 1);
    if (p.isZombie) gainXP(1);
    addLog((p.isZombie ? "You claw and smash at the barricades (+1 XP). " : "You pry apart part of the barricade. ") + BARRICADE_NAMES[b.mod.barricade], "combat");
  } else {
    addLog("You tug at the barricades, but they hold firm.", "normal");
  }
  advanceWorldTurn(1, "action");
}

function necronetScan() {
  const p = gameState.player;
  const b = getBlockState(p.x, p.y);
  if (!p.inside || b.cls !== "building1" || !b.mod.generator || b.mod.fuel <= 0) return;
  if (!spendAP(1)) return;
  let zedCount = 0;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      zedCount += gameState.npcs.filter(n => n.x === p.x + dx && n.y === p.y + dy && n.faction === "zombie").length;
    }
  }
  addLog("NecroNet Terminal Scan: Detecting " + zedCount + " undead signatures within 2 blocks of " + b.name + ".", "radio");
  renderAll();
}

function manufactureSyringe() {
  const p = gameState.player;
  const b = getBlockState(p.x, p.y);
  if (!p.inside || b.cls !== "building1" || !b.mod.generator || b.mod.fuel <= 0) return;
  if (!spendAP(10)) return;
  p.inventory.push({ name: "Revivification Syringe" });
  addLog("You synthesize a fresh Revivification Syringe at the NecroNet lab terminal (10 AP).", "heal");
  renderAll();
}

function searchArea() {
  const p = gameState.player;
  if (p.isZombie) return;
  const b = getBlockState(p.x, p.y);
  if (!spendAP(1)) return;

  let findChance = b.info.enterable ? 0.44 : 0.18;
  if (b.cls === "mall0" && hasSkill("bargain_hunt")) findChance = 0.72;
  if ((b.cls === "hospital0" || b.cls === "building1") && hasSkill("lab_exp")) findChance = 0.65;

  if (Math.random() < findChance) {
    const pool = b.info.loot;
    const itemName = pool[Math.floor(Math.random() * pool.length)];
    const newItem = { name: itemName };
    if (itemName === "Pistol") newItem.ammo = 6;
    if (itemName === "Shotgun") newItem.ammo = 2;
    if (itemName === "Flare Gun") newItem.ammo = 1;
    p.inventory.push(newItem);
    addLog("Searching " + b.name + ", you find a " + itemName + "!", "heal");
  } else {
    addLog("You search the area, but find nothing of use.", "normal");
  }
  advanceWorldTurn(1, "action");
}

function setSafehouseHere() {
  const p = gameState.player;
  const b = getBlockState(p.x, p.y);
  if (!p.inside) return;
  p.safehouse = { x: p.x, y: p.y, name: b.name };
  addLog("You set " + b.name + " [" + p.x + ", " + p.y + "] as your safehouse.", "sys");
  renderAll();
}

function sprayGraffiti() {
  const p = gameState.player;
  const sprayIdx = p.inventory.findIndex(i => i.name === "Spray Can");
  if (sprayIdx === -1) return;
  const msg = prompt("Enter graffiti tag message (max 45 chars):", "Yagoton Revivification Clinic HQ");
  if (!msg) return;
  if (!spendAP(1)) return;
  const b = getBlockState(p.x, p.y);
  b.mod.graffiti = msg.slice(0, 45);
  if (hasSkill("tag_skill")) gainXP(2);
  addLog("You spraypaint '" + b.mod.graffiti + "' onto a wall." + (hasSkill("tag_skill") ? " (+2 XP)" : ""), "normal");
  renderAll();
}

// Firearm damage is reduced by a flak jacket according to weapon type.
function wInfoForFlakAttack(target, weaponName) {
  return !gameState.player.isZombie && ["Pistol", "Shotgun", "Flare Gun"].includes(weaponName);
}

function applyFlakDamage(target, weaponName, damage) {
  const wearingFlak = target && (target.inventory || []).some(i => i && i.name === "Flak Jacket");
  if (!wearingFlak) return damage;
  if (weaponName === "Pistol") return Math.max(0, Math.min(damage, 4));
  if (weaponName === "Shotgun") return Math.max(0, Math.min(damage, 8));
  if (weaponName === "Flare Gun") return Math.max(0, Math.min(damage, 12));
  return damage;
}

// COMBAT ENGINE
function attackNPC(npcId, weaponMode) {
  const p = gameState.player;
  const npc = gameState.npcs.find(n => n.id === npcId);
  if (!npc || npc.x !== p.x || npc.y !== p.y || npc.inside !== p.inside) return;

  if (!spendAP(1)) return;

  let hitChance = 25;
  let damage = 1;
  let weaponLabel = "punch";
  let isZombieAttack = p.isZombie;

  if (isZombieAttack) {
    if (weaponMode === "bite") {
      weaponLabel = "bite";
      hitChance = 20 + (hasSkill("vigour_mortis") ? 10 : 0);
      damage = 4;
    } else {
      weaponLabel = "claw";
      hitChance = 25 + (hasSkill("vigour_mortis") ? 10 : 0) + (hasSkill("death_grip") ? 15 : 0);
      damage = hasSkill("rend_flesh") ? 3 : 2;
    }
  } else {
    if (weaponMode === "punch") {
      weaponLabel = "punch";
      hitChance = 25 + (hasSkill("hand_to_hand") ? 15 : 0);
      damage = 1;
    } else {
      const invItem = p.inventory[parseInt(weaponMode, 10)];
      if (!invItem) return;
      const wInfo = ITEMS_INFO[invItem.name];
      weaponLabel = invItem.name;
      damage = wInfo.dmg;
      hitChance = wInfo.acc;
      if (wInfo.type === "weapon") {
        if (invItem.ammo <= 0) {
          addLog("Your " + invItem.name + " clicks empty! Reload it first.", "sys");
          renderAll();
          return;
        }
        invItem.ammo--;
        if (wInfo.singleUse) p.inventory.splice(parseInt(weaponMode, 10), 1);
        if (hasSkill("basic_firearms")) hitChance += 25;
        if (invItem.name === "Pistol" && hasSkill("pistol_train")) hitChance += 25;
        if (invItem.name === "Pistol" && hasSkill("advanced_pistol_train")) hitChance += 10;
        if (invItem.name === "Shotgun" && hasSkill("shotgun_train")) hitChance += 25;
        if (invItem.name === "Shotgun" && hasSkill("advanced_shotgun_train")) hitChance += 10;
      } else if (wInfo.type === "melee") {
        if (hasSkill("hand_to_hand")) hitChance += 15;
        if (wInfo.skill && hasSkill(wInfo.skill)) hitChance += 15;
      }
    }
  }

  const roll = Math.random() * 100;
  if (roll < hitChance) {
    if (wInfoForFlakAttack(npc, weaponLabel)) damage = applyFlakDamage(npc, weaponLabel, damage);
    npc.hp = Math.max(0, npc.hp - damage);
    gainXP(damage);
    let extra = "";
    if (isZombieAttack && weaponMode === "bite") {
      const biteHeal = hasSkill("feeding_drag") ? 3 : 2;
      p.hp = Math.min(p.maxHp, p.hp + biteHeal);
      extra += " You feed on their flesh (+" + biteHeal + " HP).";
      if (hasSkill("infectious_bite") && npc.faction === "human") {
        npc.infected = true;
        extra += " They are now infected!";
      }
    }
    if (npc.hp === 0) {
      gainXP(10);
      if (npc.faction === "zombie") {
        npc.prone = true;
        npc.headshot = hasSkill("headshot");
        addLog("You hit " + npc.name + " with a " + weaponLabel + " for " + damage + " damage, dropping them to the ground!" + (npc.headshot ? " (HEADSHOT!)" : "") + " (+" + (damage + 10) + " XP)", "combat");
      } else {
        npc.faction = "zombie";
        npc.role = "Undead";
        npc.hp = 50;
        npc.prone = true;
        addLog("You hit " + npc.name + " with a " + weaponLabel + " for " + damage + " damage, killing them!" + extra, "combat");
      }
    } else {
      addLog("You hit " + npc.name + " with a " + weaponLabel + " for " + damage + " damage. (+" + damage + " XP)" + extra, "combat");
    }
  } else {
    addLog("You attack " + npc.name + " with a " + weaponLabel + ", but miss (" + Math.round(hitChance) + "%).", "normal");
  }

  return true;
}

function useItem(idx, targetNpcId = null) {
  const p = gameState.player;
  const item = p.inventory[idx];
  if (!item) return;
  const info = ITEMS_INFO[item.name];
  const b = getBlockState(p.x, p.y);

  if (info.type === "ammo") {
    const gun = p.inventory.find(i => i.name === info.for && (i.ammo || 0) < info.cap);
    if (!gun) {
      addLog("You have no " + info.for + " that needs reloading.", "sys");
      renderAll();
      return;
    }
    if (!spendAP(1)) return;
    gun.ammo = info.cap;
    p.inventory.splice(idx, 1);
    addLog("You reload your " + info.for + ".", "normal");
    renderAll();
    return;
  }

  if (item.name === "First Aid Kit") {
    if (!spendAP(1)) return;
    let healAmt = 5;
    if (hasSkill("first_aid")) healAmt = 10;
    if (hasSkill("surgery") && p.inside && (b.cls === "hospital0" || b.cls === "fort0") && b.mod.generator && b.mod.fuel > 0) {
      healAmt = 15;
    }
    if (!targetNpcId || targetNpcId === "self") {
      p.hp = Math.min(p.maxHp, p.hp + healAmt);
      p.infected = false;
      p.inventory.splice(idx, 1);
      addLog("You use a First Aid Kit on yourself (+" + healAmt + " HP, infection cured).", "heal");
    } else {
      const npc = gameState.npcs.find(n => n.id === targetNpcId);
      if (npc) {
        npc.hp = Math.min(npc.maxHp, npc.hp + healAmt);
        npc.infected = false;
        p.inventory.splice(idx, 1);
        gainXP(5);
        addLog("You healed " + npc.name + " for " + healAmt + " HP (+5 XP).", "heal");
      }
    }
    renderAll();
    return;
  }

  if (item.name === "Revivification Syringe") {
    const zed = (targetNpcId && targetNpcId !== "self")
      ? gameState.npcs.find(n => n.id === targetNpcId)
      : gameState.npcs.find(n => n.x === p.x && n.y === p.y && n.inside === p.inside && n.faction === "zombie");
    if (!zed) {
      addLog("No zombies available here to inject.", "sys");
      renderAll();
      return;
    }
    if (!spendAP(1)) return;
    p.inventory.splice(idx, 1);
    if (!hasSkill("necrotech") && Math.random() < 0.45) {
      addLog("Without NecroTech Employment training, you fumble the syringe and waste it.", "combat");
    } else {
      zed.faction = "human";
      zed.role = "Revived Survivor";
      zed.behavior = "fighter";
      zed.hp = 25;
      zed.prone = false;
      gainXP(10);
      addLog("You inject " + zed.name + " with a Revivification Syringe, restoring them to life (+10 XP)!", "heal");
    }
    renderAll();
    return;
  }

  if (item.name === "DNA Extractor") {
    const zed = gameState.npcs.find(n => n.x === p.x && n.y === p.y && n.inside === p.inside && n.faction === "zombie");
    if (!zed) {
      addLog("No zombies available here to sample.", "sys");
      renderAll();
      return;
    }
    if (!spendAP(1)) return;
    gainXP(4);
    addLog("You extract a necrotic tissue sample from " + zed.name + " (+4 XP).", "heal");
    renderAll();
    return;
  }

  if (item.name === "Portable Generator") {
    if (!p.inside) { addLog("Generators can only be set up inside a building.", "sys"); renderAll(); return; }
    if (b.mod.generator) { addLog("A portable generator has already been set up here.", "sys"); renderAll(); return; }
    if (!spendAP(1)) return;
    b.mod.generator = true;
    b.mod.fuel = 2;
    b.mod.lastFuelDay = worldDay();
    p.inventory.splice(idx, 1);
    gainXP(5);
    addLog("You set up the portable generator. It is now running (+5 XP).", "heal");
    renderAll();
    return;
  }

  if (item.name === "Fuel Can") {
    if (!p.inside || !b.mod.generator) { addLog("No generator inside this building.", "sys"); renderAll(); return; }
    if (!spendAP(1)) return;
    b.mod.fuel = Math.min(10, b.mod.fuel + 4);
    b.mod.lastFuelDay = worldDay();
    p.inventory.splice(idx, 1);
    gainXP(3);
    addLog("You refuel the generator (Fuel: " + b.mod.fuel + "/10, +3 XP).", "heal");
    renderAll();
    return;
  }

  if (info.type === "drink") {
    if (!spendAP(1)) return;
    p.hp = Math.min(p.maxHp, p.hp + 1);
    p.inventory.splice(idx, 1);
    addLog("You drink the " + item.name + " (+1 HP).", "heal");
    renderAll();
    return;
  }
  if (item.name === "Book") {
    if (!spendAP(1)) return;
    const xpGain = (p.charClass === "Doctor" || p.charClass === "Lab Tech") ? 2 : 1;
    if (Math.random() < 0.35) {
      gainXP(xpGain);
      addLog("You read the book and gain +" + xpGain + " XP.", "heal");
    } else {
      addLog("You read a few pages of the book.", "normal");
    }
    renderAll();
    return;
  }
  if (item.name === "Newspaper") {
    addLog("HEADLINE: 'MALTON QUARANTINE CONTINUES - NECROTECH FACILITIES UNDER HEAVY GUARD.'", "sys");
    renderAll();
    return;
  }
}

function dropSelectedItem() {
  const sel = document.getElementById("drop-select");
  if (!sel || sel.value === "") return;
  const idx = parseInt(sel.value, 10);
  const item = gameState.player.inventory[idx];
  if (!item) return;
  gameState.player.inventory.splice(idx, 1);
  addLog("You drop the " + item.name + ".", "normal");
  renderAll();
}

function speakLocal() {
  const input = document.getElementById("speech-input");
  const p = gameState.player;
  const text = input.value.trim();
  if (p.prone || !text) return;
  if (p.isZombie && !hasSkill("death_rattle")) {
    addLog("You groan incoherently. (Unlock Death Rattle to speak as a zombie.)", "sys");
    input.value = "";
    renderAll();
    return;
  }
  if (!spendAP(1)) return;
  const formatted = p.isZombie ? text.replace(/[^abghmnrz!? ]/gi, "r") : text;
  addLog("You say \"" + esc(formatted) + "\"", "speech");
  input.value = "";

  const nearbyHumans = gameState.npcs.filter(n => n.faction === "human" && n.x === p.x && n.y === p.y && n.inside === p.inside);
  if (!p.isZombie && nearbyHumans.length > 0) {
    const responder = nearbyHumans[0];
    const replies = [
      "OOooooo yeah! Keep Bale Mall at VSB+2 so free runners can get in.",
      "If you spot any zombies outside, call them out so we can syringe them.",
      "Check the NecroNet terminal if you need to scan the surrounding blocks.",
      "I've got plenty of first aid kits if anyone takes a hit."
    ];
    addLog(`<span class="name-human" onclick="inspectNPC('${responder.id}')">${responder.name}</span> said "${replies[Math.floor(Math.random() * replies.length)]}"`, "speech");
  }
  renderAll();
}

function broadcastRadio() {
  const p = gameState.player;
  const input = document.getElementById("radio-input");
  const message = input.value.trim().slice(0, 240);
  if (!message) return;

  const block = getBlockState(p.x, p.y);
  if (p.isZombie || !p.inside || !block.mod.transceiver || !hasPower(block)) {
    addLog("Broadcasting requires you to be inside a building with an installed transceiver and a fueled generator.", "sys");
    renderAll();
    return;
  }
  if (p.radioFreq >= 26 && p.radioFreq <= 28 && !hasSkill("radio_op")) {
    addLog("You need Radio Operation to broadcast on restricted frequencies (26.00–28.00 MHz).", "sys");
    renderAll();
    return;
  }
  if (!spendAP(1)) return;

  gameState.radioMessages ??= [];
  gameState.radioMessages.push({
    freq: p.radioFreq, message, x: p.x, y: p.y, tick: gameState.worldTick, sender: p.name
  });
  if (gameState.radioMessages.length > 100) gameState.radioMessages = gameState.radioMessages.slice(-100);
  addLog("[Radio " + p.radioFreq.toFixed(2) + " MHz] You broadcast: \"" + esc(message) + "\"", "radio");
  input.value = "";
  renderAll();
}

function tuneRadio() {
  const val = parseFloat(prompt("Enter frequency (25.00 - 29.00 MHz):", gameState.player.radioFreq.toFixed(2)));
  if (!isNaN(val) && val >= 25.0 && val <= 29.0) {
    if (!spendAP(1)) return;
    gameState.player.radioFreq = val;
    addLog("Portable radio retuned to " + val.toFixed(2) + " MHz.", "radio");
    renderAll();
  }
}
