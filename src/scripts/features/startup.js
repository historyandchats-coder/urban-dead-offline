/* Follow-up fixes: strict junkyard exclusion, clean punctuation, slower NPC travel. */
(function () {
  'use strict';

  // Also repair loaded or switched-in saves before displaying them.
  sanitizeSealedJunkyards();
  const priorRender = renderAll;
  renderAll = function () {
    sanitizeSealedJunkyards();
    priorRender();
    const desc = document.getElementById('desc-box');
    if (desc) {
      // Earlier description wrappers appended a period to text that already
      // ended in one. Collapse only adjacent periods, preserving sentence text.
      desc.innerHTML = desc.innerHTML.replace(/\.\s*\./g, '.');
    }
  };

  // Existing saved NPCs may have stale movement timestamps; initialize without
  // changing their current positions.
  for (const npc of (gameState.npcs || [])) {
    if (npc._lastTravelTick == null) npc._lastTravelTick = Number(gameState.worldTick || 0);
  }
  renderAll();
  restartUrbanAutoTimer();
})();
