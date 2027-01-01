// Cowmands.js – modular command handling
import { LookManager } from './LookManager.js';

export class Cowmands {
  relWords = 'at|as|to|on|in|near|far from|far away from|away from|under|between|above|around|encompassing|beside|behind|leaning against|next to|through|against|with|by|over|across|facing|leaning|looking|leading|heading|pointing|going|running|to the|north|east|west|south|up|down|from|off';

  /**
   * Create a Cowmands helper. Pass the main app instance so handlers can access DB, utils, etc.
   */
  constructor(app, context) {
    this.app = app;
    this.context = context;
  }

  // Statement handlers – copied from CommandManager.statementList
  statementList = {
    // GET handler – identical to CommandManager's implementation
    // get is different from other cowmands as it sets up the context, other commands manipluate the context.
    get: async (rest) => {
      // --- Step 1: Extract and clean input ---
      let firstword = rest.trim();
      firstword = firstword.replace(/`/g, "'");
      // --- Step 2: Handle target history ---
      let ltarget = this.context?.target || this.context?.last_target || '';
      let lsecond = this.context?.second || '';
      // --- Step 3: Identify search locations (the 'in' keyword) ---
      let getLocValue = 0;
      let getSecondLocValue = 0;
      const inMatch = firstword.match(/^(.+)\s+in\s+(.+)$/i);
      if (inMatch) {
        firstword = inMatch[1].trim();
        const locParts = inMatch[2].split(',', 2).map(s => s.trim());
        // Resolve each $loc variable
        getLocValue = await this.resolveValue(locParts[0]);
        getSecondLocValue = locParts[1] ? await this.resolveValue(locParts[1]) : getLocValue;
      } else {
        // Default to looking everywhere
        getLocValue = 'all';
        getSecondLocValue = getLocValue;
      }
      this.context.findTargetInLoc = getLocValue;
      this.context.findSecondInLoc = getSecondLocValue;
      // --- Step 4: Parse variable bits ---
      const getBits = firstword.split(',').map(s => s.trim());
      const gCount = getBits.length;
      // --- Step 5: Check for non‑greedy flag (4th param) ---
      let nonGreedy = false;
      if (gCount >= 4) {
        nonGreedy = true;
      }
      // Helper: strip $ from variable name
      const varName = (bit) => bit.replace(/^\$/, '');
      // --- Step 6: Map user input (cmd_text) into the variable slots ---
      let cmdText = this.context.cmd_text || '';
      // cmdText = "at the portal";
      cmdText = cmdText.replace(/^(at|towards|to)\s+/gi, ''); // Strip redundant "at "
      cmdText = cmdText.replace(/^(a|an|the|some)\s+/gi, ''); // Strip leading articles

      if (gCount === 1) {
        this.context[varName(getBits[0])] = cmdText;
      } else if (gCount === 2) {
        // TODO remove all redundant starting workds including numbers eg 'three mice' or '5 mice'
        cmdText = cmdText.replace(/^(a|an|the|some)\s+/gi, '');
        if (firstword.toLowerCase().includes('lastword')) {
          const lastSpaceIdx = cmdText.lastIndexOf(' ');
          if (lastSpaceIdx !== -1) {
            this.context[varName(getBits[0])] = cmdText.substring(0, lastSpaceIdx);
            this.context[varName(getBits[1])] = cmdText.substring(lastSpaceIdx + 1);
          } else {
            this.context[varName(getBits[0])] = cmdText;
            this.context[varName(getBits[1])] = '';
          }
        } else {
          const firstSpaceIdx = cmdText.indexOf(' ');
          if (firstSpaceIdx !== -1) {
            this.context[varName(getBits[0])] = cmdText.substring(0, firstSpaceIdx);
            this.context[varName(getBits[1])] = cmdText.substring(firstSpaceIdx + 1);
          } else {
            this.context[varName(getBits[0])] = cmdText;
            this.context[varName(getBits[1])] = '';
          }
        }
      } else if (gCount >= 3) {
        // 3 or more variables: split cmd_text on relationship word
        let splitMatch;
        if (nonGreedy) {
          const relRegex = new RegExp(`^(.*?)\\s+(${this.relWords})\\s+(.*)$`, 'i');
          splitMatch = cmdText.match(relRegex);
        } else {
          const relRegex = new RegExp(`^(.+)\\s+(${this.relWords})\\s+(.*)$`, 'i');
          splitMatch = cmdText.match(relRegex);
        }
        if (splitMatch) {
          const part1 = splitMatch[1].trim();
          const relPart = splitMatch[2].trim();
          const part3 = splitMatch[3].trim();
          this.context[varName(getBits[0])] = part1;
          this.context[varName(getBits[1])] = relPart;
          this.context[varName(getBits[2])] = part3;
        } else {
          this.context[varName(getBits[0])] = cmdText;
          this.context[varName(getBits[1])] = '';
          this.context[varName(getBits[2])] = '';
        }
      }
      // the original name for the target and second
      this.context.ntarget = this.context.target;
      this.context.nsecond = this.context.second;

      // Resolve pronouns
      if (['it', 'them'].includes((this.context.target || '').toLowerCase())) {
        this.context.target = this.context.it;
      }
      if (['it', 'them'].includes((this.context.second || '').toLowerCase())) {
        this.context.second = this.context.it;
      }
      // --- Step 7: Resolve objects (like perl's get_resolve) ---
      
      if (this.context.target === 'location') {
        ltarget = this.context.loc;
        const obj = await this.app.db.getById(this.context.loc);
        this.context.ntarget = obj.class;
        this.context.target = obj.id;
      }
      if (this.context.second === 'location') {
        lsecond = this.context.loc;
        const obj = await this.app.db.getById(this.context.loc);
        this.context.nsecond = obj.class;
        this.context.second = obj.id;
      }
      if (['me','myself'].includes(this.context.target)) {
        ltarget = this.context.actor;
        this.context.target = ltarget;
        const obj = await this.app.db.getById(this.context.actor);
        delete this.context.ntarget;
      }
      if (['me','myself'].includes(this.context.second)) {
        lsecond = this.context.actor;
        this.context.target = lsecond;
        const obj = await this.app.db.getById(this.context.actor);
        delete this.context.nsecond;
      }
      const isSelector = this.context?.target?.startsWith('#') ?? false;
      if (this.context.ntarget && !this.app.db.isId(this.context.target) && !isSelector) {
        if (this.app.db.isId(this.context.ntarget)) {
          this.context.target = this.context.ntarget;
        } else {
          this.context.found = await this.app.db.findByNameInLoc(this.context.ntarget, getLocValue, true);
          if (this.context.found && this.context.found.length == 1) {
            this.context.target = this.context.found[0];
            delete this.context.found;
          } else {
            // more that one possible target so present a list of the user to choose from
            this.context.clickcmd = this.context.clickcmd ?? this.context.firstword;
          }
        }
      }
      if (this.context.nsecond && !this.app.db.isId(this.context.second)) {
        if (this.app.db.isId(this.context.nsecond)) {
          this.context.second = this.context.nsecond;
        } else {
          this.context.found = await this.app.db.findByNameInLoc(this.context.nsecond, getSecondLocValue, true);
          if (this.context.found && this.context.found.length == 1) {
            this.context.second = this.context.found[0];
            delete this.context.found;
          } else {
            // more that one possible target so present a list of the user to choose from
            this.context.clickcmd = this.context.clickcmd ?? this.context.firstword;
          }
        }
      }
      // last interacted with target will be the next commands 'it'
      if (this.context.actor === this.app.player.id) {
        this.app.player.it = this.context.target;
      }
    },
    // IF/THEN/ELSE handler
    if: async (rest) => {
      let match = rest.match(/^(.+?)\s+(equals|is|like|in|eq|ne|>||<|!=|>=|<=|=|==)\s+(.+?)\s+then\s+(.+)$/i);
      if (!match) return;
      const op1Raw = match[1].trim();
      const operator = match[2].toLowerCase();
      const op2Raw = match[3].trim();
      const actionsPart = match[4].trim();
      const val1 = await this.resolveValue(op1Raw);
      const val2 = await this.resolveValue(op2Raw);
      let conditionMet = false;
      if (['>', '<', '>=', '<='].includes(operator)) {
        const num1 = parseFloat(val1) || 0;
        const num2 = parseFloat(val2) || 0;
        if (operator === '>') conditionMet = num1 > num2;
        if (operator === '<') conditionMet = num1 < num2;
        if (operator === '>=') conditionMet = num1 >= num2;
        if (operator === '<=') conditionMet = num1 <= num2;
      } else if (operator === 'like') {
        const cleanVal2 = this.app.utils.trimQuotes(val2.toString());
        conditionMet = val1.toString().toLowerCase().includes(cleanVal2.toLowerCase());
      } else {
        const eq = (val1.toString() === val2.toString());
        conditionMet = (operator === 'ne' || operator === '!=') ? !eq : eq;
      }
      const elseIndex = actionsPart.indexOf(' else ');
      let thenSub, elseSub;
      if (elseIndex !== -1) {
        thenSub = actionsPart.substring(0, elseIndex).trim();
        elseSub = actionsPart.substring(elseIndex + 6).trim();
      } else {
        thenSub = actionsPart;
        elseSub = '';
      }
      if (conditionMet) {
        if (thenSub) await this.context.runSub(thenSub);
      } else {
        if (elseSub) await this.context.runSub(elseSub);
      }
    },
    // VAR handler
    var: async (rest) => {
      const cleanRest = rest.replace(/^var\s+/i, '');
      let match = cleanRest.match(/^(\$\w+)\s+(?:to|=)\s+(.+)$/i);
      if (!match) return;
      const varName = match[1].substring(1);
      const rawVal = match[2].trim();
      if (rawVal.startsWith('(') && rawVal.endsWith(')')) {
        const choices = rawVal.substring(1, rawVal.length - 1).split(',').map(s => s.trim());
        const selected = choices[this.context.random(choices.length)];
        this.context[varName] = selected;
      } else {
        this.context[varName] = await this.resolveValue(rawVal);
      }
    },
    // SET handler
    set: async (rest) => {
      let match = rest.match(/^(\$?\w+)\s*'s\s+(\w+)\s+(?:to|=)\s+(.+)$/i);
      if (!match) {
        match = rest.match(/^\$(\w+)\s+(?:to|=)\s+(.+)$/i);
        if (!match) return;
        const val = await this.resolveValue(match[2].trim());
        this.context[match[1]] = val;
        return;
      }
      const obj = await this.resolveObj(match[1].trim());
      if (!obj) return;
      await this.applyObjUpdates(obj, [[match[2].toLowerCase(), match[3].trim()]]);
    },
    // UPDATE handler
    update: async (rest) => {
      const match = rest.match(/^(.+?)\s*(to|=)\s*\"(.+)\"$/is);
      if (!match) return;
      const obj = await this.resolveObj(match[1].trim());
      if (!obj) return;
      const updates = [];
      for (const pair of match[3].split(',')) {
        const eqIdx = pair.indexOf('=');
        if (eqIdx === -1) continue;
        const prop = pair.substring(0, eqIdx).trim().toLowerCase();
        const value = pair.substring(eqIdx + 1).trim();
        updates.push([prop, value]);
      }
      await this.applyObjUpdates(obj, updates);
    },
    // CLEAR
    clear: async (rest) => {
      // match[1] = $var or chained expression, match[2] = params
      const match = rest.match(/^(.+)\s*,\s*(.+)$/i);
      if (!match) return;

      const obj = await this.resolveObj(match[1].trim());
      if (!obj) return;
      const oldObj = { ...obj };

      const params = match[2];
      // TODO: if params == 'xyz' we only clear those
      delete obj.host;
      delete obj.hosthow;
      delete obj.pose;
      // TODO: clear the x, y and z and maybe other positional things

      // Save the updated object
      await this.app.db.save(obj, oldObj);
    },
    // UNHOST pushed everythig that was hosted by this object, off.
    unhost: async (rest) => {
      const obj = await this.resolveObj(rest.trim());
      if (!obj) return;
      const hosted = await this.app.db.findInLoc(obj.id);
      if (!hosted) return;
      for (const subId of hosted) {
        const sub = await this.app.db.getById(subId);
        if (!sub) continue;
        const oldObj = { ...sub };
        sub.host = '';
        sub.hosthow = '';
        sub.pose = '';
        await this.app.db.save(sub, oldObj);
      }
    },
    // SAY handler
    // Supports:
    //   old: say 'think', "[$actor] thinks out loud";
    //   new: say think [$actor] thinks out loud;
    //   new: say think "[$actor] thinks out loud";
    say: async (rest) => {
      let message;
      // example rest = 'think',\"[$actor] .oO( $text )\"
      const match = rest.match(/^(.+?)[\s,]+(.+)$/i);
      if (!match) return;
      this.context.trigger = this.app.utils.trimQuotes(match[1]);
      message = match[2].trim();

      const template = this.app.utils.decodeString(message);
      this.context.cmd = 'read';
      this.context.msg = this.expandTemplate(template);
      this.context.msg = this.app.utils.trimQuotes(this.context.msg);
      delete this.context.to;
      await this.app.ui.addMessage(this.context);
    },
    // CALL - exec/perform/ executes the command as if the calling object had typed it and sendCommand()
    call: async(rest) => {
      // Step 1: Try matching 2 parameters (command + delay) 
      // e.g. "go north", 10 
      let match = rest.match(/^['"](.*)['"]\s*,\s*(.+)$/i); 
      if (match) { 
        this.context.newCmd = match[1]; 
        this.context.tickDelay = match[2].trim(); 
      } else { 
        // Step 2: Fallback to matching 1 parameter (command only) 
        // e.g. "create a cat" 
        match = rest.match(/^['"](.*)['"]$/i); 
        if (!match) return; // Invalid syntax / no match 
        const newCmd = await this.resolveValue(match[1].trim());
        this.context.newCmd = newCmd; 
        this.context.tickDelay = '0'; // Default to immediate execution 
      }
      // now send a new command with this actor
      await this.app.sendCommand({
        cmd: this.context.newCmd,
        actor: this.context.actor,
        loc: this.context.loc,
        saveHistory: false
      });

    },

    pause: async (rest) => {
      this.app.utils.sleep(+rest);
    },

    // MSG - advanced say where we can control the location and who gets to see the msg
    msg: async (rest) => {
      // params to extract: 
      // $loc,$actor,$target,$second,$action,$msg,$init_obj,$init_cmd

      // A global message everyone can here:
      // msg 0,$actor,0,0,"moves","You can hear [$actor] moving around"

      // The 'say' cowmand (see new relook above) in the old perl script would do this: 
      // &add_msg($loc,$actor,0,0,eval($1),$actor,$cmd_text,$niceness); # $action,$msg

      // The 'relook' cowmand (see new relook below) in the old perl script would do this: 
      // &add_msg($op1,$actor,0,0,'force',"force:look ".$op1,$actor,$cmd_text,$niceness);

      // whisper:
      // msg 0,$actor,$target,$second,'wispers',\"<i>( [$actor] whispers '$text' just to [$target] ) <\/i>\",$actor;

      if (!rest || !rest.trim()) return;

      // Parse comma-separated arguments respecting quoted strings
      const args = [];
      let current = '';
      let inQuote = false;
      let quoteChar = '';
      let escape = false;

      for (let i = 0; i < rest.length; i++) {
        const char = rest[i];
        if (escape) {
          current += char;
          escape = false;
        } else if (char === '\\') {
          current += char;
          escape = true;
        } else if (inQuote) {
          current += char;
          if (char === quoteChar) {
            inQuote = false;
          }
        } else if (char === '"' || char === "'") {
          inQuote = true;
          quoteChar = char;
          current += char;
        } else if (char === ',') {
          args.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      if (current.trim().length > 0 || args.length > 0) {
        args.push(current.trim());
      }

      let rawLoc, rawActor, rawTarget, rawSecond, rawAction, rawMsg, rawInitObj, rawInitCmd;

      if (args.length >= 6) {
        [rawLoc, rawActor, rawTarget, rawSecond, rawAction, rawMsg, rawInitObj, rawInitCmd] = args;
      } else if (args.length === 5) {
        [rawLoc, rawActor, rawTarget, rawSecond, rawMsg] = args;
        rawAction = 'msg';
      } else if (args.length === 2) {
        [rawAction, rawMsg] = args;
      } else if (args.length === 1) {
        rawMsg = args[0];
        rawAction = 'msg';
      } else {
        [rawLoc, rawActor, rawTarget, rawSecond, rawAction, rawMsg, rawInitObj, rawInitCmd] = args;
      }

      const loc = rawLoc !== undefined ? await this.resolveValue(rawLoc) : this.context.loc;
      const actor = rawActor !== undefined ? await this.resolveValue(rawActor) : this.context.actor;
      const target = rawTarget !== undefined ? await this.resolveValue(rawTarget) : this.context.target;
      const second = rawSecond !== undefined ? await this.resolveValue(rawSecond) : this.context.second;
      let action = rawAction !== undefined ? this.app.utils.trimQuotes((await this.resolveValue(rawAction)).trim()) : 'msg';

      let template = (rawMsg || '').trim();
      // Strip leading and trailing quotes / escaped quotes if present
      template = this.app.utils.trimQuotes(template);
      template = template.replace(/\\(["'])/g, '$1');
      template = template.replace(/\\\//g, '/');
      // Handle perl-style string concatenation if present (e.g. "force:look " . $op1)
      template = template.replace(/["']\s*\.\s*["']?/g, '');
      template = this.app.utils.decodeString(template);
      const expandedMsg = this.expandTemplate(template);

      // Handle 'force' / 'force:look' relook use
      if (action === 'force') {
        if (/^force:look/i.test(expandedMsg)) {
          let lookLoc = (loc && loc !== '0' && loc !== 0) ? loc : this.context.loc;
          const forceMatch = expandedMsg.match(/^force:look\s*(.*)$/i);
          if (forceMatch && forceMatch[1].trim()) {
            const parsedLoc = await this.resolveValue(forceMatch[1].trim().split(',')[0]);
            if (parsedLoc) lookLoc = parsedLoc;
          }
          await this.statementList.relook(lookLoc || this.context.loc);
          return;
        } else if (/^force:examine/i.test(expandedMsg)) {
          await this.statementList.examine(this.context.target);

        }


      }

      this.context.trigger = action || 'msg';
      this.context.action = action || 'msg';
      this.context.msg = expandedMsg;

      if (loc !== undefined && loc !== '') {
        this.context.loc = loc;
      }
      if (actor && actor !== '0' && actor !== 0) {
        this.context.actor = actor;
      }
      if (target && target !== '0' && target !== 0) {
        this.context.target = target;
        this.context.to = target;
      }
      if (second && second !== '0' && second !== 0) {
        this.context.second = second;
      }
      if (rawInitObj) {
        this.context.init_obj = await this.resolveValue(rawInitObj);
      }
      if (rawInitCmd) {
        this.context.init_cmd = await this.resolveValue(rawInitCmd);
      }
      // blank, zero or all loc means its to all
      if (['','0','all'].includes(this.context.loc)) {
        this.context.to = 'all';
      }

      await this.app.ui.addMessage(this.context);
    },
    // NEW
    new: async (rest) => {
      const parsed = this.parseObj(await this.resolveValue(rest.trim()));

      const loc = this.context.loc;
      const obj = { loc, ...parsed };
      obj.id = this.app.id.new();
      obj.creator = this.context.actor;
      obj.owner = this.context.actor;
      obj.color = 'white';
      await this.app.db.save(obj);
      await this.app.db.saveToDisk();
      this.context.target = obj.id;
      this.context.it = obj.id;
      this.context.new_id = obj.id;
      // last interacted with target will be the next commands 'it'
      if (this.context.actor === this.app.player.id) {
        this.app.player.it = this.context.target;
      }
    },
    // COPY
    copy: async (rest) => {
      const orig = await this.app.db.getById(await this.resolveValue(rest.trim()));
      if (!orig) return;
      const obj = { ...orig };
      obj.id = this.app.id.new();
      this.context.new_id = obj.id;
      obj.creator = this.context.actor;
      obj.owner = this.context.actor;
      await this.app.db.save(obj);
    },
    // FOREACH foreach 'in $actor do checkmail';
    // loop through all objects in the target and perform the block using $for_id for each found
    foreach: async (rest) => {
      const match = rest.match(/^\s*in\s+(\S+)\s+do\s+(.+)$/s);
      if (!match) return;
      const [_, thisloc, block] = match;
      const loc = await this.resolveValue(thisloc);
      const found = await this.app.db.findInLoc(loc);
      if (found) {
        for(const id of found) {
          this.context.for_id = id;
          await this.context.runSub(block);
        }
      }
    },
    // RUNSUB
    runsub: async (rest) => {
      if (!rest.includes('/')) {
        await this.context.runSub(rest);
        return;
      }
      // random chance ro run eg: 'sayit/3' has a 1 in 3 chance of 'sayit' being run.
      const [subName, divisor] = rest.split('/');
      if (this.context.random(parseInt(divisor)) === 0) {
        await this.context.runSub(subName);
      }
    },
    // RELOOK
    relook: async (rest) => {
      const loc = await this.resolveValue(rest.trim());
      if (this.app.player.loc !== loc) return;
      this.context.loc = loc;
      this.context.to = 'loc';
      const lm = new LookManager(this.app);
      const data = await lm.look({ ...this.context });
      await this.app.ui.addMessage(data);
    },
    // LIST
    list: async (rest) => {
      const loc = await this.resolveValue(rest.trim());
      this.context.loc = loc;
      this.context.to = this.context.actor;
      const lm = new LookManager(this.app);
      const data = await lm.list({ ...this.context });
      await this.app.ui.addMessage(data);
    },
    // COLORPICKER
    colorpicker: async (rest) => {
      // this.context.clickcmd = this.context.cmd.replace(this.context.ntarget, '{id}');
      this.context.to = this.context.actor;
      if (this.context.ntarget === 'it') {
        this.context.target = this.app.player.it;
      }
      const lm = new LookManager(this.app);
      const data = await lm.colorpicker({ ...this.context });
      await this.app.ui.addMessage(data);
    },
    // ABOUT
    about: async (rest) => {
      if (this.context.actor !== this.app.player.id) return;
      const lm = new LookManager(this.app);
      const data = await lm.about({ ...this.context });
      this.context.to = this.context.actor;
      await this.app.ui.addMessage(data);
    },
    // EXAMINE
    examine: async (rest) => {
      if (this.context.actor !== this.app.player.id) return;
      const obj = await this.resolveValue(rest.trim());
      if (!obj) {
        // console.log(`${this.app.name} examine '${rest}' failed to resolve obj`);
        return;
      }
      this.context.target = obj;
      this.context.to = this.context.actor;
      const lm = new LookManager(this.app);
      const data = await lm.examine({ ...this.context });
      await this.app.ui.addMessage(data);
    },
    // READ
    read: async (rest) => {
      if (this.context.actor !== this.app.player.id) return;
      const objId = await this.resolveValue(rest.trim());
      if (!objId) return;
      this.context.target = objId;
      this.context.to = this.context.actor;
      const lm = new LookManager(this.app);
      const data = await lm.read({ ...this.context });
      await this.app.ui.addMessage(data);
    },    
    // CODE
    code: async (rest) => {
      if (this.context.actor !== this.app.player.id) {
        this.context.end = true;
        return;
      }
      const obj = await this.resolveValue(rest.trim());
      if (!obj) {
        this.context.end = true;
        return;
      }
      this.context.target = obj;
      this.context.to = this.context.actor;
      const lm = new LookManager(this.app);
      const data = await lm.code({ ...this.context });
      if (!data) {
        await this.app.ui.addMessage({loc: this.context.loc, to: this.context.actor, msg: 'You dont have permissions for that'});
        // end the commands in this context
        this.context.end = true;
        return;
      }
      await this.app.ui.addMessage(data);
    },
    // EDIT
    edit: async (rest) => {
      if (this.context.actor !== this.app.player.id) {
        this.context.end = true;
        return;
      }
      const obj = await this.resolveValue(rest.trim());
      if (!obj) {
        this.context.end = true;
        return;
      }
      this.context.target = obj;
      this.context.to = this.context.actor;
      const lm = new LookManager(this.app);
      const data = await lm.edit({ ...this.context });
      if (!data) {
        await this.app.ui.addMessage({loc: this.context.loc, to: this.context.actor, msg: 'You dont have permissions for that'});
        // end the commands in this context
        this.context.end = true;
        return;
      }
      await this.app.ui.addMessage(data);
    },
    find: async (rest) => {
      // Syntax: find $loc, <name|random [filters]>
      // SQL variant (find where ...) is parsed but not yet implemented
      if (/^where\s+/i.test(rest)) return; // SQL – not yet implemented

      const commaIdx = rest.indexOf(',');
      
      // just 'find elephant' should return all IDs of all class or name = 'elephant'
      if (commaIdx === -1) {
        const name = await this.resolveValue(rest.trim());
        this.context.found = await this.app.db.findByName(name) ?? [];
        return;
      }

      const locToken = rest.substring(0, commaIdx).trim();
      const criteria = rest.substring(commaIdx + 1).trim();
      const loc = await this.resolveValue(locToken);

      this.context.found_id = 0;
      this.context.found_count = 0;
      this.context.get_player = '';

      if (/^random\b/i.test(criteria)) {
        // --- random [filters] ---
        const filterStr = criteria.replace(/^random\s*/i, '').toLowerCase();
        const notMe     = /\bnot me\b/.test(filterStr);
        const onlyPlayer  = /\bplayer?\b/.test(filterStr) && !/\bnot players?\b/.test(filterStr);
        const noPlayer    = /\bnot player?\b/.test(filterStr);
        const onlyDoor    = /\bdoorway\b/.test(filterStr) && !/\bnot doorway\b/.test(filterStr);
        const noDoor      = /\bnot doorway\b/.test(filterStr);
        const onlyLocked  = /\blocked\b/.test(filterStr) && !/\bnot locked\b/.test(filterStr);
        const noLocked    = /\bnot locked\b/.test(filterStr);
        const onlyEdited  = /\bedited\b/.test(filterStr) && !/\bnot edited\b/.test(filterStr);
        const noEdited    = /\bnot edited\b/.test(filterStr);

        const ids = await this.app.db.findInLoc(loc);
        if (!ids || ids.length === 0) return;

        const matches = [];
        for (const id of ids) {
          const obj = await this.app.db.getById(id);
          if (!obj) continue;
          if (notMe && id === this.context.actor) continue;
          if (onlyPlayer && obj.class !== 'player') continue;
          if (noPlayer && obj.class === 'player') continue;
          if (onlyDoor && !obj.link) continue;
          if (noDoor && obj.link) continue;
          if (onlyLocked && obj.locked) continue;
          if (noLocked && !obj.locked) continue;
          if (onlyEdited && !obj.info) continue;
          if (noEdited && obj.info) continue;
          matches.push(id);
        }

        this.context.found_count = matches.length;
        if (matches.length === 0) return;

        const picked = matches[this.context.random(matches.length)];
        this.context.found_id = picked;
        const pickedObj = await this.app.db.getById(picked);
        if (pickedObj?.class === 'player') this.context.get_player = pickedObj.class;

      } else {
        // --- exact name match eg: find $loc, cat  or  find $loc, player called wolis ---
        const parsed = this.parseObj(criteria);
        const searchName = parsed.name || parsed.class;
        const candidates = await this.app.db.findByNameInLoc(searchName, loc, true);
        if (!candidates || candidates.length === 0) return;

        this.context.found_count = candidates.length;
        this.context.found_id = candidates[0];
        const foundObj = await this.app.db.getById(candidates[0]);
        if (foundObj?.class === 'player') this.context.get_player = foundObj.class;
      }
    },

    // GO
    go: async (rest) => {
      // remove any previous triggers so we dont re-rtigger the same command
      delete this.context.trigger;
      delete this.context.to;
      
      // change the actors location to tne doorway
      this.context.target = await this.resolveValue(rest.trim());
      if (!this.context.target) {
        this.context.msg = `[${this.context.actor}] tried to go somewhere but failed`;
        await this.app.ui.addMessage(this.context);
        return;
      }

      const target = await this.app.db.getById(this.context.target);
      const obj = await this.app.db.getById(this.context.actor);
      const oldObj = { ...obj };

      if (!target.link) {
        this.context.msg = `[${this.context.actor}] discovers [${this.context.target}] is not a doorway`;
        await this.app.ui.addMessage(this.context);        
       // console.log(`${this.app.name} target=(${this.context.target}) cant find: $target's link: ${target.link}`)
        return;
      }

      const moves = {away: 'leaves via', arrives: 'arrives via'};
      if (obj.movehow) {
        moves.away = `${obj.movehow} away via`;
        moves.arrives = `${obj.movehow} in via`;
      }
      
      // build a message saying the actor left via the target and tell everyone there to relook
      this.context.msg = `[${this.context.actor}] ${moves.away} [${this.context.target}]`;
      this.context.trigger = 'leaves';
      await this.app.ui.addMessage(this.context);

      // move actor into new location
      const link = await this.app.db.getById(target.link);
      obj.loc = link.loc;
      // increment the steps this object has made (moving from one location to another - excluding teleportation)
      obj.steps = obj.steps ? obj.steps + 1 : 1;
      await this.app.db.save(obj, oldObj);
      if (this.app.player.id === obj.id) {
        this.app.player.loc = obj.loc;
        this.app.player.save();
      }

      // tell old location to relook now actor has gone
      const lm = new LookManager(this.app);
      let data = await lm.look({ ...this.context });
      await this.app.ui.addMessage(data);

      // build a message saying the actor arrived in the new location via the target's link and tell everyone there to relook
      this.context.loc = obj.loc;
      this.context.msg = `[${this.context.actor}] ${moves.arrives} [${link.id}]`;
      this.context.trigger = 'arrives';
      await this.app.ui.addMessage(this.context);
      data = await lm .look({ ...this.context });
      await this.app.ui.addMessage(data);

    },
    // DELETE
    delete: async (rest) => {
      let targetName = rest.trim();
      let match = targetName.match(/(.+)\s+,\s+(.+)/i);
      let mode = 'silent';
      if (match) {
        targetName = match[1];
        mode = match[2];
      }
      this.context.target = await this.resolveValue(targetName);
      if (!this.context.target) {
        this.context.msg = `[${this.context.actor}] tried to delete something that was not there`;
        await this.app.ui.addMessage(this.context);
        return;
      }
      
      const target = await this.app.db.getById(this.context.target);
      if (!target) {
        this.context.msg = `[${this.context.actor}] tried to delete something that was not there`;
        await this.app.ui.addMessage(this.context);
        return;
      }

      if (mode !== 'silent') {
        // send msg showing it was deleted so we can expand its id
        this.context.msg = `[${this.context.actor}] deleted [${target.id}]`;
        await this.app.ui.addMessage(this.context);
      }

      // then delete it and trigger a relook
      await this.app.db.remove(target.id);
      const lm = new LookManager(this.app);
      const data = await lm.look({ ...this.context });
      await this.app.ui.addMessage(data);

      if (this.app.player.id === target.id) {
        this.app.stopTickTimers();
        const result = await this.app.io.fetchJson('server', {unpid: target.id});
        if (result.players) {
          this.app.updateActivePlayers(result.players);
        }
        console.log(`${this.app.name} unpid. activePlayers `, this.app.activePlayers);
        await this.app.player.logoff();
        await this.app.db.saveToDisk();
      }     

    },
    // POINT use the Hint class to show a pointer and optional text
    point: async (rest) => {
      this.app.hint.pointAt(this.context.target, this.context.text);
    },

    // loads the obj.info from the sub-object
    load: async (rest) => {
      const obj = await this.app.db.findFirstInLoc(rest, this.context.actor);
      if (!obj) return;
      if (!obj.info) return;
      this.context.list = obj.info.split("\n");
      this.context.listpointer = 0;
      this.context.listitem = this.context.list[this.context.listpointer];
    },

    save: async (rest) => {
      // parse target;
      let obj = await this.app.db.findFirstInLoc(rest, this.context.actor);
      if (!obj) {
        // make the object
        obj = {
          id: this.app.id.new(),
          class: rest,
          qty: 1,
          loc: this.context.actor,
          creator: this.context.actor,
          owner: this.context.actor,
          color: 'slategrey',
          info: this.context.list ? this.context.list.join("\n") : '',
        };
        await this.app.db.save(obj);
        return;
      }
      const oldObj = { ...obj };
      obj.info = this.context.list ? this.context.list.join("\n") : '';
      await this.app.db.save(obj, oldObj);
    },

    loop: async (rest) => {
      // zero based array
      if (this.app.utils.isNumber(rest)) {
        this.context.listpointer = +rest;
      } else if (rest === 'random') {
        // use context.random to get the random item from the list
        this.context.listpointer = this.context.random(this.context.list.length);
        this.context.listitem = this.context.list[this.context.listpointer];
      } else if (rest.startsWith('incr')) {
        this.context.listpointer++;
        if (this.context.listpointer >= this.context.list.length) {
          this.context.listpointer = 0;
        }
      } else if (rest.startsWith('paste')) {
        const newline = await this.resolveValue(rest.replace(/^paste\s+/, ''));
        if (!this.context.list) this.context.list = [];
        this.context.list.push(newline);
        this.context.listpointer = this.context.list.length - 1;
      } else if (rest === 'shift'){
        this.context.listitem = this.context.list.shift();
        this.context.listpointer = 0;
        return;
      } else if (rest.startsWith('cut')) {
        const phrase = await this.resolveValue(rest.replace(/^cut\s+/, ''));
        const newlist = [];
        this.context.listpointer = 0;
        for(const item of this.context.list) {
          if (item.includes(phrase)) continue;
          newlist.push(item);
        }
        this.context.list = newlist;
      } else if (rest.startsWith('call') || rest.startsWith('exec')) {
        const triggeredBy = this.context.originActor || this.context.triggerby || this.context.actor;
        if (triggeredBy !== this.app.player.id) return;
        const items = [...(this.context.list || [])];
        const wasIdle = !this.app.player.cmdTimer && this.app.player.cmdStack.length === 0;
        let pendingPause = 0;
        for (const line of items) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const pauseMs = this.app.player.parsePause(trimmed);
          if (pauseMs !== null) {
            pendingPause = pauseMs;
          } else {
            const itemDelay = pendingPause;
            pendingPause = 0;
            this.app.player.cmdStack.push({
              delay: itemDelay,
              fn: async () => {
                await this.app.sendCommand({
                  cmd: trimmed,
                  actor: this.context.actor,
                  loc: this.context.loc,
                  saveHistory: false
                });
              }
            });
          }
        }
        if (wasIdle && this.app.player.cmdStack.length > 0) {
          await this.app.player.runNextCmd();
        }
      } else if (rest.startsWith('runsub')) {
        const triggeredBy = this.context.originActor || this.context.triggerby || this.context.actor;
        if (triggeredBy !== this.app.player.id) return;
        const block = rest.replace(/^runsub\s+/, '');
        const items = [...(this.context.list || [])];
        const wasIdle = !this.app.player.cmdTimer && this.app.player.cmdStack.length === 0;
        let pendingPause = 0;
        for (const line of items) {
          const pauseMs = this.app.player.parsePause(line.trim());
          if (pauseMs !== null) {
            pendingPause = pauseMs;
          } else {
            const currentLine = line;
            const itemDelay = pendingPause;
            pendingPause = 2000;
            this.app.player.cmdStack.push({
              delay: itemDelay,
              fn: async () => {
                this.context.listitem = currentLine;
                await this.context.runSub(block);
              }
            });
          }
        }
        if (wasIdle && this.app.player.cmdStack.length > 0) {
          await this.app.player.runNextCmd();
        }
      }
      this.context.listitem = this.context.list[this.context.listpointer];
    },

    // FLUSH
    flush: () => {
      this.app.db.flush();
    },

    rem: () => {
      // do nothing
    },

    // HIBERNATE
    hibernate: async (rest) => {
      // we may want to hibernate other things but by default we 'hibernate players'
      await this.app.hideInactivePlayers();
    },

    // RESAVE
    resave: async () => {
      const count = await this.app.db.resaveAll();
      console.log(`Resaved ${count} objects.`);
    },

  };
  /**
   * Resolve a value: literal, $var, or $actor's loc's host's loc chain
   */
  async resolveValue(token) {
    let t = token.trim();
    if ((t.startsWith('"') && t.endsWith('"')) ||
      (t.startsWith("'") && t.endsWith("'"))) {
      if (t.includes('$')) {
        t = t.replace(/[$"']/g, '');
        return this.context[t];
      } else {
        return this.app.utils.decodeString(t.slice(1, -1));
      }
    }
    if (!t.startsWith('$')) return this.app.utils.decodeString(t);

    const parts = t.split("'s ");
    const varName = parts[0].substring(1);
    let value = this.context[varName] ?? '';

    // a voyage of discover, get the object, read its value.. get that object etc..
    // I dont think there is a sensible way of pre-loading these.
    for (let i = 1; i < parts.length; i++) {
      const obj = await this.app.db.getById(value);
      if (!obj) return '';
      value = obj[parts[i]] ?? '';
    }

    return value;
  }

  /**
   * Returns true if the actor is an admin of any sort
   * @return {bolean}
   */
  async isAdmin() {
    const actor = await this.app.db.getById(this.context.actor);
    return actor?.admin == 1;
  }

  /**
   * YOU ARE HERE
   * TODO: Tester1 is able to edit an object locked by Wolis.. why? is it thinking Tester1 is an admin?
   * Apply one or more [prop, rawValue] updates to an object, checking locks and saving once.
   * @param {object} obj
   * @param {Array<[string, string]>} updates
   */
  async applyObjUpdates(obj, updates) {

    const isAdmin = await this.isAdmin();
    // if a property we are trying to set is admin, then check this.context.actor is an admin

    const isLocked = (obj.lock != null && obj.lock !== '' && obj.owner !== this.context.actor);
    
    // dont set anything if its locked (owner is not actor) but admins ignore this
    if (isLocked && !isAdmin) {
      // if this is not the owner or the trigegring obj is not the owner then fail
      if (![obj.owner, obj.id].includes(this.context.triggerby)) {
        this.context.msg = `Opps... ${obj.longname} is locked.`;
        this.app.ui.addMessage(this.context);
        // end the commands in this context
        this.context.end = true;
        return;
      }
    }

    const oldObj = { ...obj };
    for (const [prop, rawValue] of updates) {
      // only admins can set an object's admin value
      if (prop === 'admin' && !isAdmin) continue;
      let value = this.app.utils.decodeString(rawValue);
      if (!['code', 'info'].includes(prop) || rawValue.startsWith('$')) {
        value = await this.resolveValue(value);
      } else {
        value = this.app.utils.trimQuotes(value);
        value = this.app.utils.trimTrailingBlanks(value);
      }
      // TODO: need a nicer way of doing this
      // maybe things like date and time are defined here
      // map a word to a function
      // magic words
      if (prop === 'color' && (value === 'random' || value === 'randomcolor')) {
        value = this.context.randomColor();
      }

      this.app.db.setObjValue(obj, prop, value);
      if (this.app.player.id == obj.id && prop === 'loc') {
        this.app.player.loc = obj.loc;
        this.app.player.save();
      }
    }
    obj.updater = this.context.actor;
    await this.app.db.save(obj, oldObj);
  }

  /**
   * Resolve a $var or chained expression (e.g. $target's link's host) to an object.
   * Returns the object, or null if the ID can't be resolved.
   * @param {string} token  - e.g. '$target' or "$target's link's host" or an id eg '_wol' or '_2'
   * @returns {object|null}
   */
  async resolveObj(token) {
    if (!token.startsWith('_')) {
      token = await this.resolveValue(token);
    }
    return await this.app.db.getById(token);
  }

  // Quantity word lookups from Perl ($qty_list)
  qtyList(word) {
    const list = this.app.ui.qtyNames();
    return list[word] ?? 1;
  };

  // Converts text quantities ("some", "many") to numbers
  convQty(qtyStr) {
    if (!qtyStr) return 0;
    const lower = qtyStr.toLowerCase();
    if (!isNaN(lower) && parseInt(lower, 10) > 0) {
      return parseInt(lower, 10);
    }
    return this.qtyList(lower) !== undefined ? this.qtyList(lower) : 0;
  }

  // Sanitises class/name by removing illegal characters
  sanitiseName(str) {
    if (!str) return '';
    return str.replace(/[^a-z0-9 ]+/gi, '').trim();
  }

  // Cleans up material strings, replacing spaces with delimiters
  cleanMaterial(matStr) {
    if (!matStr) return '';
    let ret = matStr.replace(/\s+(of|and|for|to|as|at|in|on)\s+/gi, ' ');
    ret = ret.replace(/[-|_?."'>\\<]/g, ' ');
    ret = ret.replace(/\s+/g, ' ').trim();
    if (!ret) return '';
    return `_${ret.replace(/\s+/g, '*|*')}*`;
  }

  parseObj(inputObj) {
    let thisObj = (inputObj || '').replace(/"/g, ''); // Remove quotes
    const obj = { class: '', qty: 1, worth: 1, gender: 'it' };
    // -------------------------------------------------------------------------
    // Step 1: Check for "made of" with trailing description
    // e.g., "a cup made of gold for drinking"
    // -------------------------------------------------------------------------
    let match = thisObj.match(/(.+) (made of) (\w+) (.+)/i);
    if (match) {
      thisObj = match[1];
      obj.extra = this.sanitiseName(`${match[2]} ${match[3]} ${match[4]}`);
      // TODO: material is match[3] = gold
    } else {
      // Step 2: Check for simple "made of"
      // e.g., "a cup made of gold"
      match = thisObj.match(/(.+) (made of) (\w+)/i);
      if (match) {
        thisObj = match[1];
        obj.extra = this.sanitiseName(`${match[2]} ${match[3]}`);
      }
    }
    // -------------------------------------------------------------------------
    // Step 3: Extract extra joining descriptions
    // (for, which, to, by, who, covered, decorated, adorned, looking)
    // e.g., "book for coding" -> extra = "for coding"
    // -------------------------------------------------------------------------
    match = thisObj.match(/(.+?) (for|which|that|to|by|who|covered|decorated|adorned|looking|designed) (.+)/i);
    if (match) {
      thisObj = match[1];
      obj.extra = this.sanitiseName(`${match[2]} ${match[3]}`);
    }
    // -------------------------------------------------------------------------
    // Step 4: Extract worth / pennies
    // e.g., "a leaf worth 5 pennies"
    // -------------------------------------------------------------------------
    match = thisObj.match(/(.+) (worth) (\d+)( penn.+|)/i);
    if (match) {
      thisObj = match[1];
      obj.worth = parseInt(match[3], 10);
    }
    // -------------------------------------------------------------------------
    // Step 5: Extract quantity
    // e.g., "53 mice" -> qty = "53", rest = "mice"
    // -------------------------------------------------------------------------
    // first look for words 'some' 'three' and convert to numbers..
    for (const [str, num] of Object.entries(this.app.ui.qtyNames())) {
      if (thisObj.startsWith(str + ' ')) {
        obj.qty = num;
        this.qtyStr = str;
        thisObj = thisObj.substring(str.length + 1);
        break;
      }
    }
    
    // then look for numbers and strip them off thisObj string
    match = thisObj.match(/(\d+) (.+)/);
    if (match) {
      obj.qty = match[1];
      thisObj = match[2];
    }

    // finally convert qty into qtyText
    this.app.db.setQty(obj);

    // -------------------------------------------------------------------------
    // Step 8: Extract joining words "called" or "named"
    // e.g., "player called bob" / "cat named fred" -> name = "bob"/"fred"
    // -------------------------------------------------------------------------
    match = thisObj.match(/(.+) called (\w+)/i) || thisObj.match(/(.+) named (\w+)/i);
    if (match) {
      thisObj = match[1];
      obj.name = match[2];
    }
    const colors = this.app.ui.colorNames();
    const sizes = this.app.ui.sizeNames();
    const words = thisObj.split(/\s+/);
    for (let word of words) {
      word = word.toLowerCase();
      if (colors.includes(word)) {
        obj.color = word;
      } else if (sizes.includes(word)) {
        obj.size = word;
      } else {
        obj.class += `${word} `;
      }
    }
    obj.class = this.sanitiseName(obj.class);
    return obj;
  }


  /**
   * Replaces $varName tokens in a template string with their values from context.
   * e.g. "[$actor] .oO( $text )" -> "[wol] .oO( hello )"
   * @param {string} template
   * @returns {string}
   */
  expandTemplate(template) {
    return template.replace(/\$(\w+)/g, (match, varName) => {
      const val = this.context[varName];
      return val !== undefined ? val : '';
    });
  }

}