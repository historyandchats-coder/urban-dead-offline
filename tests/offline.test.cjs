// Run with Node.js 22+ and Chromium: node --test tests/offline.test.cjs
// Set CHROME_PATH if the browser executable is elsewhere.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { existsSync, mkdtempSync, realpathSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');

const gameUrl = pathToFileURL(join(__dirname, '..', 'urban-dead-offline.html')).href;
const chromeByPlatform = {
  win32: [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
};

async function openGame(t) {
  const executable = process.env.CHROME_PATH ?? chromeByPlatform[process.platform]?.find(existsSync);
  assert.ok(executable, 'Set CHROME_PATH to a Chrome or Chromium executable');
  const tempRoot = realpathSync(tmpdir());
  const profile = mkdtempSync(join(tempRoot, 'malton-regression-'));
  const browser = spawn(executable, [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  t.after(async () => {
    if (browser.pid && browser.exitCode === null && browser.signalCode === null) {
      const closed = once(browser, 'exit');
      browser.kill();
      await closed;
    }
    if (dirname(realpathSync(profile)) === tempRoot) {
      rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
    }
  });

  const debuggerUrl = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Chromium did not start: ' + output)), 8000);
    timeout.unref();
    browser.once('error', reject);
    browser.once('exit', code => reject(new Error('Chromium exited with code ' + code)));
    browser.stderr.setEncoding('utf8').on('data', chunk => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(new URL(match[1]));
      }
    });
  });
  const response = await fetch('http://' + debuggerUrl.host + '/json/list', {
    signal: AbortSignal.timeout(5000)
  });
  assert.ok(response.ok);
  const [page] = await response.json();
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  t.after(() => socket.close());
  await once(socket, 'open');

  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const reply = pending.get(message.id);
    if (reply) {
      pending.delete(message.id);
      if (message.error) reply.reject(new Error(message.error.message));
      else reply.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails;
      exceptions.push(detail.exception?.description ?? detail.text);
    }
  });
  socket.addEventListener('close', () => {
    for (const reply of pending.values()) reply.reject(new Error('Chromium disconnected'));
  });

  function send(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function load(method, params) {
    const loaded = new Promise(resolve => {
      socket.addEventListener('message', function listener({ data }) {
        if (JSON.parse(data).method === 'Page.loadEventFired') {
          socket.removeEventListener('message', listener);
          resolve();
        }
      });
    });
    await send(method, params);
    await loaded;
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.alerts = []; window.alert = message => alerts.push(message);`
  });
  await load('Page.navigate', { url: gameUrl });
  return {
    exceptions,
    reload: () => load('Page.reload'),
    async run(fn) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression: '(' + fn.toString() + ')()',
        returnByValue: true,
        awaitPromise: true
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    }
  };
}

test('single-file game regressions', { timeout: 30000 }, async t => {
  const game = await openGame(t);

  await t.test('startup renders the active character without script errors', async () => {
    assert.match(await game.run(() => {
      setOpt('autoTick', false);
      return document.getElementById('status-box').textContent;
    }), /Survivor 001/);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('rejected imports and storage failures keep the existing slot after reload', async () => {
    const result = await game.run(() => {
      const initialStore = localStorage.getItem(MASTER_STORAGE_KEY);
      const initialState = gameState;
      const initialId = masterStore.activeSlotId;
      const valid = structuredClone(gameState);
      valid.player.name = 'Import candidate';
      const submit = value => {
        document.getElementById('save-text').value = value;
        document.querySelector('button[onclick="importSaveString()"]').click();
        return gameState === initialState && masterStore.activeSlotId === initialId &&
          Object.keys(masterStore.slots).length === 1 &&
          localStorage.getItem(MASTER_STORAGE_KEY) === initialStore;
      };

      const malformed = submit(JSON.stringify({ player: { name: 'Incomplete' }, blockMods: {}, npcs: [] }));
      const badItem = structuredClone(valid);
      badItem.player.inventory = [null];
      const invalidNestedValue = submit(JSON.stringify(badItem));
      const originalRender = renderAll;
      let renderFailure;
      try {
        renderAll = () => {
          originalRender();
          if (gameState.player.name === valid.player.name) throw new Error('Test render failure');
        };
        renderFailure = submit(JSON.stringify(valid));
      } finally {
        renderAll = originalRender;
      }

      const originalWrite = Storage.prototype.setItem;
      let storageFailure;
      try {
        Storage.prototype.setItem = () => { throw new DOMException('Test quota', 'QuotaExceededError'); };
        storageFailure = submit(JSON.stringify(valid));
      } finally {
        Storage.prototype.setItem = originalWrite;
      }
      return { malformed, invalidNestedValue, renderFailure, storageFailure, alerts, initialId };
    });
    assert.equal(result.malformed, true);
    assert.equal(result.invalidNestedValue, true);
    assert.equal(result.renderFailure, true);
    assert.equal(result.storageFailure, true);
    assert.equal(result.alerts.length, 4);
    assert.match(result.alerts[0], /not a valid/);
    assert.match(result.alerts[3], /Could not save the imported character/);
    await game.reload();
    assert.deepEqual(await game.run(() => [masterStore.activeSlotId, gameState.player.name]),
      [result.initialId, 'Survivor 001']);
  });

  await t.test('current file backups and legacy text backups load into separate slots', async () => {
    const result = await game.run(async () => {
      const originalId = masterStore.activeSlotId;
      const state = structuredClone(gameState);
      state.player.name = 'File backup';
      state.player.xp = 321;
      const transfer = new DataTransfer();
      const backup = { format: 'MaltonOfflineCharacter', version: 2, gameState: state };
      transfer.items.add(new File([JSON.stringify(backup)], 'character.json'));
      const input = document.querySelector('input[type="file"][onchange^="importSaveFile"]');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
      for (let attempt = 0; input.value && attempt < 100; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      const fileImport = [gameState.player.name, gameState.player.xp, masterStore.activeSlotId];

      state.player.name = 'Legacy text';
      delete state.logs;
      delete state.player.radioFreq;
      document.getElementById('save-text').value = JSON.stringify(state);
      document.querySelector('button[onclick="importSaveString()"]').click();
      const persisted = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY));
      return { fileImport, legacyName: gameState.player.name, legacyRadio: gameState.player.radioFreq,
        legacyLogs: gameState.logs, persistedId: persisted.activeSlotId,
        activeId: masterStore.activeSlotId, originalName: persisted.slots[originalId].player.name,
        slots: Object.keys(persisted.slots).length, alerts };
    });
    assert.deepEqual(result.fileImport.slice(0, 2), ['File backup', 321]);
    assert.equal(result.legacyName, 'Legacy text');
    assert.equal(result.legacyRadio, 27.45);
    assert.deepEqual(result.legacyLogs, []);
    assert.equal(result.persistedId, result.activeId);
    assert.notEqual(result.fileImport[2], result.activeId);
    assert.equal(result.originalName, 'Survivor 001');
    assert.equal(result.slots, 3);
    assert.deepEqual(result.alerts, []);
  });

  await t.test('attacking through the UI saves damage and records a finishing blow once', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      const target = gameState.npcs.find(npc => npc.faction === 'zombie');
      Object.assign(player, { x: 43, y: 16, inside: true, ap: 50, inventory: [{ name: 'Knife' }], stats: {} });
      Object.assign(target, { x: player.x, y: player.y, inside: player.inside, hp: 3, prone: false });
      gameState.npcs = [target];
      renderAll();
      const attack = () => {
        document.getElementById('sel-target').value = target.id;
        document.getElementById('sel-weapon').value = '0';
        document.querySelector('button[onclick^="attackNPC("]').click();
      };
      const originalRandom = Math.random;
      try {
        Math.random = () => 0;
        attack();
        const afterHit = [target.hp, player.ap, player.stats.zombiesKilled];
        attack();
        const persisted = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).slots[masterStore.activeSlotId];
        return { afterHit, afterKill: [target.hp, target.prone, player.ap],
          savedCounters: [persisted.player.stats.zombiesKilled, persisted.player.stats.zombiesKilledAsSurvivor] };
      } finally {
        Math.random = originalRandom;
      }
    });
    assert.deepEqual(result.afterHit, [1, 49, 0]);
    assert.deepEqual(result.afterKill, [0, true, 48]);
    assert.deepEqual(result.savedCounters, [1, 1]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('repair uses the ruin age and requires power in dark buildings', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      gameState.npcs = [];
      gameState.worldTick = 200;
      const prepareRuin = (tileClass, ap) => {
        for (let y = 0; y < 100; y++) {
          for (let x = 0; x < 100; x++) {
            if (getAuthenticTile(x, y).cls !== tileClass) continue;
            Object.assign(player, { x, y, inside: true, ap, skills: ['construction'],
              inventory: [{ name: 'Toolbox' }] });
            const mod = getBlockState(x, y).mod;
            Object.assign(mod, { ruined: true, ruinedAtDay: 2, generator: false, fuel: 0, barricade: 4 });
            return mod;
          }
        }
        throw new Error('Missing building type ' + tileClass);
      };
      const repair = () => {
        renderAll();
        document.querySelector('button[onclick="repairBuildingHere()"]').click();
      };
      const hospital = prepareRuin('hospital0', 10);
      repair();
      const hospitalResult = [hospital.ruined, player.ap, player.inventory.length, hospital.barricade];
      const cinema = prepareRuin('cinema0', 0);
      gameState.settings.infiniteAP = true;
      repair();
      const unpowered = [cinema.ruined, player.inventory.length, gameState.logs[0].text];
      Object.assign(cinema, { generator: true, fuel: 1 });
      repair();
      const persisted = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).slots[masterStore.activeSlotId];
      return { hospitalResult, unpowered, powered: [cinema.ruined, player.ap, player.inventory.length],
        savedRuin: persisted.blockMods[player.x + ',' + player.y].ruined };
    });
    assert.deepEqual(result.hospitalResult, [false, 7, 0, 0]);
    assert.deepEqual(result.unpowered.slice(0, 2), [true, 1]);
    assert.match(result.unpowered[2], /too dark to repair/);
    assert.deepEqual(result.powered, [false, 0, 0]);
    assert.equal(result.savedRuin, false);
    assert.deepEqual(game.exceptions, []);
  });
});
