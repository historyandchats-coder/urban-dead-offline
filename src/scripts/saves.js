const MASTER_STORAGE_KEY = "UD_OFFLINE_10K_CLASSIC_V1_" + (location.pathname || "offline").replace(/[^a-z0-9]/gi, "_");
const isSaveRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const isSaveCoordinate = value => Number.isInteger(value) && value >= 0 && value < 100;
const hasSavePosition = value => isSaveRecord(value) && isSaveCoordinate(value.x) && isSaveCoordinate(value.y);
const isSaveTick = value => Number.isSafeInteger(value) && value >= 0;
const isSaveItem = item => isSaveRecord(item) && typeof item.name === "string";
const isSaveSkill = skill => typeof skill === "string";
const isSaveRadioMessage = message => isSaveRecord(message) && Number.isFinite(message.freq) &&
  typeof (message.message ?? message.text) === "string";
const isSaveList = (list, isEntry) => Array.isArray(list) && list.every(isEntry);

let processingWorldTurns = false;
let previewingSaveChange = false;

function hasCharacterSaveShape(state) {
  if (!isSaveRecord(state) || !hasSavePosition(state.player)) return false;
  const player = state.player;
  return isSaveTick(state.worldTick) &&
    isSaveList(player.inventory, isSaveItem) && isSaveList(player.skills, isSaveSkill) &&
    isSaveList(state.npcs, hasSavePosition) &&
    isSaveRecord(state.blockMods) && Object.values(state.blockMods).every(isSaveRecord) &&
    (state.settings == null || isSaveRecord(state.settings)) &&
    (state.logs == null || isSaveList(state.logs, isSaveRecord)) &&
    (state.radioMessages == null || isSaveList(state.radioMessages, isSaveRadioMessage)) &&
    (player.radioFreq == null || Number.isFinite(player.radioFreq));
}

function normalizeCharacterSave(state, autoTickDefault = false) {
  const player = state.player;
  if (typeof player.name !== "string" || !player.name.trim()) player.name = "Survivor";
  state.slotLabel ??= player.name;
  state.logs ??= [];
  player.radioFreq ??= 27.45;
  if (!isSaveRecord(player.contacts)) player.contacts = {};
  if (player.safehouse != null && !hasSavePosition(player.safehouse)) player.safehouse = null;
  if (player.scentContacts != null && !isSaveList(player.scentContacts, isSaveRecord)) player.scentContacts = [];
  if (!Array.isArray(player.autoDiscardItems)) player.autoDiscardItems = [];
  for (const [key, fallback] of Object.entries({ maxHp: 50, hp: 50, maxAp: 50, ap: 50, xp: 0, totalXp: 0, level: 1 })) {
    if (!Number.isFinite(player[key])) player[key] = fallback;
  }
  initializePlayerCombatRecord(player);

  const settings = state.settings ??= {};
  settings.autoTick ??= autoTickDefault;
  settings.autoTickDefaultApplied ??= true;
  settings.autoTickInterval ??= 12000;
  settings.stopPickupAtFull ??= false;
  settings.showCombatRecord ??= true;
  settings.showLocationDetails ??= false;
  if (!isSaveRecord(settings.logFilters)) settings.logFilters = {};
  return state;
}

function repairCharacterSave(state) {
  const entries = (list, isEntry) => Array.isArray(list) ? list.filter(isEntry) : [];
  const player = state.player;
  state.worldTick = isSaveTick(state.worldTick) ? state.worldTick : 1;
  state.settings = isSaveRecord(state.settings) ? state.settings : {};
  state.blockMods = isSaveRecord(state.blockMods)
    ? Object.fromEntries(Object.entries(state.blockMods).filter(([, block]) => isSaveRecord(block))) : {};
  state.npcs = entries(state.npcs, hasSavePosition);
  state.logs = entries(state.logs, isSaveRecord);
  if (state.radioMessages != null) {
    state.radioMessages = isSaveRadioMessage(state.radioMessages)
      ? [state.radioMessages] : entries(state.radioMessages, isSaveRadioMessage);
  }
  player.inventory = entries(player.inventory, isSaveItem);
  player.skills = entries(player.skills, isSaveSkill);
  if (!Number.isFinite(player.radioFreq)) player.radioFreq = 27.45;
}

function restoreSaveStore(raw) {
  let stored;
  try {
    stored = JSON.parse(raw);
  } catch {
    // Keep invalid storage downloadable alongside the replacement store.
  }

  const recovery = isSaveList(stored?.recovery, entry => isSaveRecord(entry) && typeof entry.raw === "string")
    ? stored.recovery : [];
  const slots = [];
  if (isSaveRecord(stored?.slots)) {
    for (const [id, state] of Object.entries(stored.slots)) {
      if (state === null) continue; // Empty fixed slots in early builds.
      if (!hasCharacterSaveShape(state)) {
        const repairable = isSaveRecord(state) && hasSavePosition(state.player);
        const name = typeof state?.player?.name === "string" ? state.player.name.trim() : "";
        recovery.push({ id, name, repaired: repairable, raw: JSON.stringify(state) });
        if (!repairable) continue;
        repairCharacterSave(state);
      }
      slots.push([id, normalizeCharacterSave(state, true)]);
    }
  } else if (raw !== null) {
    recovery.push({ id: "all-slots", repaired: false, raw });
  }

  if (!slots.length) {
    const name = "Survivor 001";
    const state = createFreshGameState(name, name, "Lab Tech", Math.floor(Math.random() * MALTON_SUBURBS.length));
    slots.push(["slot_1", normalizeCharacterSave(state)]);
  }
  const activeSlotId = slots.some(([id]) => id === stored?.activeSlotId) ? stored.activeSlotId : slots[0][0];
  return { ...(isSaveRecord(stored) ? stored : {}), activeSlotId, slots: Object.fromEntries(slots), recovery };
}

function loadMasterStore() {
  let raw = null;
  try {
    raw = localStorage.getItem(MASTER_STORAGE_KEY);
  } catch {
    // A fresh character can still be played when browser storage is unavailable.
  }
  return restoreSaveStore(raw);
}

function writeMasterStore(store) {
  localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(store));
}

function saveMasterStore() {
  if (previewingSaveChange || processingWorldTurns) return;
  masterStore.slots[masterStore.activeSlotId] = gameState;
  try {
    writeMasterStore(masterStore);
  } catch {
    // Keep the live character available for download if autosave fails.
  }
}

function snapshotSaveStore() {
  return { ...masterStore, slots: { ...masterStore.slots, [masterStore.activeSlotId]: gameState } };
}

function addSaveSlot(store, state) {
  const prefix = "char_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  let id = prefix;
  for (let suffix = 2; Object.hasOwn(store.slots, id); suffix++) id = prefix + "_" + suffix;
  store.slots[id] = state;
  store.activeSlotId = id;
}

function readCharacterBackup(raw) {
  const backup = JSON.parse(raw);
  const state = backup?.gameState ?? backup;
  if (!hasCharacterSaveShape(state)) throw new Error("Invalid character backup");
  if (typeof state.player.name !== "string" || !state.player.name.trim()) state.player.name = "Imported Character";
  state.slotLabel = state.player.name;
  return normalizeCharacterSave(state);
}

function applySaveStore(nextStore) {
  const previousState = gameState;
  let failure = "render";
  previewingSaveChange = true;
  try {
    // The candidate must render, and storage must succeed, before either slot is replaced.
    gameState = nextStore.slots[nextStore.activeSlotId];
    if (gameState !== previousState) renderAll();
    failure = "storage";
    writeMasterStore(nextStore);
    masterStore = nextStore;
  } catch {
    const changed = gameState !== previousState;
    gameState = previousState;
    if (changed) renderAll();
    return failure;
  } finally {
    previewingSaveChange = false;
  }
  if (gameState !== previousState) restartUrbanAutoTimer();
  return null;
}

let masterStore = loadMasterStore();
let gameState = masterStore.slots[masterStore.activeSlotId];
document.getElementById("save-recovery-notice").hidden = masterStore.recovery.length === 0;
