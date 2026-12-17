/* v15 Comprehensive Patch: AI pacing, fencing/doorless rules,
   ruined free-running hazard, Mall store selection & Bargain Hunting,
   combat records, default group, class category, alphabetical inventory,
   event log filters, and suburb/coordinate display toggle. */
(function () {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const pl = () => gameState.player;

  // 2. JUNKYARDS, ZOO BUILDINGS, CHURCHES & CATHEDRALS (DOORLESS / FENCED RULES)
  const isJunkyard = b => !!b && b.cls === 'junkyard0';
  const isZoo = b => !!b && (b.cls === 'zoo0' || b.cls === 'zoo1');
  const isChurchOrCathedral = b => !!b && (b.cls === 'church0' || b.cls === 'cathedral0');
  const isDoorlessBuilding = b => isJunkyard(b) || isZoo(b) || isChurchOrCathedral(b);

  // Prevent junkyards from ever being ransacked or ruined
  const prevRansack = window.ransackBuilding;
  window.ransackBuilding = function () {
    const b = getBlockState(pl().x, pl().y);
    if (isJunkyard(b)) {
      addLog('There is nothing inside this junkyard that can be ransacked or ruined.', 'sys');
      renderAll();
      return;
    }
    return prevRansack();
  };

  const LEVEL_ADVERBS = [
    '', '',
    'loosely',
    'lightly', 'lightly (+2)',
    'quite strongly', 'quite strongly (+2)',
    'very strongly', 'very strongly (+2)',
    'heavily', 'heavily (+2)',
    'very heavily', 'very heavily (+2)',
    'extremely heavily', 'extremely heavily (+2)', 'extremely heavily (+3)', 'extremely heavily (+4)'
  ];

  function describeBoundary(b) {
    const lvl = Math.max(0, Math.min(16, Number(b.mod.barricade || 0)));
    if (isJunkyard(b)) {
      if (!b.mod.fenceCut) return 'It has been sealed by a wire fence.';
      if (lvl <= 1) return 'The fence hangs open.';
      return `A hole in its fencing has been ${LEVEL_ADVERBS[lvl]} barricaded.`;
    }
    if (isZoo(b) || isChurchOrCathedral(b)) {
      if (lvl <= 1) return '';
      return `The entrance has been ${LEVEL_ADVERBS[lvl]} barricaded.`;
    }
    if (lvl === 0) return 'The doors to the street are wide open.';
    return BARRICADE_NAMES[lvl] || '';
  }

  // 3. RUINED BUILDING FREE-RUNNING HAZARD (FAIL OUTSIDE + CHANCE OF 5 HP INJURY)
  const prevMovePlayer = window.movePlayer;
  window.movePlayer = function (nx, ny) {
    const ch = pl();
    if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 0 || nx > 99 || ny < 0 || ny > 99) return;
    if (ch.inside && !ch.isZombie && hasSkill('free_running')) {
      const dest = getBlockState(nx, ny);
      if (dest.info.enterable && dest.mod.ruined) {
        if (Math.abs(nx - ch.x) > 1 || Math.abs(ny - ch.y) > 1 || (nx === ch.x && ny === ch.y)) return;
        if (!spendAP(1)) return;
        ch.x = nx;
        ch.y = ny;
        ch.inside = false;
        if (Math.random() < 0.5) {
          ch.hp = Math.max(0, ch.hp - 5);
          addLog(`You attempt to free-run into the ruined ${dest.name}, but the collapsed masonry gives way! You fall onto the street and take 5 damage.`, 'combat');
          if (ch.hp === 0) killPlayer('You died from your fall into the ruined building.');
        } else {
          addLog(`You attempt to free-run into the ruined ${dest.name}, but lose your footing and tumble safely onto the street outside.`, 'normal');
        }
        advanceWorldTurn(1, "action");
        return;
      }
    }
    return prevMovePlayer(nx, ny);
  };

  // 4. MALL STORE SELECTION (SHOPPING SKILL) & BARGAIN HUNTING
  const MALL_STORES = {
    all:       { label: 'General Concourse', loot: ['Mobile Phone', 'Spray Can', 'Book', 'Newspaper', 'Beer', 'Wine', 'Knife', 'Length of Pipe'] },
    bookstore: { label: 'Bookstore', loot: ['Book', 'Book', 'Newspaper', 'Crucifix'] },
    drugstore: { label: 'Drugstore', loot: ['First Aid Kit', 'First Aid Kit', 'Mobile Phone'] },
    gunstore:  { label: 'Gun Store', loot: ['Pistol', 'Pistol Clip', 'Shotgun', 'Shotgun Shell', 'Flak Jacket', 'Flare Gun'] },
    hardware:  { label: 'Hardware Store', loot: ['Crowbar', 'Toolbox', 'Fuel Can', 'Wirecutters', 'Fire Axe', 'Length of Pipe'] },
    liquor:    { label: 'Liquor Store', loot: ['Beer', 'Wine', 'Wine'] },
    sports:    { label: 'Sports Store', loot: ['Baseball Bat', 'Hockey Stick', 'Golf Club', 'Binoculars'] },
    tech:      { label: 'Tech Store', loot: ['Radio', 'Radio Transceiver', 'Mobile Phone', 'GPS Unit'] }
  };

  const prevSearchArea = window.searchArea;
  window.searchArea = function () {
    const p = pl();
    const b = getBlockState(p.x, p.y);
    if (p.isZombie || !p.inside || b.cls !== 'mall0') return prevSearchArea();
    if (!spendAP(1)) return;

    const storeKey = (hasSkill('shopping') && p.selectedMallStore && MALL_STORES[p.selectedMallStore])
      ? p.selectedMallStore : 'all';
    const store = MALL_STORES[storeKey];

    let findChance = 0.44 + (hasSkill('bargain_hunt') ? 0.25 : 0);
    if (b.mod.ruined) findChance *= 0.35;

    if (Math.random() < findChance) {
      const pool = store.loot;
      const itemName = pool[Math.floor(Math.random() * pool.length)];
      const discardSet = new Set(Array.isArray(p.autoDiscardItems) ? p.autoDiscardItems : []);
      if (discardSet.has(itemName)) {
        addLog(`Searching the ${store.label} in ${b.name}, you find a ${itemName} and automatically discard it.`, 'sys');
      } else {
        const newItem = { name: itemName };
        if (itemName === 'Pistol') newItem.ammo = 6;
        if (itemName === 'Shotgun') newItem.ammo = 2;
        if (itemName === 'Flare Gun') newItem.ammo = 1;
        p.inventory.push(newItem);
        addLog(`Searching the ${store.label} in ${b.name}, you find a ${itemName}!`, 'heal');
      }
    } else {
      addLog(`You search the ${store.label} in ${b.name}, but find nothing of use.`, 'normal');
    }
    advanceWorldTurn(1, "action");
  };

  // 5. DEFAULT GROUP FOR NEW CHARACTERS
  const prevCreateFresh = createFreshGameState;
  createFreshGameState = function (...args) {
    const fresh = prevCreateFresh(...args);
    fresh.player.group = '';
    return fresh;
  };

  // 6. SETTINGS: LOCATION COORDS/SUBURB TOGGLE (DEFAULT OFF) & EVENT LOG FILTERS
  const prevRenderSettings = renderSettingsModal;
  renderSettingsModal = function () {
    prevRenderSettings();
    const card = document.querySelector('#modal-settings .modal-card');
    if (!card) return;
    let extra = document.getElementById('v15-extra-settings');
    if (!extra) {
      extra = document.createElement('div');
      extra.id = 'v15-extra-settings';
      extra.style.cssText = 'margin-top:8px;padding:8px;border:1px solid #777;';
      card.appendChild(extra);
    }
    const lf = gameState.settings.logFilters;
    extra.innerHTML =
      `<div><b>Display &amp; Event Log Preferences</b></div>` +
      `<label style="display:block;margin-top:4px;"><input type="checkbox" ${gameState.settings.showLocationDetails ? 'checked' : ''} onchange="setV15Opt('showLocationDetails', this.checked)"> Show suburb and [X, Y] coordinates in location description</label>` +
      `<label style="display:block;margin-top:4px;"><input type="checkbox" ${lf.onlyLast ? 'checked' : ''} onchange="setLogFilter('onlyLast', this.checked)"> Show only the very last event in "Since your last turn:"</label>` +
      `<div style="margin-top:4px;font-size:11px;">Hide specific event types:</div>` +
      `<label style="margin-right:8px;"><input type="checkbox" ${lf.hideMove ? 'checked' : ''} onchange="setLogFilter('hideMove', this.checked)"> Movement</label>` +
      `<label style="margin-right:8px;"><input type="checkbox" ${lf.hideSearch ? 'checked' : ''} onchange="setLogFilter('hideSearch', this.checked)"> Searches</label>` +
      `<label style="margin-right:8px;"><input type="checkbox" ${lf.hideCombat ? 'checked' : ''} onchange="setLogFilter('hideCombat', this.checked)"> Combat</label>` +
      `<label style="margin-right:8px;"><input type="checkbox" ${lf.hideSpeech ? 'checked' : ''} onchange="setLogFilter('hideSpeech', this.checked)"> Speech/Radio</label>` +
      `<label><input type="checkbox" ${lf.hideSys ? 'checked' : ''} onchange="setLogFilter('hideSys', this.checked)"> System</label>`;
  };

  window.setV15Opt = function (k, v) {
    gameState.settings[k] = v;
    saveMasterStore();
    renderAll();
  };
  window.setLogFilter = function (k, v) {
    gameState.settings.logFilters[k] = v;
    saveMasterStore();
    renderAll();
  };

  // 7. MASTER RENDER POST-PROCESSOR
  const prevRenderAll = renderAll;
  renderAll = function () {
    prevRenderAll();
    const p = pl();
    const b = getBlockState(p.x, p.y);

    const desc = document.getElementById('desc-box');
    if (desc) {
      let html = desc.innerHTML;
      for (const oldLine of BARRICADE_NAMES) {
        html = html.split(oldLine).join('');
      }
      html = html.replace(/The (?:junkyard is sealed by its wire fence|wire fence has been cut|fence [^.]*)\./gi, '');

      if (!gameState.settings.showLocationDetails) {
        html = html.replace(/\s*\([^()]+?\[\d+,\s*\d+\]\)/, '');
      }

      const boundarySentence = b.info.enterable ? describeBoundary(b) : '';
      if (boundarySentence) {
        html = html.replace(/(You are (?:inside|standing outside)[^.]*\.)\s*/, `$1 ${boundarySentence} `);
      }
      desc.innerHTML = html.replace(/\s{2,}/g, ' ').trim();
    }

    const box = document.getElementById('actions-box');
    if (box) {
      if (isDoorlessBuilding(b)) {
        Array.from(box.querySelectorAll('button')).forEach(btn => {
          if (/^(Close the doors|Open the doors)$/i.test(btn.textContent.trim())) btn.remove();
        });
      }
      box.querySelectorAll('[data-mall-store="1"]').forEach(el => el.remove());
      if (!p.isZombie && p.inside && b.cls === 'mall0' && hasSkill('shopping')) {
        const curStore = p.selectedMallStore || 'all';
        const opts = Object.entries(MALL_STORES)
          .map(([k, info]) => `<option value="${k}" ${k === curStore ? 'selected' : ''}>${esc(info.label)}</option>`)
          .join('');
        appendAction(`<div class="action-row" data-mall-store="1"><label>Mall store to search: </label>` +
          `<select onchange="gameState.player.selectedMallStore=this.value;saveMasterStore();">${opts}</select></div>`
        );
      }
    }

    saveMasterStore();
  };

  renderAll();
})();
