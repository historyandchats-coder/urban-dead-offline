const communicationDrafts = new WeakMap();
let draftOwner = null;

function renderCommunications(player, block) {
  const speech = document.getElementById("speech-input");
  const radio = document.getElementById("radio-input");

  // The inputs stay mounted across turns. Only swap their values when changing characters.
  if (draftOwner !== player) {
    if (draftOwner) communicationDrafts.set(draftOwner, { speech: speech.value, radio: radio.value });
    const draft = communicationDrafts.get(player);
    speech.value = draft?.speech ?? "";
    radio.value = draft?.radio ?? "";
    draftOwner = player;
  }

  document.getElementById("speech-form").hidden = player.prone;
  speech.placeholder = player.isZombie ? "groan..." : "speak...";

  const inside = player.inside && !player.isZombie;
  const receiver = inside && player.inventory.some(item => item.name === "Radio");
  const transmitter = inside && !!block.mod.transceiver;
  const powered = transmitter && hasPower(block);

  document.getElementById("radio-unavailable").textContent = player.isZombie
    ? "No radio transceiver equipped."
    : inside && !receiver && !transmitter ? "No portable radio receiver." : "";
  document.getElementById("radio-details").hidden = !receiver && !transmitter;
  document.getElementById("radio-label").textContent = transmitter ? "Radio:" : "Radio frequency:";
  document.getElementById("radio-frequency").textContent = Number(player.radioFreq).toFixed(2) + " MHz";
  document.getElementById("radio-retune").hidden = !receiver;
  document.getElementById("radio-unpowered").hidden = !transmitter || powered;
  document.getElementById("radio-form").hidden = !powered;

  const showReceived = receiver && !transmitter;
  document.getElementById("radio-received").hidden = !showReceived;
  if (showReceived) {
    const recent = (gameState.radioMessages ?? [])
      .filter(message => Math.abs(message.freq - player.radioFreq) < 0.005)
      .slice(-5);
    document.getElementById("radio-messages").textContent = recent.length
      ? recent.map(message => "[" + Number(message.freq).toFixed(2) + "] " + (message.message ?? message.text ?? "")).join("\n")
      : "No messages on this frequency.";
  }
}
