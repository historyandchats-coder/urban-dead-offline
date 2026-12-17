function isDiscoveredChristmasTree(mod) {
  return Boolean(mod.christmasTree && !mod.christmasTreeTaken);
}

function isDisplayedChristmasTree(mod) {
  return mod.christmasTreeDisplay === "plain" || mod.christmasTreeDisplay === "decorated";
}

function discoverChristmasTree(player, block) {
  if (block.cls !== "park0" || player.isZombie || player.prone ||
      block.mod.christmasTree || block.mod.christmasTreeTaken || Math.random() >= 0.05) return false;
  block.mod.christmasTree = true;
  addLog("You discover a Christmas tree growing in the park. Bring a Fire Axe to fell it.", "heal");
  return true;
}

function canFellChristmasTree(player, block) {
  return !player.isZombie && !player.prone && block.cls === "park0" && isDiscoveredChristmasTree(block.mod) &&
    player.inventory.some(item => item.name === "Fire Axe");
}

function canTendChristmasTree(player, block) {
  return !player.isZombie && !player.prone && player.inside && block.info.enterable;
}

function spendChristmasTreeAP(player) {
  if (!spendAP(1)) return false;
  // An infected survivor can die while spending AP.
  if (player.isZombie) {
    renderAll();
    return false;
  }
  return true;
}

function fellChristmasTree() {
  const player = gameState.player;
  const block = getBlockState(player.x, player.y);
  if (!canFellChristmasTree(player, block) || !spendChristmasTreeAP(player)) return;
  block.mod.christmasTree = false;
  block.mod.christmasTreeTaken = true;
  player.inventory.push({ name: "Christmas Tree" });
  addLog("You fell the Christmas tree with your Fire Axe and take it with you.", "heal");
  advanceWorldTurn(1, "action");
}

function putUpChristmasTree(index) {
  const player = gameState.player;
  const block = getBlockState(player.x, player.y);
  index ??= player.inventory.findIndex(item => item.name === "Christmas Tree");
  if (player.inventory[index]?.name !== "Christmas Tree") return;
  if (!canTendChristmasTree(player, block) || isDisplayedChristmasTree(block.mod)) {
    addLog(isDisplayedChristmasTree(block.mod) && player.inside
      ? "A Christmas tree is already standing here."
      : "You must be a standing survivor inside a building to put up a Christmas tree.", "sys");
    renderAll();
    return;
  }
  if (!spendChristmasTreeAP(player)) return;

  player.inventory.splice(index, 1);
  block.mod.christmasTreeDisplay = "plain";
  addLog("You put up the Christmas tree.", "heal");
  advanceWorldTurn(1, "action");
}

function decorateChristmasTree() {
  const player = gameState.player;
  const block = getBlockState(player.x, player.y);
  if (!canTendChristmasTree(player, block) || block.mod.christmasTreeDisplay !== "plain" ||
      !spendChristmasTreeAP(player)) return;

  block.mod.christmasTreeDisplay = "decorated";
  addLog("You decorate the Christmas tree with paper ornaments and tinsel.", "heal");
  advanceWorldTurn(1, "action");
}

function christmasTreeDescription(player, block) {
  if (block.cls === "park0" && isDiscoveredChristmasTree(block.mod)) {
    return "<p>A Christmas tree grows here. A Fire Axe is required to fell it.</p>";
  }
  if (!player.inside || !block.info.enterable) return "";
  if (block.mod.christmasTreeDisplay === "decorated") {
    return '<p class="hl-good">A Christmas tree hung with paper ornaments and tinsel stands here.</p>';
  }
  return block.mod.christmasTreeDisplay === "plain" ? "<p>An undecorated Christmas tree stands here.</p>" : "";
}

function christmasTreeAction(player, block) {
  if (canFellChristmasTree(player, block)) return '<button onclick="fellChristmasTree()">Fell Christmas Tree (1 AP)</button>';
  if (!canTendChristmasTree(player, block)) return "";
  if (block.mod.christmasTreeDisplay === "plain") {
    return '<button onclick="decorateChristmasTree()">Decorate Christmas Tree (1 AP)</button>';
  }
  if (!isDisplayedChristmasTree(block.mod) && player.inventory.some(item => item.name === "Christmas Tree")) {
    return '<button onclick="putUpChristmasTree()">Put Up Christmas Tree (1 AP)</button>';
  }
  return "";
}

function countChristmasTrees() {
  return Object.values(gameState.blockMods).filter(mod =>
    isDisplayedChristmasTree(mod) || isDiscoveredChristmasTree(mod)).length;
}
