import { Storage } from './Storage.js';
import { Utils } from './Utils.js';
import { SSE } from './SSE.js';
import { IO } from './IO.js';
import { UI } from './UI.js';
import { DB } from './DB.js';
import { ID } from './ID.js';
import { Player } from './Player.js';
import { Context } from './Context.js';
import { Markdown } from './Markdown.js';
import { Hint } from './Hint.js';

const LAST_CONTEXT_KEY = 'lastContext'; // how we local store the last seen context key

export class App {
  lastContext = '0'; // last seen context.key
  tickTimersInitialized = false;
  serverOffset = 0;
  tickConfigs = {};
  tickWatchdog = null;
  activePlayers = new Set();
  activeLocations = new Set();
  uniquePlayers = {};
  isSubmitting = false;
  editFields = {
    'class': 'What class of object is this',
    'name': 'What is this objects specific name',
    'plural': 'The class when we have more than one',
    'qty': 'How many of these are there',
    'color': 'What color (any valid css color)',
    'extra': 'Extra text after its name when looking',
    'material': 'What materials is this made of (space seperated words)',
    'movehow': 'How does this move between locations (runs, hops, scampers)',
    'lochow': `How are objects hosted 'in' or 'on' when looking in this`,
    'linkhow': `How do you get through this to the other side (through, under, over, around)`,
    'link': `What object is this linked too as a doorway`,
  };

  constructor(options = {}) {
    this.window = (typeof window !== "undefined");
    this.local = this.window && window.location.hostname === 'localhost';
    this.quickLogin = false;

    this.settings = options.settings || { generate: false, max: 5 };
    this.name = this.settings.name || 'cowdee';
    this.webroot = this.getWebroot();

    this.storage = new Storage(this);
    this.utils = new Utils(this); // random utils
    this.io = new IO(this); // disk IO - read and write to server
    this.ui = new UI(this); // user interface
    this.db = new DB(this); // database - read and write objects
    this.id = new ID(this); // generate unique sequential ids
    this.player = new Player(this);
    this.markdown = new Markdown();
    this.hint = new Hint(this);

    this.app = this;

    // a unique ID for this login
    this.device = this.id.encodeInt(this.utils.random(999999));
    // console.log(`${this.name} device id: ${this.device}`);

    // ui elements with click commands will execute these:
    this.clickCmds = {
      close: () => `look`,
      run: el => `${el.dataset.id}`,
      read: el => `read ${el.dataset.id}`,
      examine: el => `examine ${el.dataset.id}`,
      doorway: el => `go ${el.dataset.id}`,
      edit: el => `edit ${el.dataset.id}`,
      code: el => `code ${el.dataset.id}`,
      paintas: el => `paint ${el.dataset.id} ${el.dataset.color}`,
      paint: el => `paint ${el.dataset.id}`,
      get: el => `get ${el.dataset.id}`,
      drop: el => `drop ${el.dataset.id}`,
      push: el => `push ${el.dataset.id}`,
    };
  }

  async start() {
    this.lastContext = this.storage.getItem(LAST_CONTEXT_KEY) || '0';
    await this.id.load(); // Node: reads disk; Browser: fetches server counter
    await this.player.load();
    await this.ui.initMenu();

    // start the SSE now we know the last context seen
    if (!this.settings.nosse) {
      this.sse = new SSE(this);
      await this.sse.connect();
    }

    if (this.window) {
      // universal form submit we pass to the handler for forms
      document.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (this.isSubmitting) return;
        this.isSubmitting = true;
        try {
          const form = event.target;
          const data = Object.fromEntries(new FormData(form));
          data.button = event.submitter?.value;
          await this.handleForm(data);
        } finally {
          this.isSubmitting = false;
          this.app.ui.formDirty = false;
          this.app.player.editing = false;
        }
      });

      /**
       * Universal click handler to examine or go through doorways etc..
       */
      document.addEventListener('click', async (event) => {
        const container = event.target.closest('content, #menu');
        if (!container) return;
        const el = event.target.closest('.click');
        if (!el) return;
        if (container.matches('#menu')) {
          this.toggleMenu('hide');
        }
        const cmd = this.clickCmds[el.dataset.cmd];
        if (cmd) {
          await this.sendCommand(cmd(el));
          this.ui.focusInput();
        } else {
          if (el.dataset.cmd) {
            await this.sendCommand(el.dataset.cmd.replace(/{id}/, el.dataset.id));
            this.ui.focusInput(); 
          } else {
            // console.log('click element has no data-cmd', el);
          }
        }
      });

      // universal exscape, closes menu, closed edit for or info view and looks around.
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (this.ui.focusInput()) {
            this.app.player.editing = false;
            this.sendCommand('look');
          }
          this.toggleMenu('hide');
        }
      });

    }
  }


  // returns this font-rne js or node script communicates with
  getWebroot() {
    if (!this.window) {
      // return 'http://localhost:8880'; 
      return 'http://localhost';
    } else {
      return new URL('.', window.location.href).toString();
    }
  }

  /**
   * Have we already seen/processed this context (save in storage if we havent)
   * @param {string} key 
   * @returns {boolean}
   */
  seen(key) {
    if (this.lastContext >= key) {
      return true;
    }
    //console.log(`setting lastContext to ${key}`);
    this.lastContext = key;
    this.storage.setItem(LAST_CONTEXT_KEY, this.lastContext);
    return false;
  }

  /**
   * send multiple commands eg: 'create a cup. paint it red. put it on the table';
   * @param {string} commands 
   */
  async sendCommands(commands) {
    if (!commands.includes('.')) {
      await this.sendCommand(commands.trim());
      return;
    }
    const parts = commands.split('.').map((c) => c.trim()).filter(Boolean);
    if (parts.length === 0) return;
    this.player.cmdStack.push(...parts);
    await this.player.runNextCmd();
  }
  /**
   * Sends one context to the server then processes all of the contexts it gets back (this being one of them)
   * {actor:'wol', loc:'2', cmd: 'look', lastContext: '2928192827392wol', counter: 5}
   * @param {object} data 
   */
  async sendCommand(data) {
    if (this?.off === 1) return;
    if (typeof data === 'string') {
      data = { cmd: data };
    }
    // every command sent needs and actor, loc, it, lastContext, counter
    data.actor = data.actor ?? (this.player.id || this.player.name);
    data.loc = data.loc ?? (this.player.loc || '_2');
    data.it = this.player.it;
    data.lastContext = this.lastContext;
    data.counter = this.id.counter;
    data.pid = this.player.pid();
    if (data.cmd && data.saveHistory !== false && !data.cmd.startsWith('::run')) {
      this.player.addHistory(data.cmd);
    }
    // console.log(`${this.name} sendCommand:`, data);
    const result = await this.io.fetchJson('server', data);
    // console.log(`${this.name} sendCommand result:`, result);
    if (result.players) {
      this.updateActivePlayers(result.players);
    }
    if (result.appinfo) {
      this.updateAppInfo(result.appinfo);
    }
    if (result?.contexts) {
      const contexts = typeof result.contexts === 'string' ? JSON.parse(result.contexts) : result.contexts;
      await this.processContexts(contexts);
    }
  }

  /**
   * Maintains a current list of active players and their locations
   * So ticks can happen only in active locations and we can list all active players
   * Plot twist! one player can log in multiple times on different tabs and devices
   * so pid is a combined player.id and device id
   * @param {array} players 
   */
  updateActivePlayers(players) {
    this.activePlayers.clear();
    this.activeLocations.clear();
    this.uniquePlayers = new Map();    
    for (const player of players) {
      const bits = player.split('-');
      this.activePlayers.add(bits[0]);
      this.activeLocations.add(bits[1]);
      this.utils.addToMap(this.uniquePlayers, bits[0], bits[2]);
    }
    this.ui.setTitleCount(this.activePlayers.size);
    console.log(`${this.app.name} uniquePlayers`, this.activePlayers);
  }

  async listPlayers() {
    let html = `*Active players:* \n`;
    const ids = [];
    for (const  playerId of this.activePlayers) {
      ids.push(playerId);
    }
    for (const locationId of this.activeLocations) {
      ids.push(locationId);
    }
    await this.db.preLoad('id', ids);
    for (const playerId of this.activePlayers) {
      const obj = await this.db.getById(playerId);
      const loc = await this.db.getById(obj.loc);
      const inon = loc.lochow ? loc.lochow : 'in';
      html += `\n- [${obj.id}] ${inon} [${obj.loc}]`;    
    }
    return html;
  }

  /**
   * Returns true if the current player is the first player in the list of active platers
   * @returns {boolean}
   */
  isFirstPlayer() {
    if (this.settings.generate) return true;
    const firstPlayer = this.activePlayers.values().next().value;
    if (firstPlayer === this.player.id) {
      const deviceList = this.uniquePlayers.get(firstPlayer);
      const firstDevice = deviceList[0];
      if (firstDevice === this.device) {
        console.log(`${this.app.name} player ${firstPlayer} is first player ${this.device} and first device ${firstDevice}`);
        return true;
      } else {
        console.log(`${this.app.name} player ${firstPlayer} is first player ${this.device} but NOT first device ${firstDevice}`);
        return false;
      }
    } else {
      console.log(`${this.app.name} player ${this.player.id} != ${firstPlayer} so not the first player`);
      return false;
    }
  }

  /**
   * Read the 'name' 'p' players ids
   * preload them
   * Loop over each getting it and checking last update date
   * If older then x then remove from their 'loc' shard but keep obj.loc incase they log in and restore ther place in the 'loc' shard
   */
  async hideInactivePlayers() {
    const cutoff = Date.now() - (60 * 60 * 1000); // 1 hour ago in ms
    const objIds = await this.db.findByName('player');
    if (!objIds) return;
    await this.db.preLoad('id', objIds);
    for (const id of objIds) {
      const obj = await this.db.getById(id);
      if (new Date(obj.updated).getTime() < cutoff) {
        await this.db.removeLoc(obj.loc, obj.id);
      }
    }
  }

  /**
   * Sets the version and app name of this from the server
   * @param {object} appInfo 
   */
  updateAppInfo(appInfo) {
    if (appInfo?.version) {
      this.version = appInfo.version;
    }
    if (appInfo?.title) {
      this.title = appInfo.title;
    }
  }

  /**
   * Processes each of the array of basic context values [{actor:'wol', loc:'2', cmd: 'look'}]
   * @param {array} contexts 
   */
  async processContexts(contexts) {
    for (const rawContext of contexts) {
      if (rawContext?.ts) {
        this.syncTime(rawContext.ts);
      }
      rawContext.app = this; // stuff the app into the context object
      const context = new Context(this, rawContext);
      await context.process();
    }
  }

  // forms dont need to fetch anymore, as the data is in memory (or fetch to fill memory)
  async handleForm(data) {
    if (data.type === 'login') {
      await this.player.handleFindPlayer(data);
    } else if (data.type == 'checkpw') {
      await this.player.handleCheckPw(data);
    } else if (data.type == 'newplayer') {
      await this.player.handleNewPlayer(data);
    } else if (data.type == 'cmd') {
      const cmd = data.cmd?.trim();
      if (!cmd) return;
      this.ui.focusInput();
      await this.sendCommands(cmd);
    } else if (['code', 'info'].includes(data.type)) {
      data.val = data.val.trim();
      if (data.button === 'cancel') {
        // TODO: find a better way of handling an AYS message if closing the form mid-edit
        // Esc could have been presses, and initially the Save button is reasuringly visible
        //
        // const saveBtn = document.querySelector('button[value=save]');
        // if (getComputedStyle(saveBtn).display === 'none') {
        //   if (!confirm('You may still be editing. Do you want to close and possibly lose any edits?')) {
        //     return;
        //   }
        // }
        // cancel edit and sent 'look'
        data.cmd = 'look';
      } else if (data.val.startsWith('json:')) {
        // parse json, loop through objects, save() them
        let json = data.val.substring(5);
        json = json.replaceAll("\n", '');
        const objects = JSON.parse(json);
        for(const obj of objects) {
          obj.id = this.id.new();
          obj.loc = obj.loc ?? this.player.loc;
          obj.lock = obj.lock ?? 1;
          obj.owner = obj.owner ?? this.player.id;
          obj.color = obj.color ?? this.app.ui.randomColor(this.app.utils.random);

          await this.db.save(obj);
          console.log(`${this.app.name} imported `, obj); 
        }
         data.cmd = 'look';
        return;
      } else {
        data.cmd = this.buildSaveCommand(data);
      }
      this.ui.focusInput();
      await this.sendCommand(data);
    }
  }

  /*
"_t to \"code='test%20%5B%24one%5D%20%22two%22%0A%0A%0A' , class='bucket', plural='buckets', qty='1'\""
  */
  buildSaveCommand(data) {
    let encoded = this.utils.encodeString(data.val);
    const keys = Object.keys(this.editFields);
    let fields = '';
    for (const key of keys) {
      const value = this.utils.encodeString(data[key]);
      fields += `, ${key}='${value}'`;
    }

    let cmd = `::run update ${data.id} to "${data.type}='${encoded}' ${fields}";`;
    //TODO: we want everyone else but us to relook as we want the form to remain
    // cmd += `relook ${this.player.loc};`;
    cmd += `say 'edit',"[$actor] saves [${data.id}]";`;
    return cmd;
  }

  /**
   * Synchronizes server time from context timestamp and initializes tick timers if needed.
   * @param {number} serverTs
   */
  syncTime(serverTs) {
    if (typeof serverTs !== 'number' || isNaN(serverTs)) return;
    this.serverTs = serverTs;
    this.serverOffset = serverTs - Date.now();
    if (!this.tickTimersInitialized) {
      this.initTickTimers();
    }
  }

  /**
   * Returns current synchronized timestamp based on server truth
   * @returns {number}
   */
  getCurrentTs() {
    return Date.now() + this.serverOffset;
  }

  /**
   * Initializes the 3 timers aligned to server time:
   * - every 20 seconds at :00, :20, :40 (tick — also runs ##tickloc: sub-block)
   * - every hour at 00:05 (5 mins after the hour, tickhour)
   * - every day at 00:10 (10 mins after midnight, tickday)
   */
  initTickTimers() {
    if (this.settings.noticks) return;
    if (this.tickTimersInitialized) return;
    this.tickTimersInitialized = true;

    // Static schedule — the key is the tick type passed to runTick.
    // Runtime state (type, timerId, targetTs, lastRunBoundary) is injected below.
    this.tickConfigs = {
      tick:     { period: this.settings.tickPeriod ?? 20 * 1000, phase: 0 }, // DEBUG turn of ticks
      tickhour: { period: 60 * 60 * 1000,      phase: 5 * 60 * 1000  }, // 5 mins into the hour
      tickday:  { period: 24 * 60 * 60 * 1000, phase: 10 * 60 * 1000 }, // 10 mins after midnight
    };

    for (const [type, config] of Object.entries(this.tickConfigs)) {
      config.type = type;
      config.timerId = null;
      config.targetTs = 0;
      config.lastRunBoundary = 0;
      this.scheduleTick(config);
    }

    if (this.window && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', async () => {
        if (document.visibilityState === 'hidden') {
          this._lastHidden = Date.now();
          this.app.pingServer(true);
          await this.app.db.saveToDisk();
        } else if (document.visibilityState === 'visible') {
          await this.app.pingServer(false);
          await this.refreshTickTimers();
        }
      });
      // must have db changes and be the first player before warning about unsaved
      window.addEventListener('beforeunload', (e) => {
        this.app.stopTickTimers();
        this.app.pingServer(true);
        this.app.db.saveToDisk();
        if (this.app.db.isDirty() && this.app.isFirstPlayer()) {
          e.returnValue = 'Are you sure you want to close cow?';
        }
      });
      // Note: 'focus' intentionally omitted — visibilitychange covers tab-return.
    }

    // Watchdog: check every 10s to recover from background throttling / sleep
    this.tickWatchdog = setInterval(() => this.checkTickTimers(), 10000);
  }

  /**
   * Returns the last elapsed boundary timestamp for a tick config — deterministic and identical across all browsers.
   * e.g. for period=20s, phase=0: always a multiple of 20s since epoch
   */
  tickBoundary(config) {
    const now = this.getCurrentTs();
    const currentMod = ((now % config.period) + config.period) % config.period;
    const distancePastPhase = ((currentMod - config.phase) + config.period) % config.period;
    return now - distancePastPhase;
  }

  /**
   * Schedules next occurrence for a given tick config aligned to synchronized server time
   */
  scheduleTick(config) {
    if (config.timerId) {
      clearTimeout(config.timerId);
      config.timerId = null;
    }

    const now = this.getCurrentTs();
    const currentMod = ((now % config.period) + config.period) % config.period;
    let delay = (config.phase - currentMod) % config.period;
    if (delay <= 0) delay += config.period;

    config.targetTs = now + delay;
    config.timerId = setTimeout(async () => {
      config.timerId = null;
      const boundary = this.tickBoundary(config);
      config.lastRunBoundary = boundary;
      try {
        await this.runTick(config.type, boundary);
      } catch (err) {
        console.error(`[App] Error executing tick ${config.type}:`, err);
      }
      this.scheduleTick(config);
    }, delay);
  }

  /**
   * Checks if any tick timer target was missed while backgrounded/sleeping.
   * Re-entrant safe: if already running (slow sendCommand in-flight) it exits immediately.
   */
  async checkTickTimers() {
    if (!this.tickConfigs || this._checkingTicks) return;
    this._checkingTicks = true;
    try {
      const now = this.getCurrentTs();
      for (const config of Object.values(this.tickConfigs)) {
        if (config.targetTs && now >= config.targetTs + 1000) {
          const boundary = this.tickBoundary(config);
          if (boundary === config.lastRunBoundary) continue; // already ran this boundary
          if (config.timerId) {
            clearTimeout(config.timerId);
            config.timerId = null;
          }
          config.lastRunBoundary = boundary;
          try {
            await this.runTick(config.type, boundary);
          } catch (err) {
            console.error(`[App] Error in overdue tick ${config.type}:`, err);
          }
          this.scheduleTick(config);
        }
      }
    } finally {
      this._checkingTicks = false;
    }
  }

  /**
   * Refreshes and realigns all tick timers (called on tab-visible).
   * checkTickTimers handles overdue ticks and reschedules them;
   * we then schedule any that are still waiting to keep them aligned.
   */
  async refreshTickTimers() {
    if (this._refreshingTicks) return;
    this._refreshingTicks = true;
    // console.log(`${this.name} Refreshing tick timers, send blank cmd and relook player...`);
    await this.sendCommand('');
    const elapsed = Date.now() - (this._lastHidden ?? Date.now());
    if (elapsed > 60_000) {
      // Away long enough that memory may be stale — save pending writes then re-read fresh
      // console.log(`${this.name} tab was hidden for ${Math.round(elapsed / 1000)}s, flushing memory...`);
      await this.db.flush();
    }
    if (!this.tickTimersInitialized || !this.tickConfigs) return;
    await this.checkTickTimers();
    // Reschedule any that weren't overdue (their timerId was left in place by checkTickTimers)
    for (const config of Object.values(this.tickConfigs)) {
      if (!config.timerId) this.scheduleTick(config);
    }
    await this.player.relook();
    this._refreshingTicks = false;
  }

  /**
   * Stops all tick timers and watchdog
   */
  stopTickTimers() {
    if (this.tickWatchdog) {
      clearInterval(this.tickWatchdog);
      this.tickWatchdog = null;
    }
    if (this.tickConfigs) {
      for (const key of Object.keys(this.tickConfigs)) {
        if (this.tickConfigs[key].timerId) {
          clearTimeout(this.tickConfigs[key].timerId);
          this.tickConfigs[key].timerId = null;
        }
      }
    }
    this.tickTimersInitialized = false;
  }

  /**
   * Pings server.php to refresh this player/device as active (or remove it when away)
   * and updates activePlayers/uniquePlayers from the server's current list.
   * @param {boolean} away
   */
  async pingServer(away = false) {
    const pid = this.player?.getPid?.();
    if (!pid) return;
    const payload = away ? { unpid: pid } : { ping: true, pid };
    try {
      if (away && this.window && typeof navigator !== 'undefined' && navigator.sendBeacon) {
        navigator.sendBeacon(this.serverUrl, new Blob([JSON.stringify(payload)], { type: 'application/json' }));
        return;
      }
      const res = await fetch(this.serverUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const result = await res.json();
      if (result?.players) {
        this.updateActivePlayers(result.players);
      }
    } catch (err) {
      console.error(`${this.name} pingServer error:`, err);
    }
  }

  /**
   * Executes a tick of given type: tick, tickhour, tickday
   * Each reacting object sends a command with the deterministic boundary ts as its own id,
   * making the server filename {boundary}{id}.json identical across all browsers.
   * @param {string} type
   * @param {number} boundaryTs  - the tick boundary timestamp (same in every browser)
   */
  async runTick(type, boundaryTs) {
    if (!this.player?.id) { 
      // console.log(`${this.name} !!! runTick no this.player.id`); 
      return; 
    }
    // Don't fire ticks while the tab is hidden — refreshTickTimers catches up on return
    if (this.window && document.visibilityState === 'hidden') { 
      // console.log(`${this.name} !!! runTick tab hidden`); 
      return; 
    };
    await this.pingServer(false);
    if (!this.isFirstPlayer()) { 
      // console.log(`${this.name} !!! runTick not first player`); 
      return; 
    };
    // since this browser is awake enough to tick, its location should be active even if the server is not aware of this just yet
    this.activeLocations.add(this.player.loc);
    const ids = await this.db.get(type, '__');
    if (!ids || ids.length === 0) { 
      // console.log(`${this.name} !!! runTick no objects tick`); 
      return; 
    };
    // console.log(`${this.name} runTick ${type} ids:`, ids, 'activeLocations', this.activeLocations);

    for (const id of ids) {
      const obj = await this.db.get('id', id);
      if (!obj || obj.off == 1) { 
        // console.log(`${this.name} !!! runTick obj doesnt exist or is OFF`); 
        continue;
      };
      if (obj.class === 'material') {
        const withMat = await this.db.get('materials', obj.name.toLowerCase()) ?? [];
        for (const targetId of withMat) {
          const targetObj = await this.db.get('id', targetId);
          if (!targetObj || targetObj.off == 1) { 
            // console.log(`${this.name} !!! runTick obj ${obj.id} is OFF`); 
            continue;
          };
          if (!this.activeLocations.has(targetObj.loc)) { 
            // console.log(`${this.name} !!! runTick obj ${obj.id} not in active locs`); 
            continue;
          };
          // console.log(`${this.name} ___ RunTick sendCommand ${boundaryTs}, actor: ${targetId} in ${targetObj.loc}`);
          await this.sendCommand({
            ts: boundaryTs,
            actor: targetId,
            loc: targetObj.loc,
            cmd: `::tick ${type}`,
            saveHistory: false
          });
        }
      } else {
        // only tick in locations with active players
        if (!this.activeLocations.has(obj.loc)) { 
          // console.log(`${this.name} !!! runTick obj ${obj.id} is not in active locs`); 
          continue;
        };
        const code = await this.db.getCode(id);
        if (!code) continue;
        await this.sendCommand({
          ts: boundaryTs,
          actor: id,
          loc: obj.loc,
          cmd: `::tick ${type}`,
          saveHistory: false
        });
      }
    }
  }

  /**
   * Build the menu
   */
  menu(html) {
    if (!this.window) return;
    const menu = document.getElementById("menu");
    html = this.ui.makeClickLinks(html);
    html = html.replaceAll("\n", "<br/>");
    menu.innerHTML = html;
  }

  /**
   * Show or hide the menu
   * @params {string} state - 'show', 'hide', or 'toggle'}
   */
  toggleMenu(state = 'toggle') {
    if (!this.window) return;
    const menu = document.getElementById("menu");
    if (state === 'show') {
      menu.classList.remove("hide");
    } else if (state === 'hide') {
      menu.classList.add("hide");
    } else {
      menu.classList.toggle("hide");
    }
  }
}

