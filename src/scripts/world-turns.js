// WORLD SIMULATION
function simulateNpcTurn() {
  const p = gameState.player;
  for (const npc of gameState.npcs) {
    const sameTile = (npc.x === p.x && npc.y === p.y && npc.inside === p.inside);
    const b = getBlockState(npc.x, npc.y);

    if (npc.faction === "human") {
      const localZeds = gameState.npcs.filter(z => z.faction === "zombie" && !z.prone && z.x === npc.x && z.y === npc.y && z.inside === npc.inside);
      const playerIsTarget = (p.isZombie && !p.prone && sameTile);

      if (localZeds.length > 0 || playerIsTarget) {
        if (playerIsTarget && Math.random() < 0.45) {
          let dmg = npc.weapon === "Shotgun" ? 10 : (npc.weapon === "Pistol" ? 5 : 3);
          if (npc.weapon === "Shotgun" || npc.weapon === "Pistol" || npc.weapon === "Flare Gun") dmg = applyFlakDamage(p, npc.weapon, dmg);
          p.hp = Math.max(0, p.hp - dmg);
          addLog(`<span class="name-human" onclick="inspectNPC('${npc.id}')">${npc.name}</span> hit you with a ${npc.weapon.toLowerCase()} for ${dmg} damage.`, "combat");
          if (p.hp === 0) { p.prone = true; addLog("You have been killed!", "combat"); }
        } else if (localZeds.length > 0) {
          const targetZed = localZeds[0];
          const dmg = npc.weapon === "Shotgun" ? 10 : (npc.weapon === "Pistol" ? 5 : 3);
          targetZed.hp = Math.max(0, targetZed.hp - dmg);
          if (targetZed.hp === 0) {
            targetZed.prone = true;
            if (sameTile) addLog(`<span class="name-human" onclick="inspectNPC('${npc.id}')">${npc.name}</span> killed ${targetZed.name} with a ${npc.weapon.toLowerCase()}.`, "combat");
          }
        }
        continue;
      }

      if (npc.behavior === "healer" || Math.random() < 0.25) {
        if (sameTile && !p.isZombie && p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + 10);
          p.infected = false;
          addLog(`<span class="name-human" onclick="inspectNPC('${npc.id}')">${npc.name}</span> healed you for 10 HP.`, "heal");
          continue;
        }
      }

      if (npc.behavior === "reviver") {
        const proneZed = gameState.npcs.find(z => z.faction === "zombie" && z.x === npc.x && z.y === npc.y && z.inside === npc.inside);
        if (proneZed && Math.random() < 0.35) {
          proneZed.faction = "human";
          proneZed.role = "Revived Citizen";
          proneZed.hp = 30;
          proneZed.prone = false;
          if (sameTile) addLog(`<span class="name-human" onclick="inspectNPC('${npc.id}')">${npc.name}</span> revived ${proneZed.name} with a syringe!`, "heal");
          continue;
        }
      }

      if (Math.random() < 0.22 && !(npc.x === 43 && npc.y === 16)) {
        if (npc.inside && b.mod.barricade >= 2) continue;
        npc.inside = false;
        npc.x = Math.max(0, Math.min(99, npc.x + (Math.floor(Math.random() * 3) - 1)));
        npc.y = Math.max(0, Math.min(99, npc.y + (Math.floor(Math.random() * 3) - 1)));
        const nb = getBlockState(npc.x, npc.y);
        if (nb.info.enterable && nb.mod.barricade <= 6) npc.inside = true;
      }
    } else {
      if (npc.prone) {
        if (Math.random() < 0.3) {
          npc.prone = false;
          npc.hp = npc.maxHp;
          if (sameTile) addLog(`<span class="name-zombie" onclick="inspectNPC('${npc.id}')">${npc.name}</span> stood up.`, "combat");
        }
        continue;
      }

      if (!p.isZombie && sameTile && Math.random() < 0.15) {
        const canBite = (npc.skills||[]).includes("infectious_bite");
        const bit = canBite && Math.random() < 0.5;
        const dmg = 3;
        p.hp = Math.max(0, p.hp - dmg);
        if (bit) p.infected = true;
        addLog(`<span class="name-zombie" onclick="inspectNPC('${npc.id}')">${npc.name}</span> ${bit ? "bit" : "clawed"} you for ${dmg} damage.${bit ? " You are infected!" : ""}`, "combat");
        if (p.hp === 0) killPlayer("You were killed by " + npc.name + ".");
        continue;
      }

      if (b.info.enterable && b.mod.barricade > 0 && Math.random() < 0.28) {
        b.mod.barricade--;
        if (npc.x === p.x && npc.y === p.y) {
          addLog(`${npc.name} attacked the barricades (${BARRICADE_SHORT[b.mod.barricade]}).`, "combat");
        }
        continue;
      }

      if (!npc.inside && Math.random() < 0.32) {
        npc.x = Math.max(0, Math.min(99, npc.x + (Math.floor(Math.random() * 3) - 1)));
        npc.y = Math.max(0, Math.min(99, npc.y + (Math.floor(Math.random() * 3) - 1)));
      }
    }
  }
}

function maintainNpcBuildings() {
  // Zombies sometimes enter buildings once the doors are open.
  for (const npc of gameState.npcs) {
    if (npc.faction !== "zombie" || npc.prone || npc.inside) continue;
    const block = getBlockState(npc.x, npc.y);
    if (block.info.enterable && block.mod.barricade === 0 && Math.random() < 0.22) {
      npc.inside = true;
    }
  }

  // Engineers reinforce quiet buildings up to the heavy barricade threshold.
  for (const npc of gameState.npcs) {
    if (npc.faction !== "human" || npc.behavior !== "barricader" || !npc.inside) continue;
    const block = getBlockState(npc.x, npc.y);
    if (block.mod.barricade >= 9) continue;
    const hostile = gameState.npcs.some(z => z.faction === "zombie" && !z.prone && z.x === npc.x && z.y === npc.y);
    if (!hostile && Math.random() < 0.18) {
      block.mod.barricade++;
      if (npc.x === gameState.player.x && npc.y === gameState.player.y) {
        addLog(npc.name + " reinforces the building barricades.", "sys");
      }
    }
  }
}

function worldDay() {
  return Math.floor(gameState.worldTick / 50);
}

function updateGeneratorFuel(previousDay) {
  const day = worldDay();
  if (day === previousDay) return;

  for (const [coordinates, mod] of Object.entries(gameState.blockMods)) {
    if (!mod.generator || mod.fuel <= 0) continue;
    // Older saves may have a running generator without a fuel timestamp.
    if (!Number.isFinite(mod.lastFuelDay)) mod.lastFuelDay = previousDay;
    const units = Math.floor((day - mod.lastFuelDay) / 5);
    if (units < 1) continue;

    mod.fuel = Math.max(0, mod.fuel - units);
    mod.lastFuelDay += units * 5;
    addLog("A generator at [" + coordinates + "] used fuel after five in-game days. Remaining fuel: " + mod.fuel + ".", "sys");
  }
}

function rememberScentContacts() {
  const player = gameState.player;
  if (!player.isZombie || player.prone) return;

  player.scentContacts ??= [];
  for (const npc of gameState.npcs) {
    if (npc.faction !== "human" || npc.prone || npc.x !== player.x ||
        npc.y !== player.y || npc.inside !== player.inside) continue;
    let contact = player.scentContacts.find(entry => entry.id === npc.id);
    if (!contact) {
      contact = { id: npc.id };
      player.scentContacts.push(contact);
    }
    Object.assign(contact, { x: npc.x, y: npc.y, inside: npc.inside, tick: gameState.worldTick });
  }
}

function updateFlareSignal() {
  const signal = gameState.lastFlareSignal;
  if (!signal) return;
  if (gameState.worldTick > signal.expires) {
    gameState.lastFlareSignal = null;
    return;
  }

  for (const npc of gameState.npcs) {
    if (npc.idleOut) continue;
    const dx = signal.x - npc.x;
    const dy = signal.y - npc.y;
    const distance = Math.abs(dx) + Math.abs(dy);
    if (distance === 0 || distance > signal.radius) continue;
    if (Math.abs(dx) >= Math.abs(dy)) npc.x += Math.sign(dx);
    else npc.y += Math.sign(dy);
    npc.inside = false;
  }
}

function limitNpcTravel(previousLocations) {
  for (const npc of gameState.npcs) {
    const previous = previousLocations.get(npc);
    if (npc.x === previous.x && npc.y === previous.y && !!npc.inside === !!previous.inside) continue;
    const blockedByFence = npc.faction === "zombie" && isSealedJunkyard(npc.x, npc.y);
    const readyToTravel = gameState.worldTick - (npc._lastTravelTick ?? -1000) >= 4;
    if (!blockedByFence && readyToTravel && Math.random() < 0.12) {
      npc._lastTravelTick = gameState.worldTick;
    } else {
      Object.assign(npc, previous);
    }
  }
}

function updateNpcLevels() {
  const { settings, worldTick } = gameState;
  const period = Math.floor(worldTick / 20);
  const npcLevels = period - Math.floor((settings.npcLastLevelTick ?? 0) / 20);
  if (npcLevels > 0) {
    for (const npc of gameState.npcs) npc.level = Math.min(50, Number(npc.level || 1) + npcLevels);
    settings.npcLastLevelTick = worldTick;
  }
}

function stepWorldTurn(playerAction) {
  const player = gameState.player;
  const wasProne = !!player.prone;
  const deaths = Number(player.stats?.deaths || 0);
  const previousDay = worldDay();
  rememberScentContacts();
  gameState.worldTick++;

  // Ordinary actions advance the clock every turn, but trigger AI every fourth action.
  if (playerAction) gameState._aiThrottleCounter = (gameState._aiThrottleCounter || 0) + 1;
  const simulateNpcs = !playerAction || gameState._aiThrottleCounter % 4 === 0;
  if (simulateNpcs || gameState.lastFlareSignal) {
    const locations = new Map(gameState.npcs.map(npc => [npc, { x: npc.x, y: npc.y, inside: npc.inside }]));
    if (simulateNpcs) {
      simulateNpcTurn();
      maintainNpcBuildings();
    }
    updateFlareSignal();
    limitNpcTravel(locations);
  }

  sanitizeSealedJunkyards();
  updateGeneratorFuel(previousDay);
  updateNpcLevels();
  if (!wasProne && player.prone) {
    player.stats ??= {};
    player.stats.deaths = deaths + 1;
    if (player.startedAsZombie && player.firstDied === undefined) {
      player.firstDied = "during the early outbreaks";
    }
  }
}

function advanceWorldTurn(ticks = 1, source = "wait") {
  if (!Number.isSafeInteger(ticks) || ticks < 1) return;
  const playerAction = source === "action" || source === "combat";
  processingWorldTurns = true;
  try {
    for (let turn = 0; turn < ticks; turn++) {
      if (source === "combat") {
        // A resolved attack advances time once per three attempts, per character.
        gameState._combatTurnCounter = ((gameState._combatTurnCounter || 0) + 1) % 3;
        if (gameState._combatTurnCounter !== 0) continue;
      }
      stepWorldTurn(playerAction);
    }
    renderAll();
  } finally {
    processingWorldTurns = false;
  }
  saveMasterStore();
}

const isSealedJunkyard = (x, y) => {
  const b = getBlockState(x, y);
  return !!b && b.cls === 'junkyard0' && !b.mod.fenceCut;
};

// Find the nearest adjacent non-junkyard tile. This also cleans up NPCs
// already saved on sealed junkyard coordinates by an earlier version.
function nearestSafeTile(x, y) {
  for (let radius = 1; radius <= 3; radius++) {
    const candidates = [];
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const nx = Math.max(0, Math.min(99, x + dx));
        const ny = Math.max(0, Math.min(99, y + dy));
        if (!isSealedJunkyard(nx, ny)) {
          candidates.push({x:nx, y:ny, d:Math.abs(dx)+Math.abs(dy)});
        }
      }
    }
    if (candidates.length) {
      candidates.sort((a,b) => a.d-b.d || a.y-b.y || a.x-b.x);
      return candidates[0];
    }
  }
  return {x, y};
}

function sanitizeSealedJunkyards() {
  const p = gameState.player;
  if (p && p.isZombie && p.inside && isSealedJunkyard(p.x, p.y)) {
    p.inside = false;
    addLog('The intact wire fence forces you back outside. Zombies cannot enter a sealed junkyard.', 'sys');
  }
  for (const npc of (gameState.npcs || [])) {
    if (npc.faction !== 'zombie' || !isSealedJunkyard(npc.x, npc.y)) continue;
    const safe = nearestSafeTile(npc.x, npc.y);
    npc.x = safe.x;
    npc.y = safe.y;
    npc.inside = false;
  }
}
