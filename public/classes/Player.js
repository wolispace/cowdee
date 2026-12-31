// Handles current player info, logging in, updating storage, command history
import { LookManager } from './LookManager.js';

export class Player {
  id = '';
  name = '';
  loc = '';
  it = '';
  editing = false;
  reading = 50;
  history = [];
  remember = true;
  startingLocation = '_2';
  isBot = false;
  cmdStack = []; // list of pending commands (strings or { cmd?, fn?, delay? })
  cmdTimer = null; // active timeout for a paused command
  _runningCmdFn = false; // prevents Context.process() from double-advancing during entry.fn()

  constructor(app) {
    this.app = app;
    this.checkBot();
  }

  /**
   * Parse a "pause [ms]" command string. Returns delay in ms, or null if not a pause command.
   * @param {string} cmd
   * @returns {number|null}
   */
  parsePause(cmd) {
    const match = cmd.match(/^pause(?:\s+(\d+))?$/i);
    if (!match) return null;
    return match[1] !== undefined ? parseInt(match[1], 10) : 3000;
  }

  /**
   * Process the next item in cmdStack without blocking the app.
   * Handles both string commands (including "pause <ms>") and timed { cmd, fn, delay } entries.
   */
  async runNextCmd() {
    if (this.cmdTimer || this._runningCmdFn) return;
    while (this.cmdStack.length > 0) {
      const entry = this.cmdStack.shift();
      if (typeof entry === 'string') {
        const trimmed = entry.trim();
        if (!trimmed) continue;
        const pauseMs = this.parsePause(trimmed);
        if (pauseMs !== null) {
          this.cmdTimer = setTimeout(() => {
            this.cmdTimer = null;
            this.runNextCmd();
          }, pauseMs);
          return;
        }
        await this.app.sendCommand(trimmed);
        return;
      }
      if (entry && typeof entry === 'object') {
        const execute = async () => {
          if (entry.fn) {
            this._runningCmdFn = true;
            try {
              await entry.fn();
            } finally {
              this._runningCmdFn = false;
            }
            await this.runNextCmd();
          } else if (entry.cmd) {
            await this.app.sendCommand(entry.cmd);
          } else {
            await this.runNextCmd();
          }
        };
        if (entry.delay && entry.delay > 0) {
          this.cmdTimer = setTimeout(() => {
            this.cmdTimer = null;
            execute();
          }, entry.delay);
          return;
        }
        await execute();
        return;
      }
    }
  }

/**
 * Returns a unique player ID which is their ID and location
 * Sent to the server with each request so it knows who is active where
 * eg '_2-_g4' for player _2 in location _g4
 * @returns {string}
 */
  pid() {
    if (this.id) return `${this.id}-${this.loc}-${this.app.device}`;
  }

  /**
   * If the url references an obj by ID then this is a bot and we read the initial object.
   * wolispace.com/cowdee?_wol_slug = '?_wol_slug' = '_wol' as the ID and ignoe everything else
   * @returns {boolean}
   */
  checkBot() {
    if (!this.app.window) return;
    const params = window.location.search.split('_');
    if (params.length < 2) return false;
    // what is the bot reading? 
    this.botTarget = `_${params[1]}`;
    this.isBot = true;
  }
  
  /** 
   * Show the logon form 
   */
  async welcome() {
    if (this.isBot) {
       // send cmd to make a new bunny
        await this.sendWakeCmd();
        return;
    }
    if (!this.app.window) return;
    // TODO: pass focus element as 2nd paran
    this.app.ui.showDialog(this.findPlayerFormContent(), 'playername');
  }


  findPlayerFormContent() {
    const defaultName = this.app.local ? 'Wolis' : '';
    return `
      <form method="dialog" id="loginform">
        <input type="hidden" name="type" value="login">
        <label for="playername">Who are you?</label>
        <input type="text" id="playername" name="playername" 
          placeholder="Your name in cow" value="${defaultName}" 
          required
          autofocus 
          spellcheck="false"
          inputmode="text"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
        />
        <label class="remember-row" style="display: flex; align-items: center; gap: 6px; margin-top: 10px; cursor: pointer; font-size: 0.9em; user-select: none;">
          <input type="checkbox" id="remember" name="remember" value="1" ${this.remember ? 'checked' : ''} />
          Remember me
        </label>
        <menu>
          <button value="submit" class="buttonize">Login</button>
        </menu>
      </form>
    `;
  }

  checkPwContent() {
    return `
      <form method="dialog" id="loginform">
        <input type="hidden" name="type" value="checkpw">
        <input type="hidden" name="remember" value="${this.remember ? '1' : '0'}">
        Welcome back ${this.name}
        <label for="pw">What is your password?</label>
        <input type="text" id="pw" name="pw" placeholder="Prove you are you"
          required
          autofocus 
          spellcheck="false"
          inputmode="password"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"
        />
        <menu>
          <button value="submit" class="buttonize">Continue</button>
        </menu>
      </form>
    `;
  }

  newPlayerContent() {
    return `
      <form method="dialog" id="loginform">
        <input type="hidden" name="type" value="newplayer">
        <input type="hidden" name="remember" value="${this.remember ? '1' : '0'}">
        Welcome new player ${this.name}.
        <label for="pw">Set your new password:</label>
        <input type="text" id="pw" name="pw" placeholder="So you can prove you are you"
          required
          autofocus 
          spellcheck="false"
          inputmode="password"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="off"        
        />
        <menu>
          <button value="submit" class="buttonize">Continue</button>
        </menu>
      </form>
    `;
  }

  /**
   * Takes login form data (playername and remember)
   * Find that player. If found check pw else treat as a new player 
   * @param {object} data 
   */
  async handleFindPlayer(data) {
    if (data?.remember !== undefined) {
      this.remember = Boolean(data.remember === '1' || data.remember === true);
    }
    const obj = await this.app.db.findPlayer(data);

    console.log(`${this.app.name} handleFindPlayer found `, obj);
    if (obj) {
      this.name = obj.name;
      this.id = obj.id;
      if (!this.app.window || (this.app.local && this.app.quickLogin)) {
        await this.logon(obj);
      } else {
        this.app.ui.showDialog(this.checkPwContent(), 'pw');
      }
    } else {
      this.name = data.playername;
      if (this.app.window) {
        this.app.ui.showDialog(this.newPlayerContent(), 'pw');
      }
    }
  }

  /**
   * Take the password entry form and do something with its values
   * @param {object} data 
   */
  async handleCheckPw(data) {
    if (data?.remember !== undefined) {
      this.remember = Boolean(data.remember === '1' || data.remember === true);
    }
    const obj = await this.app.db.getById(this.id);
    if (!obj) {
      this.app.ui.alert(`${this.name} id=${this.id} can't be found`);
      return;
    }
    this.loc = obj.loc;

    const result = await this.app.io.fetchJson('server', { checkpw: true, id: this.id, pw: data.pw });
    console.log(`${this.app.name} password check result:`, result);
    if (result?.ok) {
      await this.logon(obj);
    } else {
      this.app.ui.alert(`Hmm... that didn't match. Try again`);
    }
  }

  /**
   * Take the form with the new players password, save it for later then wake the new player
   * @param {object} data 
   */
  async handleNewPlayer(data) {
    if (data?.remember !== undefined) {
      this.remember = Boolean(data.remember === '1' || data.remember === true);
    }
    this.pendingPw = data.pw;
    this.loc = this.startingLocation;
    await this.sendWakeCmd();
  }

  /**
   * Takes a name like 'player-bob-_2' and make a new object, returning the new object id
   * This could be a new player or a new bot
   * @param {string} name 
   * @returns {string}
   */
  async newPlayer(context) {
    // split name on - eg 'player-bob-_2-xyz' or 'bot-_5-_2-abc'
    const parts = context.actor.split('-');
    const newId = this.app.id.new();
    const obj = { 
      id: newId,
      loc: parts[2] ?? this.startingLocation, 
      qty: 1,
    };
    
    if (parts[0] === 'player') {
      obj.class = 'player';
      obj.name = parts[1] ?? 'Unnamed';
      obj.loc = parts[2] ?? this.startingLocation;
      obj.owner = newId;
      obj.lock = 1;
      obj.color = 'gold';
      // is this the player who sent the context (same name) to create a new player?
      if (this.pendingPw && this.name === obj.name) {
        await this.app.io.fetchJson('server', { setpw: true, id: newId, pw: this.pendingPw });
        delete this.pendingPw;
      }
    } else {
      const colornames = this.app.ui.colorNames();
      const randomcolor = colornames[context.random(colornames.length)];
      const bottypes = [
        {class:'bunny', movehow:'hops'},
        {class:'frog', movehow:'jumps'},
        {class:'cow', movehow:'ambles'},
        {class:'mouse', movehow:'scurries'},
        {class:'duck', movehow:'waddles'},
        {class:'pig', movehow:'stomps'},
        {class:'fox', movehow:'skeaks'},
        {class:'elephant', movehow:'grumbles'},
      ];
      const objtype = bottypes[context.random(bottypes.length)];
      obj.class = objtype.class;
      obj.bot = 1;
      obj.color = randomcolor;
      obj.movehow = objtype.movehow;
      obj.material = 'roamer transcient',
      obj.info = `Im a roaming temporary ${obj.class}`;      
    }

    await this.app.db.save(obj);
    await this.app.db.saveToDisk();

    // if this browser has no current player it becomes this player
    if (this.id === '' && parts[3] === this.app.device) {
      console.log(`${this.app.name} new player ${obj.id} in ${obj.loc} on device ${this.app.device}`);
      this.id = obj.id;
      this.loc = obj.loc;
      this.app.name = obj.id;
      if (obj.bot === 1) {
        this.bot = obj.bot;
        this.remember = false;
      }
      if (this.remember) {
        this.app.storage?.setItem('rememberedPlayer', this.id);
      }
      this.save();
    }
    return obj.id;
  }

  /**
   * Finalise login of player, saving into storage and waking up
   * @param {object} obj
   */
  async logon(obj) {
    this.app.off = 0;
    this.id = obj.id;
    this.loc = obj.loc;
    this.name = obj.name;
    this.app.name = obj.id;
    await this.validateLocation();
    // Restore any previously stored history for this player
    this.loadHistory();

    if (this.remember) {
      this.app.storage?.setItem('rememberedPlayer', this.id);
    } else {
      this.app.storage?.removeItem('rememberedPlayer');
    }
    this.save();
    console.log(`${this.app.name} logs in`);
    await this.sendWakeCmd();
  }

  // Clear player and show welcome login dialog
  async logoff() {
    this.clear();
    this.app.stopTickTimers();
    this.app.off = 1;
    await this.welcome();
  }

  /**
   * Make sure the player has a valid
   */
  async validateLocation() {
    let valid = false;
    if (this.loc) {
      const loc = await this.app.db.getById(this.loc);
      valid = !!loc;
    }

    if (!valid) {
      console.log(`${this.app.name} player lost in [${this.loc}]`);
      const obj = await this.app.db.getById(this.id);
      obj.loc = this.startingLocation;
      this.loc = obj.loc;
      await this.app.db.save(obj);
    }
  }

  /**
   * Sends a wake context with sufficient info in the name to re-build the new object when the context is processed
   * 'class-name-loc' or 'class-botTarget-loc' eg: 'player-bob-_2' or 'bunny-_5-_2'
   */
  async sendWakeCmd() {
    this.app.ui.closeDialog();
    //this.app.ui.showLoading();
    const result = await this.app.io.fetchJson('server', { 'lastContext': 1 });
    this.app.lastContext = result?.lastContext || '0';


    const params = { 
      cmd: 'wake', 
      actor: this.id, 
      loc: this.loc, 
      saveHistory: false,
    };

    // the name is 'class-name-loc' eg 'player-bob-_2'
    if (!this.id) {
      params.loc = this.startingLocation;      
      if (this.isBot) {
        const target = await this.app.db.getById(this.botTarget);
        params.loc = target.loc;
        params.actor = `bot-${target.id}-${params.loc}-${this.app.device}`;
      } else {
        params.actor = `player-${this.name}-${params.loc}-${this.app.device}`;
      }
    }
    await this.app.sendCommand(params);
  }

  /**
   * The player objects now exists and its attached to this.player 
   * so wake them by looking around or if its a bot, read the botTarget object
   */
  async wakePlayer(wakingObjId) {
    console.log(`${this.app.name} wakePlayer:`, wakingObjId, 'run by:',this.name, this.id, this.loc);
    const obj = await this.app.db.getById(wakingObjId);
    if (obj.id !== this.id) return;
    this.loc = obj.loc;
    // if this is a bot, then the new command is 'read'
    if (this.botTarget) {
      await this.app.sendCommand({ cmd: `read ${this.botTarget}`, actor: obj.id, loc: obj.loc, saveHistory: false });
    } else {
      await this.app.sendCommand({ cmd: 'look', actor: obj.id, loc: obj.loc, saveHistory: false });
    }
  }

  /**
   * Silently refresh what the player is seeing without anoucing they look around (do this after editing and returning to a tab etc..)
   */
  async relook() {
    console.log(`${this.name} silent relook just this player ${this.id} in ${this.loc}...`);
    const lm = new LookManager(this.app);
    const data = await lm.look({ actor: this.id, loc: this.loc, trigger: 'relook' });
    await this.app.ui.addMessage(data);
  }

  /**
   * Load remembered player and history from storage when browser opens
   */
  async load() {
    // TODO: decision point: open a new tab, as the same plater or as a bot
    // with this condition in place all cowdee?_x bots are new objects
    // without this condition, the logged in player reads _x
    if (!this.isBot) {
      const rememberedId = this.app.storage?.getItem('rememberedPlayer');
      if (rememberedId) {
        const obj = await this.app.db.getById(rememberedId);
        if (obj) {
          this.remember = true;
          await this.logon(obj);
          return;
        }
      }
    }
    this.history = [];
    await this.welcome();
  }

  /**
   * Restore history from player-specific storage entry
   */
  loadHistory() {
    if (!this.id) return;
    const json = this.app.storage?.getItem(`player_${this.id}`);
    if (json) {
      try {
        const stored = JSON.parse(json);
        if (Array.isArray(stored.history)) {
          this.history = stored.history;
        }
      } catch (e) {}
    }
  }

  /**
   * Saves player persistent details (id, name, loc, history)
   */
  save() {
    if (!this.id || this.bot) return;
    const data = {
      id: this.id,
      name: this.name,
      loc: this.loc,
      history: this.history,
    };
    this.app.storage?.setItem(`player_${this.id}`, JSON.stringify(data));
  }

  addHistory(cmd) {
    if (!cmd || typeof cmd !== 'string') return;
    // if any word in the command starts with an underscore, dont save it eg: dont save 'go _4'
    // const words = cmd.split(' ');
    // if (words.some(word => word.startsWith('_'))) return;

    cmd = cmd.trim();
    if (!cmd) return;
    if (!Array.isArray(this.history)) {
      this.history = [];
    }
    const existingIndex = this.history.indexOf(cmd);
    if (existingIndex !== -1) {
      this.history.splice(existingIndex, 1);
    }
    this.history.push(cmd);
    if (this.history.length > 50) {
      this.history.shift();
    }
    this.save();
  }

  clear() {
    this.app.storage?.removeItem('rememberedPlayer');
    this.id = '';
    this.name = '';
    this.loc = '';
    this.it = '';
    this.editing = false;
    this.history = [];
    this.remember = false;
    this.pendingPw = null;
  }
}
