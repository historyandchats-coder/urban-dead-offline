function downloadSaveText(raw, filename) {
  const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function saveFilenamePart(name) {
  return name.replace(/[^a-z0-9_-]/gi, "_");
}

function saveMenuButton(label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", action);
  return button;
}

function renderSavesModal() {
  const container = document.getElementById("slots-list");
  container.replaceChildren();
  Object.entries(masterStore.slots).forEach(([id, state], index) => {
    const active = id === masterStore.activeSlotId;
    const player = state.player;
    const place = `${getSuburbName(player.x, player.y)} [${player.x},${player.y}]`;
    const row = document.createElement("div");
    row.className = active ? "slot-box cur-slot" : "slot-box";
    row.dataset.slotId = id;
    row.innerHTML = `<div><b>${index + 1}. ${esc(player.name)}</b> — ${player.isZombie ? "Zombie" : esc(player.charClass)}, Level ${player.level} — ${esc(place)} ${active ? '<span class="hl-good">[ACTIVE]</span>' : ""}</div>`;
    const actions = document.createElement("div");
    actions.append(saveMenuButton(active ? "Reload" : "Load", () => switchSaveSlot(id)), " ",
      saveMenuButton("Backup JSON", () => backupSlot(id)), " ",
      saveMenuButton("Delete", () => deleteSaveSlot(id)));
    row.append(actions);
    container.append(row);
  });

  const recoveryList = document.getElementById("save-recovery-list");
  recoveryList.hidden = masterStore.recovery.length === 0;
  recoveryList.replaceChildren();
  for (const { id, name, repaired, raw } of masterStore.recovery) {
    const row = document.createElement("div");
    row.className = "slot-box";
    row.append(`${name || id} — ${repaired ? "Repaired and available to play" : "Could not be loaded"}. `,
      saveMenuButton("Download Original", () => downloadSaveText(raw, `malton_recovery_${saveFilenamePart(String(id))}.json`)));
    recoveryList.append(row);
  }

  const suburb = document.getElementById("nc-suburb");
  if (suburb.options.length === 1) MALTON_SUBURBS.forEach((name, index) => suburb.add(new Option(name, index)));
}

function changeSaveSlots(nextStore, description) {
  const failure = applySaveStore(nextStore);
  if (!failure) return true;
  const detail = failure === "storage" ? " Check that browser storage is available and try again." : "";
  alert(`Could not ${description}.${detail}`);
  return false;
}

function switchSaveSlot(id) {
  if (!Object.hasOwn(masterStore.slots, id)) return;
  const nextStore = snapshotSaveStore();
  nextStore.activeSlotId = id;
  if (changeSaveSlots(nextStore, "load that character")) renderSavesModal();
}

function createNewCharInSlot() {
  const nameInput = document.getElementById("nc-name");
  const name = nameInput.value.trim() || `Survivor ${String(Object.keys(masterStore.slots).length + 1).padStart(3, "0")}`;
  const charClass = document.getElementById("nc-class").value;
  const selection = document.getElementById("nc-suburb").value;
  const suburb = selection === "random" ? Math.floor(Math.random() * MALTON_SUBURBS.length) : Number(selection);
  const state = normalizeCharacterSave(createFreshGameState(name, name, charClass, suburb));
  state.player.bio = "";
  state.player.zombieBio = "";
  const nextStore = snapshotSaveStore();
  addSaveSlot(nextStore, state);
  if (!changeSaveSlots(nextStore, "save the new character")) return;
  nameInput.value = "";
  closeModals();
}

function deleteSaveSlot(id) {
  if (!Object.hasOwn(masterStore.slots, id)) return;
  if (Object.keys(masterStore.slots).length <= 1) {
    alert("Keep at least one character slot.");
    return;
  }
  const name = masterStore.slots[id].player.name;
  if (!confirm(`Delete ${name} and its saved progress? This cannot be undone unless you backed it up.`)) return;
  const nextStore = snapshotSaveStore();
  delete nextStore.slots[id];
  if (id === nextStore.activeSlotId) nextStore.activeSlotId = Object.keys(nextStore.slots)[0];
  if (changeSaveSlots(nextStore, "delete that character")) renderSavesModal();
}

function backupSlot(id) {
  if (!Object.hasOwn(masterStore.slots, id)) return;
  const state = id === masterStore.activeSlotId ? gameState : masterStore.slots[id];
  const backup = { format: "MaltonOfflineCharacter", version: 2, gameState: state };
  downloadSaveText(JSON.stringify(backup, null, 2), `malton_${saveFilenamePart(state.player.name)}.json`);
}

function exportSaveJSON() {
  backupSlot(masterStore.activeSlotId);
}

function copySaveString() {
  const raw = JSON.stringify(gameState);
  const input = document.getElementById("save-text");
  input.value = raw;
  input.select();
  navigator.clipboard?.writeText(raw);
  addLog("Save string copied to clipboard.", "sys");
}

function importSaveString() {
  const raw = document.getElementById("save-text").value.trim();
  if (!raw) return;
  let state;
  const invalidMessage = "That file is not a valid Malton Offline character backup.";
  try {
    state = readCharacterBackup(raw);
  } catch {
    alert(invalidMessage);
    return;
  }
  const nextStore = snapshotSaveStore();
  addSaveSlot(nextStore, state);
  const failure = applySaveStore(nextStore);
  if (failure) {
    alert(failure === "render" ? invalidMessage : "Could not save the imported character. Check that browser storage is available and try again.");
    return;
  }
  closeModals();
}

function importSaveFile(event) {
  const input = event.target;
  const file = input.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    document.getElementById("save-text").value = String(reader.result ?? "");
    input.value = "";
    importSaveString();
  };
  reader.onerror = () => {
    input.value = "";
    alert("Could not read that backup file.");
  };
  reader.readAsText(file);
}
