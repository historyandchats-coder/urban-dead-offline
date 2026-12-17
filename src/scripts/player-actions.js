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

function canJumpFromBuilding(block) {
  const name = block.name || "";
  const label = block.info?.label || "";
  if (block.cls === "club0" || /\bclub\b/i.test(name + " " + label)) return false;
  return ["hotel0", "building1", "towers0"].includes(block.cls) ||
    (block.cls === "building0" && /\b(?:building|motel|hotel|tower|necro\s*tech)\b/i.test(name)) ||
    /\b(?:hotel|motel|necro\s*tech|tower)\b/i.test(name + " " + label);
}

function jumpFromBuilding() {
  const p = gameState.player;
  if (!p.inside) {
    addLog("You must be inside an eligible building to jump.", "sys");
    renderAll();
    return;
  }
  const block = getBlockState(p.x, p.y);
  if (p.isZombie || p.prone || !canJumpFromBuilding(block)) {
    addLog("You cannot jump from this building.", "sys");
    renderAll();
    return;
  }
  if (!spendAP(1)) return;
  // Infection can kill a survivor while they spend AP to jump.
  if (p.isZombie) {
    renderAll();
    return;
  }

  recordPlayerDeath();
  p.hp = 0;
  p.prone = true;
  p.jumpPending = true;
  p.infected = false;
  p.inside = false;
  p.binocularsActive = false;
  addLog("You leap from " + block.name + ". Your body lies prone; choose Rise as a Zombie when ready.", "combat");
  renderAll();
}

function riseAfterJump() {
  const p = gameState.player;
  if (!p.jumpPending || !p.prone || p.isZombie) return;
  p.isZombie = true;
  p.prone = false;
  p.jumpPending = false;
  p.infected = false;
  p.hp = p.maxHp || 50;
  addLog("You rise from the body as a zombie.", "combat");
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

  if (discoverChristmasTree(p, b)) {
    advanceWorldTurn(1, "action");
    return;
  }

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
    addLog(b.cls === "park0" ? "You search the park, but find nothing of use." :
      "You search the area, but find nothing of use.", "normal");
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

function useItem(idx, targetNpcId = null) {
  const p = gameState.player;
  const item = p.inventory[idx];
  if (!item) return;
  if (item.name === "Christmas Tree") {
    putUpChristmasTree(idx);
    return;
  }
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
    reviveNPC(idx, targetNpcId, b);
    return;
  }

  if (item.name === "DNA Extractor") {
    const zed = gameState.npcs.find(n => n.x === p.x && n.y === p.y && n.inside === p.inside && n.faction === "zombie");
    if (!zed) {
      addLog("No zombies available here to sample.", "sys");
      renderAll();
      return;
    }
    if (p.ap > 0 || gameState.settings.infiniteAP) revealZombie(zed);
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
