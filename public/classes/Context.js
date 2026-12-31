import { Cowmands } from './Cowmands.js';
import { LookManager } from './LookManager.js';

export class Context {
  counter = 0; // counter for next IDs
  seed = 1; // seed for consistent random numbers based on this.ts
  subs = {};
  reactions = 0; // how many sequentil reactions have we had on this one context so far

  constructor(app, context) {
    // expand the context into this object eg: this.ts = context.ts;
    Object.assign(this, context);
    this.originActor = this.actor;
    this.app = app;
    let actorHash = 0;
    for (const ch of String(this.actor || '')) {
      actorHash = (actorHash * 31 + ch.charCodeAt(0)) >>> 0;
    }
    this.prepRandom(((this.ts >>> 0) ^ actorHash) >>> 0);
    this.cowmands = new Cowmands(this.app, this);
  }

  /**
   * Each context gets a unique id being the timestamp + the actor id
   * @returns {string}
   */
  key() {
    return `${this.ts}${this.actor}`;
  }

  /**
   * Entry point for processing this context
   */
  async process() {
    // Each context carries the counter from the client that created it;
    // sync up so our counter never falls behind any peer's.
    this.app.id.sync(this.counter);
    if (this.app.seen(this.key())) return;
    if (!this.cmd) return;

    if (this.cmd === 'wake') {
      // if the actor is an id then we have an existing player
      if ( !this.app.db.isId(this.actor)) {
        this.actor = await this.app.player.newPlayer(this);
      }
      await this.app.player.wakePlayer(this.actor);
      this.msg = `[${this.actor}] wakes up`;
      this.to = 'all';
      await this.app.ui.addMessage(this);
      return;
    }
    // same player who sent the context has recieved it
    if (this.actor === this.app.player.id && this.app.player.id) {
      this.app.player.it = this.it;
    }
    // console.log(`${this.app.name} received:`, this);
    const { firstword, rest } = this.app.utils.splitFirstWord(this.cmd);
    let runFrom = '__start';
    this.firstword = firstword;
    this.rest = rest;
    this.cmd_text = rest;
    let code = '';
    if (this.firstword === '::run') {
      code = this.rest;
    } else if (this.firstword === '::tick') {
      code = await this.app.db.getCode(this.actor);
      runFrom = this.rest;
    } else {
      code = await this.app.db.findCommand(this);
      if (!code) {
        this.firstword = 'say';
        this.rest = this.cmd;
        this.cmd_text = this.rest;
        code = await this.app.db.findCommand(this);
      };
    }
    if (!code) return;
    // look for 'same as push'
    const matches = code.match(/same\s+as\s+(\w+)\s*;/);
    if (matches) {
      code = await this.app.db.findCommand({firstword: matches[1]});
    }
    await this.runCodeFrom(code, runFrom);
    // if the current player has remaining commands in their stack then run the next one (respecting any active pause timer).
    if (this.actor === this.app.player.id && this.app.player.cmdStack.length > 0) {
      await this.app.player.runNextCmd();
    }

  }

  /**
 * Sets up the context to run the code from the block
 * @param {string} code 
 * @param {string} block 
 */
  async runCodeFrom(code, block) {
    // Partition cowscript code into sub-blocks
    this.partitionCode(code);
    // Execute from subName
    await this.runSub(block);
    // Backward compatibility: treat ##tickloc: as ##tick:
    if (block === 'tick') {
      if (this.subs['tickloc']) await this.runSub('tickloc');
    }
  }

  /**
   * Partitions the cowscript code by ## into subs 
   * @param {string} code 
   */
  partitionCode(code) {
    this.subs = {};
    // Split on ##
    // We prefix with ##__start: to catch the initial statement
    const blocks = ('##__start:' + code).split('##');
    for (const block of blocks) {
      if (!block.trim()) continue;
      const colonIndex = block.indexOf(':');
      if (colonIndex !== -1) {
        const subName = block.substring(0, colonIndex).trim();
        const subContent = block.substring(colonIndex + 1).trim();
        if (this.subs[subName]) {
          // combine block of the same name eg ##tick: from multiple materials
          this.subs[subName] = `${this.subs[subName]}\n${subContent}`;
        } else {
          this.subs[subName] = subContent;
        }
      }
    }
  }

  /**
 * Executes a subroutine block line-by-line (semicolon separated)
 * @param {string} subName
 */
  async runSub(subName) {
    const subContent = this.subs[subName];
    if (!subContent) {
      return;
    }
    const statements = subContent.split(';');
    for (const statement of statements) {
      const trimmedStatement = statement.trim();
      const lineStart = trimmedStatement.includes('\n') 
        ? trimmedStatement.substring(trimmedStatement.indexOf('\n') + 1).trim()
        : trimmedStatement;
      if (!lineStart) continue;
      if (this.end) return;
      await this.executeStatement(lineStart);
    }
  }

  /**
 * Executes a single statement
 * @param {string} statement 
 */
  async executeStatement(statement) {
    if (this.found && this.found.length > 0) {
      console.log(`${this.app.name} we found more that one of these`);
      if (this.actor === this.app.player.id) {
        // present the user with a list of objects
        const lm = new LookManager(this.app);
        const data = await lm.list({ ...this });
        await this.app.ui.addMessage(data);
        return;
      } else {
        console.log(`${this.app.name} not the player so abandon this context`);
        return;
      }
    }
    console.log(`${this.app.name} -- actor ${this.key()} executeCowmand [${statement}] in ${this.loc}`);
    const trimmed = statement.trim();
    if (!trimmed) return;

    let { firstword, rest } = this.app.utils.splitFirstWord(trimmed);

    // Flexible handling for variable assignments without the "var" keyword
    // e.g. `$prefix to (sweetly, nicely)` -> rewritten as `var $prefix to ...`
    if (firstword.startsWith('$')) {
      rest = `${firstword} ${rest}`;
      firstword = 'var';
    }

    const handler = this.cowmands.statementList[firstword.toLowerCase()];
    if (handler) {
      // Pass the remaining string
      await handler(rest);
    } else {
      console.warn(`No handler found for statement keyword: "${firstword}"`);
    }
    // console.log('actor',this.actor, 'target', this.target, 'loc', this.loc);
  }

  /**
   * Sets the seed for our psudo random number generator
     {"ts":1786020193429,"actor":"wol","loc":"2","cmd":"aa 001"}
   * from the context timestamp eg 
   * 
   * @param {int} seed 
   */
  prepRandom(seed) {
    this.seed = seed >>> 0; // unsigned 32-bit
  }

  /**
   * Generate a random number form 0 to max eg 0 - 10
   * useing mulberry32
   * @param {int} max 
   * @returns {int}
   */
  random(max = 1) {
    // Mulberry32 step
    this.seed |= 0;
    this.seed = this.seed + 0x6D2B79F5 | 0;

    let t = Math.imul(this.seed ^ this.seed >>> 15, 1 | this.seed);
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
    const rand = ((t ^ t >>> 14) >>> 0) / 4294967296;

    return Math.floor(rand * max);
  }

  /**
   * Returns a random color
   * @returns {string}
   */
  randomColor() {
    const names = this.app.ui.colorNames();
    return names[this.random(names.length)];
  }


}