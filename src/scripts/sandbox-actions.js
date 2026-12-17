// QUICK CONTROLS
function instantRefillAP() {
  gameState.player.ap = gameState.player.maxAp;
  addLog("Action Points refilled to 50 AP.", "sys");
  renderAll();
}

function instantRevive() {
  const p = gameState.player;
  p.isZombie = false;
  p.prone = false;
  p.headshot = false;
  p.infected = false;
  p.maxHp = hasSkill("body_building") ? 60 : 50;
  p.hp = p.maxHp;
  p.ap = p.maxAp;
  addLog("Revivification complete: Full HP and 50 AP restored.", "heal");
  renderAll();
}

function grantBonusXP(amt) {
  gainXP(amt);
  addLog("Granted +" + amt + " XP.", "sys");
  renderAll();
}

function spawnSupplyDrop() {
  gameState.player.inventory.push(
    { name: "Shotgun", ammo: 2 }, { name: "Shotgun Shell" }, { name: "First Aid Kit" },
    { name: "Revivification Syringe" }, { name: "Toolbox" }, { name: "Fuel Can" }
  );
  addLog("Supply drop added to your inventory.", "heal");
  renderAll();
}

function spawnAlliesHere() {
  const p = gameState.player;
  const level = gameState.settings.npcStartLevel || 1;
  for (let i = 0; i < 3; i++) {
    const roleObj = AI_ROLES[i % AI_ROLES.length];
    gameState.npcs.push({
      id: "npc_ally_" + Date.now() + "_" + i,
      name: AI_FIRST_NAMES[(i + 2) % AI_FIRST_NAMES.length] + " " + AI_LAST_NAMES[(i + 4) % AI_LAST_NAMES.length],
      faction: "human", role: roleObj.role, behavior: roleObj.behavior, weapon: roleObj.weapon, bio: roleObj.bio,
      x: p.x, y: p.y, inside: p.inside, hp: 50, maxHp: 50, infected: false, level
    });
  }
  addLog("3 AI Survivors arrived at your location.", "heal");
  renderAll();
}

function spawnHordeHere() {
  const p = gameState.player;
  const level = gameState.settings.npcStartLevel || 1;
  for (let i = 0; i < 5; i++) {
    gameState.npcs.push({
      id: "zed_mob_" + Date.now() + "_" + i,
      name: "Rotter #" + (i + 1),
      faction: "zombie", role: "Undead", behavior: "zombie", weapon: "Claws & Teeth", bio: "A roaming Malton zombie.",
      x: p.x, y: p.y, inside: p.inside, hp: 50, maxHp: 50, prone: false, headshot: false, level
    });
  }
  addLog("5 zombies appeared at your location!", "combat");
  renderAll();
}
