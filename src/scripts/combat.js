function killPlayer(reason) {
  const player = gameState.player;
  if (!player.prone) recordPlayerDeath();
  if (player.safehouse) player.safehouse.scouted = false;
  player.hp = 0;
  player.isZombie = true;
  player.prone = true;
  player.infected = false;
  player.maxHp = hasSkill("flesh_rot") || hasSkill("body_building") ? 60 : 50;
  addLog(reason + " You have died and risen as a zombie!", "combat");
  saveMasterStore();
}

function recordPlayerDeath() {
  initializePlayerCombatRecord(gameState.player).deaths++;
}

function isKnownNPC(npc) {
  const { contacts, knownZombies = {} } = gameState.player;
  return npc.faction !== "zombie" ||
    (Object.hasOwn(contacts, npc.id) && Boolean(contacts[npc.id])) ||
    (knownZombies !== null && Object.hasOwn(knownZombies, npc.id) && Boolean(knownZombies[npc.id]));
}

function revealZombie(npc) {
  if (npc?.faction !== "zombie") return;
  const player = gameState.player;
  player.knownZombies ??= {};
  player.knownZombies[npc.id] = true;
}

function rememberNpcScent(npc) {
  const player = gameState.player;
  player.scentContacts ??= [];
  let contact = player.scentContacts.find(entry => entry.id === npc.id);
  if (!contact) {
    contact = { id: npc.id };
    player.scentContacts.push(contact);
  }
  Object.assign(contact, { x: npc.x, y: npc.y, inside: npc.inside, tick: gameState.worldTick });
  return contact;
}

function applyFlakDamage(target, weaponName, damage) {
  if (!target?.inventory?.some(item => item?.name === "Flak Jacket")) return damage;
  if (weaponName === "Pistol") return Math.max(0, Math.min(damage, 4));
  if (weaponName === "Shotgun") return Math.max(0, Math.min(damage, 8));
  if (weaponName === "Flare Gun") return Math.max(0, Math.min(damage, 12));
  return damage;
}

function meleeTrainingBonus(weapon) {
  return (hasSkill("hand_to_hand") ? 15 : 0) + (weapon?.skill && hasSkill(weapon.skill) ? 15 : 0);
}

function clawHitChance() {
  return 25 + (hasSkill("vigour_mortis") ? 10 : 0) + (hasSkill("death_grip") ? 15 : 0);
}

function characterHitChance(name, weapon) {
  if (name === "Crowbar") return 20;
  // Knife attacks against characters use a 20% base. Barricades use the item table.
  if (name === "Knife") return 20 + meleeTrainingBonus(weapon) + (hasSkill("knife_combat") ? 15 : 0);
  if (weapon.type === "melee") return weapon.acc + meleeTrainingBonus(weapon);

  let chance = weapon.acc;
  if (weapon.type === "weapon") {
    if (hasSkill("basic_firearms")) chance += 25;
    if (name === "Pistol" && hasSkill("pistol_train")) chance += 25;
    if (name === "Pistol" && hasSkill("advanced_pistol_train")) chance += 10;
    if (name === "Shotgun" && hasSkill("shotgun_train")) chance += 25;
    if (name === "Shotgun" && hasSkill("advanced_shotgun_train")) chance += 10;
  }
  return chance;
}

function attackNPC(npcId, mode) {
  const player = gameState.player;
  const npc = gameState.npcs.find(target => target.id === npcId);
  const stats = ensureCombatStats(player);
  const wasZombie = !!player.isZombie;
  if (npc) {
    player.attackTargetId = npcId;
    if (wasZombie && npc.faction === "human") {
      rememberNpcScent(npc).name = npc.name;
      player.scentContacts = player.scentContacts.slice(-20);
    }
    revealZombie(npc);
  }

  const sameLocation = npc && npc.x === player.x && npc.y === player.y && npc.inside === player.inside;
  const resolved = sameLocation && resolveNpcAttack(player, npc, mode, stats, wasZombie);
  if (!npc || npc.prone || npc.hp <= 0) {
    const replacement = gameState.npcs.find(target => target.id !== npcId && !target.prone && target.hp > 0 &&
      target.x === player.x && target.y === player.y && target.inside === player.inside);
    player.attackTargetId = replacement?.id ?? null;
    if (!resolved) renderAll();
  }
  if (resolved) advanceWorldTurn(1, "combat");
  return resolved || undefined;
}

function resolveNpcAttack(player, npc, mode, stats, wasZombie) {
  if (!spendAP(1)) return false;

  let damage = 1;
  let weaponLabel = "punch";
  let hitChance = 25 + meleeTrainingBonus();
  if (player.isZombie) {
    if (mode === "bite") {
      weaponLabel = "bite";
      hitChance = 20 + (hasSkill("vigour_mortis") ? 10 : 0);
      damage = 4;
    } else {
      weaponLabel = "claw";
      hitChance = clawHitChance();
      damage = hasSkill("rend_flesh") ? 3 : 2;
    }
  } else if (mode !== "punch") {
    const index = Number.parseInt(mode, 10);
    const item = player.inventory[index];
    const weapon = item && ITEMS_INFO[item.name];
    if (!weapon) return false;
    if (weapon.type === "weapon") {
      if (item.ammo <= 0) {
        addLog("Your " + item.name + " clicks empty! Reload it first.", "sys");
        renderAll();
        return false;
      }
      item.ammo--;
      if (weapon.singleUse) player.inventory.splice(index, 1);
      damage = applyFlakDamage(npc, item.name, weapon.dmg);
    } else {
      damage = weapon.dmg;
    }
    weaponLabel = item.name;
    hitChance = characterHitChance(item.name, weapon);
  }

  if (!(Math.random() * 100 < hitChance)) {
    addLog("You attack " + npc.name + " with a " + weaponLabel + ", but miss (" + Math.round(hitChance) + "%).", "normal");
    return true;
  }

  const wasStanding = npc.hp > 0 && !npc.prone;
  npc.hp = Math.max(0, npc.hp - damage);
  gainXP(damage);
  let extra = "";
  if (player.isZombie && mode === "bite") {
    const healing = hasSkill("feeding_drag") ? 3 : 2;
    player.hp = Math.min(player.maxHp, player.hp + healing);
    extra = " You feed on their flesh (+" + healing + " HP).";
    if (hasSkill("infectious_bite") && npc.faction === "human") {
      npc.infected = true;
      extra += " They are now infected!";
    }
  }

  const hit = "You hit " + npc.name + " with a " + weaponLabel + " for " + damage + " damage";
  if (npc.hp !== 0) {
    addLog(hit + ". (+" + damage + " XP)" + extra, "combat");
    return true;
  }

  if (wasStanding && (npc.faction === "human" || npc.faction === "zombie")) {
    const victim = npc.faction === "human" ? "survivorsKilled" : "zombiesKilled";
    stats[victim]++;
    stats[victim + (wasZombie ? "AsZombie" : "AsSurvivor")]++;
  }
  gainXP(10);
  npc.prone = true;
  if (npc.faction === "zombie") {
    npc.headshot = hasSkill("headshot");
    addLog(hit + ", dropping them to the ground!" + (npc.headshot ? " (HEADSHOT!)" : "") + " (+" + (damage + 10) + " XP)", "combat");
  } else {
    npc.faction = "zombie";
    npc.role = "Undead";
    npc.hp = 50;
    addLog(hit + ", killing them!" + extra, "combat");
  }
  return true;
}

function reviveNPC(index, targetId, block) {
  const player = gameState.player;
  const target = targetId && targetId !== "self"
    ? gameState.npcs.find(npc => npc.id === targetId)
    : gameState.npcs.find(npc => npc.faction === "zombie" && npc.prone &&
      npc.x === player.x && npc.y === player.y && npc.inside === player.inside);
  if (target?.faction !== "zombie" || !target.prone) {
    addLog("A Revivification Syringe can only revive a prone zombie body.", "sys");
    renderAll();
    return;
  }

  const brainRot = target.skills?.includes("brain_rot") || target.brainRot === true || target.brain_rot === true;
  if (brainRot) {
    if (!player.inside || block.cls !== "building1" || !hasPower(block) || !hasSkill("necronet")) {
      addLog("Reviving a Brain Rotter requires NecroNet Access inside a powered NecroTech building with fuel.", "sys");
      renderAll();
      return;
    }
  } else if (!hasSkill("lab_exp")) {
    addLog("Lab Experience is required to use a Revivification Syringe.", "sys");
    renderAll();
    return;
  }

  revealZombie(target);
  if (!spendAP(1)) return;
  player.inventory.splice(index, 1);
  if (!hasSkill("necrotech") && Math.random() < 0.45) {
    addLog("Without NecroTech Employment training, you fumble the syringe and waste it.", "combat");
  } else {
    target.faction = "human";
    target.role = "Revived Survivor";
    target.behavior = "fighter";
    target.hp = 25;
    target.prone = false;
    ensureCombatStats(player).revivesGiven++;
    gainXP(10);
    addLog("You inject " + target.name + " with a Revivification Syringe, restoring them to life (+10 XP)!", "heal");
  }
  renderAll();
}

function barricadeHitChance(name) {
  if (name === "Crowbar") return 20;
  if (name === "punch") return Math.floor((25 + meleeTrainingBonus()) / 2);
  const weapon = ITEMS_INFO[name];
  return Math.floor((weapon.acc + meleeTrainingBonus(weapon)) / 2);
}

function humanBarricadeAttack() {
  const player = gameState.player;
  const block = getBlockState(player.x, player.y);
  const selector = document.getElementById("cade-weapon");
  if (player.isZombie || !block.info.enterable || block.mod.barricade <= 0 || !selector) return;
  const name = selector.value === "punch" ? "punch" : player.inventory[Number(selector.value)]?.name;
  if (name !== "punch" && ITEMS_INFO[name]?.type !== "melee") {
    addLog("Knives and firearms have no effect on barricades.", "sys");
    renderAll();
    return;
  }
  if (!spendAP(1)) return;

  const chance = barricadeHitChance(name);
  const hit = Math.random() * 100 < chance;
  if (hit) block.mod.barricade--;
  if (name === "Crowbar") {
    addLog(hit
      ? "You use your crowbar to weaken the barricades (20% chance). " + BARRICADE_NAMES[block.mod.barricade]
      : "Your crowbar attack fails to damage the barricades (20% chance).", hit ? "combat" : "normal");
  } else {
    addLog(hit
      ? "You strike the barricades with your " + name + " and weaken them (" + chance + "% chance). " + BARRICADE_NAMES[block.mod.barricade]
      : "Your " + name + " attack fails to damage the barricades (" + chance + "% chance).", hit ? "combat" : "normal");
  }
  advanceWorldTurn(1, "action");
}

function dismantleBarricade() {
  const player = gameState.player;
  if (!player.isZombie) {
    humanBarricadeAttack();
    return;
  }
  const block = getBlockState(player.x, player.y);
  if (!block.info.enterable || block.mod.barricade <= 0 || !spendAP(1)) return;
  const chance = Math.floor(clawHitChance() / 2);
  if (Math.random() * 100 < chance) {
    block.mod.barricade--;
    gainXP(1);
    addLog("You claw at the barricades and weaken them (" + chance + "% chance). " + BARRICADE_NAMES[block.mod.barricade] + " (+1 XP)", "combat");
  } else {
    addLog("Your claws fail to damage the barricades (" + chance + "% chance).", "normal");
  }
  advanceWorldTurn(1, "action");
}
