function hashCoord(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 1274126177;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function getSuburbIndex(x, y) {
  return Math.floor(y / 10) * 10 + Math.floor(x / 10);
}

function getSuburbName(x, y) {
  return MALTON_SUBURBS[getSuburbIndex(x, y)] || "Malton";
}

function getAuthenticTile(x, y) {
  const entry = WORLD_10K[y * 100 + x];
  let name = entry ? entry[0] : "Street";
  let cls = entry ? CLASS_LIST[entry[1]] : "street0";
  const key = x + "," + y;
  if (NT_COORDS.has(key)) {
    cls = "building1";
  }
  return { name, cls };
}

// MULTI-SLOT SAVE ARCHITECTURE
const MASTER_STORAGE_KEY = "UD_OFFLINE_10K_CLASSIC_V1_" + (location.pathname || "offline").replace(/[^a-z0-9]/gi, "_");

function loadMasterStore() {
  try {
    const raw = localStorage.getItem(MASTER_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { activeSlotId: "slot_1", slots: {} };
}

// Rendering an imported character can call saveMasterStore through several renderers.
let previewingSaveImport = false;
let processingWorldTurns = false;

function saveMasterStore() {
  if (previewingSaveImport || processingWorldTurns) return;
  try {
    masterStore.slots[masterStore.activeSlotId] = gameState;
    localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(masterStore));
  } catch (e) {}
}

// AI SURVIVORS & ZOMBIES (Including classic Yagoton Clinic regulars)
const AI_FIRST_NAMES = ["Marcus","Elena","Sgt. Miller","Dr. Vance","Sarah","Darius","Kira","Hector","Nadia","Cole","Tessa","Gideon","Maya","Bram","Vesper","Orlok","Caleb","Rowan","Juno","Soren"];
const AI_LAST_NAMES = ["Vance","Kerr","Mercer","Holloway","Frost","Graves","Steele","Reyes","Bishop","Cross","Sterling","Vane","Thorne","Murnau","Harker","Black"];
const AI_ROLES = [
  { role: "Medic", behavior: "healer", bio: "ER nurse patrolling Yagoton safehouses with First Aid Kits.", weapon: "Pistol" },
  { role: "Engineer", behavior: "barricader", bio: "Maintaining Yagoton Barricade Plan levels across malls and churches.", weapon: "Crowbar" },
  { role: "Soldier", behavior: "fighter", bio: "Quarantine trooper clearing undead from Bale Mall and St Swithun's Church.", weapon: "Shotgun" },
  { role: "NecroTech Scientist", behavior: "reviver", bio: "Operating out of the Whatmore Building [NT] Revivification Clinic.", weapon: "Revivification Syringe" },
  { role: "Scavenger", behavior: "fighter", bio: "Looting Bale Mall and local hardware stores.", weapon: "Crowbar" }
];

function createInitialNPCs(centerX, centerY) {
  const npcs = [];
  let idCounter = 1;

  // Classic Yagoton Revivification Clinic crew at the Whatmore Building [43, 16]
  if (centerX === 43 && centerY === 16) {
    npcs.push(
      { id: "npc_haif", name: "Haifinnesoup", faction: "human", role: "NecroTech Scientist", behavior: "healer", weapon: "Crowbar", bio: "Yagoton Revivification Clinic HQ regular.", x: 43, y: 16, inside: true, hp: 60, maxHp: 60, infected: false, level: 24 },
      { id: "npc_cya", name: "CyAdora", faction: "human", role: "Doctor", behavior: "reviver", weapon: "Revivification Syringe", bio: "Keeping the Yagoton Clinic stocked and running.", x: 43, y: 16, inside: true, hp: 60, maxHp: 60, infected: false, level: 21 },
      { id: "npc_rohn", name: "Rohndogg1", faction: "human", role: "Soldier", behavior: "fighter", weapon: "Shotgun", bio: "Guarding the Whatmore Building [NT].", x: 43, y: 16, inside: true, hp: 50, maxHp: 50, infected: false, level: 18 }
    );
  }

  for (let i = 0; i < 30; i++) {
    const dx = Math.floor((Math.random() - 0.5) * 18);
    const dy = Math.floor((Math.random() - 0.5) * 18);
    const nx = Math.max(0, Math.min(99, centerX + dx));
    const ny = Math.max(0, Math.min(99, centerY + dy));
    const tile = getAuthenticTile(nx, ny);
    const info = CLASS_META[tile.cls] || CLASS_META.street0;
    const roleObj = AI_ROLES[i % AI_ROLES.length];
    const fullName = AI_FIRST_NAMES[i % AI_FIRST_NAMES.length] + " " + AI_LAST_NAMES[(i * 3) % AI_LAST_NAMES.length];
    npcs.push({
      id: "npc_" + (idCounter++),
      name: fullName,
      faction: "human",
      role: roleObj.role,
      behavior: roleObj.behavior,
      weapon: roleObj.weapon,
      bio: roleObj.bio,
      x: nx,
      y: ny,
      inside: info.enterable && Math.random() < 0.8,
      hp: 50,
      maxHp: 50,
      infected: false,
      level: 4 + (i % 12)
    });
  }

  for (let z = 0; z < 36; z++) {
    const dx = Math.floor((Math.random() - 0.5) * 18);
    const dy = Math.floor((Math.random() - 0.5) * 18);
    const zx = Math.max(0, Math.min(99, centerX + dx));
    const zy = Math.max(0, Math.min(99, centerY + dy));
    const zName = (z % 4 === 0) ? ("Shambling Corpse #" + (z + 1)) : (AI_FIRST_NAMES[(z + 5) % AI_FIRST_NAMES.length] + " (Zed)");
    npcs.push({
      id: "zed_" + (idCounter++),
      name: zName,
      faction: "zombie",
      role: "Undead",
      behavior: "zombie",
      weapon: "Claws & Teeth",
      bio: "A decaying resident of Malton driven by relentless hunger.",
      x: zx,
      y: zy,
      inside: false,
      hp: 50,
      maxHp: 50,
      prone: false,
      headshot: false,
      level: 2 + (z % 10)
    });
  }

  return npcs;
}

function ensureCombatStats(character) {
  if (!character.stats || typeof character.stats !== "object" || Array.isArray(character.stats)) {
    character.stats = {};
  }
  for (const key of [
    "survivorsKilled", "zombiesKilled", "survivorsKilledAsSurvivor", "zombiesKilledAsSurvivor",
    "survivorsKilledAsZombie", "zombiesKilledAsZombie", "revivesGiven", "deaths"
  ]) {
    if (!Number.isFinite(character.stats[key])) character.stats[key] = 0;
  }
  return character.stats;
}

function initializePlayerCombatRecord(player) {
  player.startedAsZombie ??= player.charClass === "Zombie";
  if (player.startedAsZombie) player.firstDied ??= "during the early outbreaks";
  return ensureCombatStats(player);
}

function createFreshGameState(slotLabel, charName, charClass, startSuburbIdx) {
  const sx = (startSuburbIdx % 10) * 10 + Math.floor(Math.random() * 10);
  const sy = Math.floor(startSuburbIdx / 10) * 10 + Math.floor(Math.random() * 10);

  let startSkills = [];
  let startInv = [];
  let isZombie = false;
  let group = "Survivors";

  switch (charClass) {
    case "Private":
      startSkills = ["basic_firearms"];
      startInv = [{ name: "Pistol", ammo: 6 }, { name: "Pistol Clip" }, { name: "Pistol Clip" }, { name: "First Aid Kit" }, { name: "Radio Transceiver" }];
      group = "Malton Quarantine Force";
      break;
    case "Medic":
      startSkills = ["first_aid", "basic_firearms"];
      startInv = [{ name: "Pistol", ammo: 6 }, { name: "First Aid Kit" }, { name: "First Aid Kit" }, { name: "Radio Transceiver" }];
      group = "1st Medical Corps";
      break;
    case "Scout":
      startSkills = ["free_running"];
      startInv = [{ name: "Flare Gun", ammo: 1 }, { name: "Binoculars" }, { name: "Pistol Clip" }, { name: "First Aid Kit" }, { name: "Crowbar" }, { name: "GPS Unit" }];
      group = "Yagoton Clinic";
      break;
    case "Doctor":
      startSkills = ["first_aid", "diagnosis"];
      startInv = [{ name: "First Aid Kit" }, { name: "First Aid Kit" }, { name: "First Aid Kit" }, { name: "Lab Coat" }];
      group = "St Swithun Medical";
      break;
    case "Lab Tech":
      startSkills = ["necrotech", "necronet", "lab_exp", "free_running", "diagnosis"];
      startInv = [{ name: "Revivification Syringe" }, { name: "Revivification Syringe" }, { name: "DNA Extractor" }, { name: "First Aid Kit" }, { name: "Pistol", ammo: 6 }, { name: "GPS Unit" }];
      group = "Yagoton Revivification Clinic";
      break;
    case "Cop":
      startSkills = ["basic_firearms"];
      startInv = [{ name: "Pistol", ammo: 6 }, { name: "Pistol Clip" }, { name: "Flak Jacket" }, { name: "Radio Transceiver" }];
      group = "Malton PD";
      break;
    case "Firefighter":
      startSkills = ["hand_to_hand"];
      startInv = [{ name: "Fire Axe" }, { name: "Radio Transceiver" }, { name: "First Aid Kit" }, { name: "Wirecutters" }];
      group = "Malton Fire Dept";
      break;
    case "Consumer":
      startSkills = ["shopping"];
      startInv = [{ name: "Mobile Phone" }, { name: "Baseball Bat" }, { name: "First Aid Kit" }, { name: "Spray Can" }];
      group = "Malton Civilians";
      break;
    case "Zombie":
      isZombie = true;
      startSkills = ["vigour_mortis"];
      startInv = [];
      group = "The Horde";
      break;
  }

  const blockMods = {};
  blockMods["43,16"] = { barricade: 9, ruined: false, generator: true, fuel: 5, lastFuelDay: 0, graffiti: "Yagoton Revivification Clinic HQ", bodies: 0 };
  blockMods["44,10"] = { barricade: 6, ruined: false, generator: true, fuel: 4, lastFuelDay: 0, graffiti: "BALE MALL - KEEP AT VSB+2", bodies: 0 };
  blockMods["43,10"] = { barricade: 6, ruined: false, generator: false, fuel: 0, graffiti: "BALE MALL", bodies: 0 };
  blockMods["45,17"] = { barricade: 5, ruined: false, generator: true, fuel: 4, lastFuelDay: 0, graffiti: "ST SWITHUN'S CHURCH", bodies: 0 };

  const startTile = getAuthenticTile(sx, sy);
  const startInfo = CLASS_META[startTile.cls] || CLASS_META.street0;

  const state = {
    slotLabel: slotLabel,
    worldTick: 1,
    settings: {
      autoTick: true,
      infiniteAP: false,
      fastTravel: true,
      showCoords: true
    },
    player: {
      name: charName || "Survivor",
      charClass: charClass,
      group: group,
      bio: "Operating out of the Whatmore Building [NT] in Yagoton.",
      x: sx,
      y: sy,
      inside: !isZombie && startInfo.enterable,
      isZombie: isZombie,
      prone: false,
      headshot: false,
      infected: false,
      hp: 50,
      maxHp: 50,
      ap: 50,
      maxAp: 50,
      xp: 150,
      totalXp: 150,
      level: 2,
      skills: startSkills,
      inventory: startInv,
      radioFreq: 27.45,
      safehouse: { x: 44, y: 10, name: "Bale Mall" },
      contacts: {}
    },
    blockMods: blockMods,
    npcs: createInitialNPCs(sx, sy),
    logs: [
      { tick: 1, type: "sys", text: "You begin in " + getSuburbName(sx, sy) + " at " + startTile.name + " [" + sx + ", " + sy + "]." }
    ]
  };
  initializePlayerCombatRecord(state.player).deaths = isZombie ? 1 : 0;
  return state;
}

let masterStore = loadMasterStore();
if (!masterStore.slots[masterStore.activeSlotId]) {
  masterStore.slots[masterStore.activeSlotId] = createFreshGameState("Survivor 001", "Survivor 001", "Lab Tech", Math.floor(Math.random() * 100));
  saveMasterStore();
}
let gameState = masterStore.slots[masterStore.activeSlotId];
initializePlayerCombatRecord(gameState.player);

function getBlockState(x, y) {
  const tile = getAuthenticTile(x, y);
  const info = CLASS_META[tile.cls] || CLASS_META.street0;
  const key = x + "," + y;
  if (!gameState.blockMods[key]) {
    const r = hashCoord(x * 3, y * 7);
    let initCade = 0;
    if (info.enterable) {
      if (r < 0.22) initCade = 0;
      else if (r < 0.36) initCade = 1;
      else if (r < 0.56) initCade = 3;
      else if (r < 0.78) initCade = 5;
      else if (r < 0.90) initCade = 6;
      else initCade = 8;
    }
    gameState.blockMods[key] = {
      barricade: initCade,
      ruined: false,
      generator: (tile.cls === "hospital0" || tile.cls === "building1" || tile.cls === "power0") ? true : (r > 0.88),
      fuel: (tile.cls === "hospital0" || tile.cls === "building1" || tile.cls === "power0") ? 4 : 0,
      lastFuelDay: worldDay(),
      graffiti: "",
      bodies: 0
    };
  }
  return {
    x, y,
    name: tile.name,
    cls: tile.cls,
    info: info,
    mod: gameState.blockMods[key]
  };
}

function isSpecialDarkBuilding(b) {
  return !!b && ["cinema0", "club0", "bank0"].includes(b.cls);
}

function hasPower(b) {
  return !!(b && b.mod && b.mod.generator && b.mod.fuel > 0);
}

function esc(value) {
  const entities = {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"};
  return String(value ?? "").replace(/[&<>"']/g, character => entities[character]);
}

function hasSkill(skillId) {
  return gameState.player.skills.includes(skillId);
}

function addLog(text, type = "normal") {
  gameState.logs.unshift({ tick: gameState.worldTick, type: type, text: text });
  if (gameState.logs.length > 80) gameState.logs.pop();
}

function spendAP(amount) {
  if (gameState.settings.infiniteAP) return true;
  if (gameState.player.ap < amount) {
    gameState.player.ap = gameState.player.maxAp;
    addLog("Out of AP — refilled to " + gameState.player.maxAp + " AP so you can keep playing.", "sys");
  }
  gameState.player.ap -= amount;
  if (gameState.player.infected && !gameState.player.isZombie) {
    gameState.player.hp -= 1;
    addLog("The zombie infection courses through your veins (-1 HP).", "combat");
    if (gameState.player.hp <= 0) killPlayer("You succumbed to the zombie infection.");
  }
  return true;
}

function gainXP(amount) {
  gameState.player.xp += amount;
  gameState.player.totalXp += amount;
  // Level is determined by the number of purchased skills, not accumulated XP.
  gameState.player.level = Array.isArray(gameState.player.skills) ? gameState.player.skills.length : 0;
}
