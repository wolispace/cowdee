export class DB {

  memory = {};
  dirty = {};
  interval = 5_000;
  wordKeys = ['name', 'trigger', 'material', 'materials'];
  arrayProps = ['material']; // which properties of an object are saved as arrays
  namedObjects = ['player', 'command']; // which objects are named and not pluralized
  reactions = 0; // reset this after each user entered command??
  maxReactions = 5;

  constructor(app) {
    this.app = app;
    this.buildPlurals();
  }

  /**
   * Returns the obj of this type found matching the key
   * eg: db.get('id', 'wol') or db.get('name','Wolis')
   * @param {string} type eg 'id' or 'name'
   * @param {string} key 
   * @returns {object}
   */
  async get(type, key) {
    const prefix = this.prefix(type, key);
    // only name is lowercased so we can find things like name in mixed case
    // id, code, and info are all keyed by object ID which preserves case
    if (this.wordKeys.includes(type)) key = key.toLowerCase();
    if (!this.memory[type]) this.memory[type] = {};
    if (!this.memory[type][prefix]) {
      // console.log(`${this.app.name} - had to load ${type}${prefix} from disk for key ${key}`);
      const data = await this.app.io.loadJson(this.makeFileName(type, prefix));
      if (data) {
        this.memory[type][prefix] = data;
      }
    }
    return this.memory[type][prefix][key];
  }

  /**
   * Loads from disk any missing data from the array of keys for this type eg 'id', ['_wol', '_bob', '_jan']
   * @param {string} type 
   * @param {array} keys
   * @returns null 
   */
  async preLoad(type, keys) {
    const files = [];
    for (const key of keys) {
      // only wordKeys are lowercased so we can find things like name in mixed case
      // id, code, and info are all keyed by object ID which preserves case
      const lookup = this.wordKeys.includes(type) ? key.toLowerCase() : key;
      const prefix = this.prefix(type, lookup);
      if (!this.memory[type]?.[prefix]) {
        files.push(this.makeFileName(type, prefix));
      }
    }
    if (files.length > 0) {
      // bundle the files and make one request, handling all results in one go
      const fileMap = await this.app.io.loadFiles(files);
      for (const [filename, items] of Object.entries(fileMap)) {
        const prefix = filename.slice(-2); // filename.slice(0, filename.length - 2); // remove the last two chars to get the prefix
        // console.log(`${this.app.name} - preLoad ${type}${prefix} from disk`);
        if (!this.memory[type]) this.memory[type] = {};
        this.memory[type][prefix] = items;
      }
    }
  }

  /**
 * Returns the whole object from a chunked file
 * @param {string} id 
 * @returns {object}
 */
  async getById(id) {
    return await this.get('id', id);
  }


  /**
   * Returns an array of IDs with the required word eg: "cat" returns ["AB", "Ax" ...]
   * @param {string} word 
   * @returns {set} of IDs with this name
   */
  async findByName(word) {
    let name = word.replace(/\b(the|an|a|of|for|with|named|called)\b/gi, '').trim().toLocaleLowerCase().replace(/\s+/g, ' ');

    const words = name.split(' ');
    let candidates;
    if (words.length === 1) {
      candidates = await this.get('name', name);
    } else {
      // get IDs for each word, intersect so ALL words must match the same ID
      const sets = await Promise.all(
        words.map(w => this.get('name', w)
        ));
      if (sets.some(set => !set || set.length === 0)) return undefined; // any word unmatched = no result
      candidates = sets.reduce(
        (acc, ids) => acc.filter(id => ids.includes(id)
        ));
    }

    if (!candidates) {
      name = this.guessSingular(name);
      candidates = await this.get('name', name);
    }
    return candidates;
  }

  /**
   * Returns IDs of all objects whose name starts with the given prefix string.
   * Use this for autocomplete/partial input — NOT for command lookup (to avoid 'go' matching 'goto').
   * @param {string} prefix
   * @returns {array} of IDs
   */
  async findByNamePrefix(prefix) {
    const shardKey = '_' + prefix[0].toUpperCase();
    if (!this.memory.name) this.memory.name = {};
    if (!this.memory.name[shardKey]) {
      this.memory.name[shardKey] = await this.app.io.loadJson(this.makeFileName('name', shardKey));
    }
    const results = [];
    for (const [word, ids] of Object.entries(this.memory.name[shardKey] ?? {})) {
      if (word.startsWith(prefix.toLowerCase())) results.push(...ids);
    }
    return results;
  }


  /**
  * Return the obj of the player matching the name
  * @param {object} data with data.username
  * @returns {object}
  */
  async findPlayer(data) {
    const candidates = await this.findByName(data.playername, true);
    if (!candidates) return undefined;
    // check all candidates to ensure they are class='player'
    for (const id of candidates) {
      const obj = await this.getById(id);
      if (obj?.class == 'player') {
        // first player with matching name..
        return obj;
      }
    }
  }

  /**
 * Finds all objects matching the name in the location or all
 * @param {string} name
 * @param {string} loc
 * @returns {string} the ID of the found object
 */
  async findByNameInLoc(name, loc) {
    let candidates = await this.findByName(name);
    if (!candidates || candidates.length < 1) return undefined;
    if (loc == 'all') {
      return candidates;
    }
    const found = [];
    const inLoc = await this.findInLoc(loc);
    if (!inLoc) return undefined;
    for (const key of inLoc) {
      if (candidates.includes(key)) {
        found.push(key);
      }
    }
    return found;
  }


  /**
 * Returns an array of object IDs in the location
 * @param {string} key 
 * @returns {array}
 */
  async findInLoc(key) {
    return await this.get('loc', key);
  }

  /**
 * Retruns the code for the object.id passed in
 * Plus all of its .materials code
 * @param {id} id 
 * @returns {string}
 */
  async getCode(id, includeMaterials = true) {
    const obj = await this.getById(id);
    if (!obj) return '';
    const objCode = await this.getObjCode(id);
    if (!includeMaterials) return objCode;
    const matCode = await this.getMaterialCode(obj);
    return `${objCode}\n${matCode}`;
  };

  /**
* Retruns just the code for the object id passed in
* @param {string} id  
* @returns {string}
*/
  async getObjCode(id) {
    const obj = await this.get('code', id);
    if (!obj) return '';
    const decompressed = obj?.code ? this.app.io.decompress(obj.code) : '';
    const raw = (typeof decompressed === 'string' ? decompressed : '').replaceAll('\\n', '\n');
    return this.app.utils.decodeString(raw);
  };

  /**
   * Returns the combined code from all material definition objects matching obj.material.
   * Looks up objects with class='material' and name matching each material word,
   * then stitches their code together so the calling object inherits tick/trigger behaviour.
   * @param {object} obj - object that may have a .material property (string or array)
   * @returns {string}
   */
  async getMaterialCode(obj) {
    let code = '';
    if (!obj.material) return code;

    const words = Array.isArray(obj.material) ? obj.material : obj.material.split(' ');

    for (const word of words) {
      // Find objects whose name includes this material word
      const candidates = await this.get('name', word.toLowerCase()) ?? [];
      // TODO check material_x.json to see if this is a material without laoding the whole object
      const materials = await this.get('material', word.toLowerCase()) ?? [];

      for (const id of candidates) {
        if (materials.includes(id)) {
          const matCode = await this.getObjCode(id);
          if (matCode) code += matCode;
        }
      }
    }
    // console.log(`${this.app.name} >>>>> getMaterialCode`, obj.class, obj.material, 'code', code);
    return code;
  }

  /**
   * Retruns the info for the object.id passed in
   * for consistancy, even tho its just a string, its stored in an array with one element
   * @param {id} id 
   * @returns {string}
   */
  async getInfo(id) {
    const objInfo = await this.get('info', id);
    if (!objInfo) return '';
    const decompressed = this.app.io.decompress(objInfo);
    const raw = (typeof decompressed === 'string' ? decompressed : '').replaceAll("\\n", "\n");
    return this.app.utils.decodeString(raw);
  };

  /**
   * Returns the pw hash 
   * @param {string} id 
   * @returns {string}
   */
  async getPw(id) {
    return await this.get('pw', id);
  }

  /**
   * Returns the first object matching this name
   * @param {string} name 
   * @returns {object}
   */
  async getObjByName(name) {
    const objIds = await this.app.db.findByName(name);
    if (objIds) {
      return await this.app.db.getById(objIds[0]);
    }
  }

  /**
   * Find the first named command (look in player then location then globaly so long as its a command)
   * "find" means look for it somewhere, where as "get" means we know it so get it.
   * @param {string|object} firstword 
   * @param {object} [context] 
   * @returns {string} return the code from the bext match object
   */
  async findCommand(context) {
    const ids = await this.findByName(context.firstword, true);

    if (!ids || ids.length < 1) return '';
    if (ids.length === 1) {
      const [id] = ids;
      return await this.getCode(id);
    }
    for (const id of ids) {
      const obj = await this.getById(id);
      if (!obj) continue;
      if (obj.loc === context.actor) {
        return await this.getCode(id);
      }
      if (obj.loc === context.loc) {
        return await this.getCode(id);
      }
      if (obj.class === 'command') {
        return await this.getCode(id);
      }
    }
    return '';
  };


  /**
   * Runs code from a context with a trigger
   * @param {object} context 
   * @returns 
   */
  async findTrigger_OLD(context) {
    // console.log(`${this.app.name} findTrigger()`, context);
    if (!context) return;
    if (!context.trigger) return;
    // console.log(`${this.app.name} findTrigger() context=`, context);
    // found is an object keyed by object ID eg { '_cup': 'blockName' }
    const found = await this.get('trigger', context.trigger);
    if (!found || Object.keys(found).length < 1) return;
    // loop through these to see if they are in the context.loc
    const candidates = await this.findInLoc(context.loc);
    if (!candidates || candidates.length < 1) return;
    // collect {id, block} pairs where both triggered AND in location
    const triggerable = [];
    for (const id of candidates) {
      if (found[id] !== undefined) {
        triggerable.push({ id, block: found[id] });
      }
    }

    if (triggerable.length < 1) return;

    // dont do infinate reactions
    if (context.reactions++ >= this.maxReactions) return;

    for (const { id, block } of triggerable) {
      // prepare the context for this execution
      context.triggerby = context.actor;
      context.actor = id;
      const code = await this.getCode(id);
      await context.runCodeFrom(code, block);
    }

  }

  /**
   * Adds formatted/processed versions of values within the object. Saved to disk so we dont need to reprocess again.
   * Each time an object is added to the pools its re formatted.
   * @param {obj} obj 
   * @returns nothing, the obj is updated
   */
  formatObject(obj) {
    if (!obj) {
      obj = {class: 'limbo', qty: 0, longname: 'limbo'};
    }
    this.setQty(obj);
    if (obj.qty == 1) {
      obj.is = 'is';
      obj.gender = 'it';
      obj.thename = `the ${obj.class}`;
      obj.longname = `${obj.qtyText} ${obj.class}`;
    } else {
      obj.is = 'are';
      obj.gender = 'them';
      obj.thename = `the ${obj.plural}`;
      obj.longname = `${obj.qtyText} ${obj.plural}`;
    }
    if (obj.name) {
      obj.thename = `the ${obj.longname}`;
      obj.longname += ' called ' + obj.name;
    }
    if (this.namedObjects.includes(obj.class)) {
      obj.thename = obj.name;
      obj.longname = obj.name;
    }
  }

  /**
   * Sets the value on an object, some are converted from string to array
   * eg: material='wood metal' becomes material=['wood', 'metal']
   * values are sanitized so no punctuation eg.. cant add extra text of '../../filename.txt'
   * @param {object} obj 
   * @param {string} prop 
   * @param {string} val 
   */
  setObjValue(obj, prop, val) {
    if (this.arrayProps.includes(prop)) {
      val = val.replace(/,/g, ' ');
    }
    if (!['code', 'info', 'pw'].includes(prop)) {
      val = this.app.utils.sanitiseWords(val);
    }
    if (val === '') {
      delete obj[prop];
      return;
    }

    if (this.arrayProps.includes(prop)) {
      obj[prop] = val.split(/\s+/).filter(Boolean);
    } else {
      obj[prop] = val;
    }
  }

  /**
   * Formats the qty as a string eg 30 = many
   * @param {obj} obj 
   * @returns nothing, updates obj
   */
  setQty(obj) {
    obj.qty = !obj.qty ? 1 : obj.qty;
    obj.qtyText = obj.qty;
    if (obj.qty < 1 && obj.qty > 0) {
      // TODO: use our Cowmands.qtyNames() and reverse it
      obj.qtyText = 'a piece of';
    } else if (obj.qty == 1) {
      obj.qtyText = ['a', 'e', 'i', 'o', 'u'].includes(obj.class[0]) ? 'an' : 'a';
    } else if (obj.qty == 2) {
      obj.qtyText = 'two';
    } else if (obj.qty == 3) {
      obj.qtyText = 'three';
    } else if (obj.qty == 0) {
      obj.qtyText = 'the';
    } else if (obj.qty <= 10) {
      obj.qtyText = obj.qty;
    } else if (obj.qty <= 20) {
      obj.qtyText = 'some';
    } else if (obj.qty <= 99) {
      obj.qtyText = 'many';
    } else if (obj.qty <= 999) {
      obj.qtyText = 'hundreds of';
    } else if (obj.qty <= 999999) {
      obj.qtyText = 'thousands of';
    } else if (obj.qty <= 999999999) {
      obj.qtyText = 'millions of';
    } else {
      obj.qtyText = 'a mind-boggling quantity of';
    }
  }

  /**
   * Sets up two objects: singleNames {single: plural} and pluralNames {plural: single}
   */
  buildPlurals() {
    this.singleNames = { 'knife': 'knives', 'sheep': 'sheep', 'loaf': 'loaves', 'mouse': 'mice', 'shelf': 'shelves' };
    this.pluralNames = Object.fromEntries(
      Object.entries(this.singleNames).map(([singular, plural]) => [plural, singular])
    );
  }

  /**
   * Updates the new object (new: cowmand) with both class and plural set according to the obj.qty
   * If qty > 1 then we have to assume obj.class is the plural eg 'glasses' so we set the plural and calculate the singular
   * If qty = 1 then we leave obj.class and calculate obj.plural
   * @param {object} obj
   * @returns {object} 
   */
  setPluralName(obj) {
    if (obj.plural) return;

    if (obj.qty > 1) {
      obj.plural = obj.class; // what they typed was the plural name
      obj.class = this.guessSingular(obj.plural);
    } else {
      obj.plural = this.singleNames[obj.class] ?? obj.class + 's';
      // 1. Irregulars first
      if (this.singleNames[obj.class]) {
        obj.plural = this.singleNames[obj.class];
      } else if (/(s|x|z|ch|sh)$/i.test(obj.class)) {
        obj.plural = obj.class + 'es';
      } else {
        obj.plural = obj.class + 's';
      }
    }
  }

  /**
   * Given a potential plural 'boxes', 'chairs' guess the singular 'box', 'chair' as we store names for lookup as singular
   * @param {string} plural 
   * @returns {string}
   */
  guessSingular(plural) {
    if (this.pluralNames[plural]) {
      return this.pluralNames[plural];
    } else {
      return plural.replace(/(es|s)$/, ''); // guess at singular
    }
  }


  /////////////////////////////////////////////////////////////////////////

  /**
   * Wrights into memory the value for this type and key
   * @param {string} type 
   * @param {string} key 
   * @param {any} value 
   */
  async set(type, key, value) {

    const prefix = this.prefix(type, key);
    // so we can find matching names regardless of case
    if (this.wordKeys.includes(type)) key = key.toLowerCase();

    // console.log(`${this.app.name} - set`, {type, prefix, key, value});
    // Ensure memory type and shard is in memory
    let mtype = this.memory[type];
    if (!mtype) {
      this.memory[type] = {};
      // console.log(`${this.app.name} - had to make mtype`, type );
    }
    let shard = this.memory[type][prefix];
    if (!shard) {
      shard = await this.app.io.loadJson(this.makeFileName(type, prefix));
      // console.log(`${this.app.name} - had to make shard`, type, prefix, 'shard', shard);
      this.memory[type][prefix] = shard;
    }
    shard[key] = value;
    this.markDirty(type, prefix);
    this.memory[type][prefix] = shard;
    // console.log(`${this.app.name} - added into memory`, type, prefix, 'shard', shard);
    this.debounceSave();
  }

  // mark this shard as dirty for saving to disk later
  markDirty(type, prefix) {
    if (!this.dirty[type]) {
      this.dirty[type] = new Set();
    }
    this.dirty[type].add(prefix);
  }

  /**
   * Check if this tab is (or can become) the primary writer tab for this player.
   * Holds the Web Lock for the lifetime of the tab so other tabs skip saving.
   * @returns {Promise<boolean>}
   */
  async checkPrimaryTab() {
    if (this.primaryTab) return true;
    if (typeof navigator === 'undefined' || !navigator.locks) {
      this.primaryTab = true;
      return true;
    }
    return new Promise((resolve) => {
      navigator.locks.request(`cowdee-writer-${this.app.player.id}`, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(false);
          return;
        }
        this.primaryTab = true;
        resolve(true);
        // Hold the lock for the lifetime of this tab
        return new Promise(() => {});
      });
    });
  }

  /**
   * Save all dirty shards to disk only if you are the first player in the list of active players
   */
  async saveToDisk() {
    this.app.player.save();
    if (!this.app.isFirstPlayer()) return;
    if (!(await this.checkPrimaryTab())) return;
    const batch = {};
    for (const type of Object.keys(this.dirty)) {
      for (const prefix of this.dirty[type]) {
        const filename = this.makeFileName(type, prefix);
        const data = this.memory[type][prefix];
        batch[filename] = data;
      }
    }
    // console.log(`${this.app.name} TODO save batch`, batch);
    await this.app.io.saveBatch(batch);
    this.dirty = {};
  }

  /**
   * Returns the first two letters of the key eg '_b' for '_b4'
   * The leading '_' is so we can distinguish 'get cup' and 'get _cup' the latter being an encoded ID
   * obj.class and name are not allowed to have '_' 
   * In production we return the ascii value eg '_65' for 'A'
   * But DEBUG just uppercases the value from easy of finding things
   * @param {string} key 
   * @returns {string}
   */
  prefix(type, key = '_') {
    if (this.wordKeys.includes(type)) {
      return '_' + key.slice(0, 1).toUpperCase();
    } else {
      return key.slice(0, 2).toUpperCase();
    }
    // return key.slice(0, 2).charCodeAt(0);
  }

  /**
   * Returns the filename for the type and prefix
   * @param {string} type
   * @param {string} prefix
   * @returns {string}
   */
  makeFileName(type, prefix) {
    return `${type}${prefix}`;
  }

  /**
   * Return true if the string passed in represents an ID eg '_wol' as comared to 'wolis'
   * @param {string} str 
   * @returns {boolean}
   */
  isId(str) {
    return str[0] === '_';
  }

  // manipulate objects within each type/prefix/key

  /**
   * Adds the value to the group lists like loc and tick
   * @param {string} loc
   * @param {string} key
   * @param {string} value
   */
  async addSub(type, key, value) {
    let subList = await this.get(type, key);
    if (!Array.isArray(subList)) subList = [];
    if (!subList.includes(value)) subList.push(value);
    await this.set(type, key, subList);
  }

  /**
   * Removes the value from the sub list like loc and tick
   * @param {string} loc
   * @param {string} key
   * @param {string} value
   */
  async removeSub(type, key, value) {
    const keyList = await this.get(type, key);
    if (!Array.isArray(keyList)) return;
    const filtered = keyList.filter(x => x !== value);
    await this.set(type, key, filtered);
  }

  /**
   * Adds each of the words from the array into the names shards
   * @param {array of strings} words 
   * @param {string} id 
   */
  async addName(words, id) {
    for (const word of words) {
      const nameKey = word.toLowerCase();
      const nameList = await this.get('name', nameKey) ?? [];
      nameList.push(id);
      await this.set('name', nameKey, nameList);
    }
  }

  /**
   * removes each of the words from the array into the names shards
   * @param {array of strings} words 
   * @param {string} id 
   */
  async removeName(words, id) {
    for (const word of words) {
      const nameKey = word.toLowerCase();
      const nameList = await this.get('name', nameKey) ?? [];
      await this.set('name', nameKey, nameList.filter(x => x !== id));
    }
  }

  /**
   * Adds the code into the code shard
   * @param {object} obj 
   */
  async addCode(obj) {
    const code = this.app.io.compress(obj.code);
    await this.set('code', obj.id, { loc: obj.loc, code });
  }

  /**
   * Remove code from code shard
   * @param {object} obj 
   */
  async removeCode(obj) {
    const prefix = this.prefix('code', obj.id);
    if (this.memory.code?.[prefix]?.[obj.id]) {
      delete this.memory.code[prefix][obj.id];
      this.markDirty('code', prefix);
    }
  }

  /**
   * Add info into the info shard
   * @param {object} obj 
   */
  async addInfo(obj) {
    const info = this.app.io.compress(obj.info);
    await this.set('info', obj.id, info);
  }

  /**
   * Remove info from the info shard
   * @param {object} obj 
   */
  async removeInfo(obj) {
    const prefix = this.prefix('info', obj.id);
    if (this.memory.info?.[prefix]?.[obj.id]) {
      delete this.memory.info[prefix][obj.id];
      this.markDirty('info', prefix);
    }
  }

  /**
   * Adds or updates an object into memory eg {id: 'wol', name: 'Wolis', loc: '2'}
   * remove old lock from its respective lists, eg if changing loc, remove from old and add to new loc
   * @param {object} obj 
   * @param {object} old 
   */
  async save(obj, old) {
    // console.log(`${this.app.name} save`, obj, 'old', old);
    const className = this.classNameWords(obj);
    if (old) {
      const oldClassName = this.classNameWords(old);
      if (obj.loc !== old.loc) {
        await this.removeSub('loc', old.loc, old.id);
      }
      if (className !== oldClassName) {
        await this.removeName(oldClassName, old.id);
      }
      if (obj.code !== old.code) {
        await this.removeCode(old);
      }
      if (obj.info !== old.info) {
        await this.removeInfo(old);
      }
      // if class differ its been renamed - so how to recalc plural - 'rename cats to dogs' or 'rename the cup to a bucket' ??
    } else {
      // new objects need plural calculated..
      this.setPluralName(obj);
    }

    await this.addSub('loc', obj.loc, obj.id);
    await this.addName(this.classNameWords(obj), obj.id);

    // index materials 
    // TODO: all keys should be _{letter} eg 'roamer' = '_R' when we makekey
    if (obj.class === 'material') {
      await this.addSub('material', obj.name.toLowerCase(), obj.id);
    }
    if (obj.material) {
      const matWords = Array.isArray(obj.material) ? obj.material : obj.material.split(' ');
      for (const word of matWords) {
        if (word.trim()) {
          await this.addSub('materials', word.trim().toLowerCase(), obj.id);
        }
      }
    }
    if (obj.off === 1) {
      // skip saving material and code indexes
      // remove from material and code indexes if they exist
      await this.removeTicks(obj);
      await this.removeTriggers(obj);
    } else {
      if (obj.code) {
        await this.addTriggers(obj);
        await this.addTicks(obj);
        const code = this.app.io.compress(obj.code);
        await this.set('code', obj.id, { loc: obj.loc, code });
      }
    }

    if (obj.info) {
      const info = this.app.io.compress(obj.info);
      await this.set('info', obj.id, info);
    }
    if (obj.pw) {
      await this.set('pw', obj.id, obj.pw);
    }
    if (obj.bot) {
      await this.addSub('bot', '__', obj.id);
    }
    // remove things we dont need to save into id:
    // TODO: this does not appear to be working
    const clearList = ['info', 'code', 'pw', 'qtyText', 'thename', 'longname' ];
    for (const prop of clearList) {
      delete obj[prop];
    }
    if (!obj.created) {
      obj.created = this.app.utils.now();
    }
    obj.updated = this.app.utils.now();
    await this.set('id', obj.id, obj);
  }

  /**
   * Builds the trigger pattern optionally using the passed in word
   * @param {string} word 
   * @returns {regex} 1=target 2=of 3=trigger 4=block
   */
  triggerPattern(word = '\\w+') {
    return new RegExp(`\\bif\\s+(target|second|reacting)\\s+(of|to)\\s+(${word})\\s+then\\s+(\\w+)`, 'gi');
  }

// YOU ARE HERE
// saving fisherman is running adSub but we never end up with db/_triggers_P.json


  /**
   * Adds a trigger word if this code is triggred in some way
   * @param {object} obj 
   * @returns 
   */
  async addTriggers(obj) {
    const regex = this.triggerPattern();
    const matches = obj.code.matchAll(regex);
    for (const match of matches) {
      await this.addSub('trigger', match[3], obj.id);
    }
  }

  async removeTriggers(obj) {
    for (const match of obj.code.matchAll(this.triggerPattern())) {
      await this.removeSub('trigger', match[3], obj.id);
    }
  }

  /**
   * Runs code from a context with a trigger
   * @param {object} context 
   * @returns 
   */
  async findTrigger(context) {
    if (!context?.trigger) return;
    const triggered = await this.get('trigger', context.trigger);
    if (!triggered?.length) return;
    const inLoc = await this.findInLoc(context.loc);
    if (!inLoc?.length) return;
    if (context.reactions++ >= this.maxReactions) return;

    const pattern = this.triggerPattern(context.trigger);

    for (const id of triggered) {
      if (inLoc.includes(id)) {
        const code = await this.getCode(id);
        for (const match of code.matchAll(pattern)) {
          if (match[1] === 'target' && context.target !== id) continue;
          if (match[1] === 'second' && context.second !== id) continue;
          context.triggerby = context.actor;
          context.actor = id;
          await context.runCodeFrom(code, match[4]);
        }
      } else {
        const matObj = await this.getById(id);
        if (matObj?.class !== 'material') continue;
        const matCode = await this.getObjCode(id);
        if (!matCode) continue;
        const withMat = await this.get('materials', matObj.name.toLowerCase()) ?? [];
        for (const targetId of withMat) {
          if (!inLoc.includes(targetId)) continue;
          for (const match of matCode.matchAll(pattern)) {
            if (match[1] === 'target' && context.target !== targetId) continue;
            if (match[1] === 'second' && context.second !== targetId) continue;
            context.triggerby = context.actor;
            context.actor = targetId;
            await context.runCodeFrom(matCode, match[4]);
          }
        }
      }
    }
  }

  /**
   * If the code contains anything starting ##tick.* then add the obj.id into that memory 
   * eg tick, tick20, tickhour or tickday etc..
   * TODO: custom ticks are not accomodated as yet
   * @param {object} obj
   */
  async addTicks(obj) {
    const matches = obj.code.matchAll(/##(tick\w*):/g);
    if (!matches) return;

    for (const match of matches) {
      let type = match[1];
      // Backward compatibility: treat ##tickloc: as ##tick:
      if (type === 'tickloc') {
        type = 'tick';
      }
      await this.addSub(type, '__', obj.id);
    }
  }

  /**
   * Removes tick indexes for the given object
   * @param {object} obj 
   */
  async removeTicks(obj) {
    const matches = obj.code.matchAll(/##(tick\w*):/g);
    for (const match of matches) {
      let type = match[1];
      if (type === 'tickloc') type = 'tick';
      await this.removeSub(type, '__', obj.id);
    }
  }
  
  /**
   * Moves object into the new location
   * @param {string} id 
   * @param {string} newLoc 
   * @returns 
   */
  async move(id, newLoc) {
    const obj = await this.get('id', id);
    if (!obj) return;

    const oldLoc = obj.loc;

    // --- Remove from old location ---
    const oldList = await this.get('loc', oldLoc) ?? [];
    const filtered = oldList.filter(x => x !== id);
    await this.set('loc', oldLoc, filtered);

    // --- Add to new location ---
    const newList = await this.get('loc', newLoc) ?? [];
    newList.push(id);
    await this.set('loc', newLoc, newList);

    // --- Update object itself ---
    obj.loc = newLoc;
    await this.set('id', id, obj);
  }

  /**
   * Remove the object from existance
   * @param {string} id 
   * @returns 
   */
  async remove(id) {
    const obj = await this.get('id', id);
    if (!obj) return;

    // --- Remove from ID shard ---
    const prefix = this.prefix('id', id);
    if (this.memory.id?.[prefix]) {
      delete this.memory.id[prefix][id];
      this.markDirty('id', prefix);
    }

    // --- NAME shard is built from all words in class and name ---
    for (const word of this.classNameWords(obj)) {
      const nameKey = word.toLowerCase();
      const nameList = await this.get('name', nameKey) ?? [];
      await this.set('name', nameKey, nameList.filter(x => x !== id));
    }

    // --- Remove from LOC shard ---
    const locList = await this.get('loc', obj.loc) ?? [];
    await this.set('loc', obj.loc, locList.filter(x => x !== id));

    // --- Remove from CODE shard ---
    const codePrefix = this.prefix('code', id);
    if (this.memory.code?.[codePrefix]?.[id]) {
      delete this.memory.code[codePrefix][id];
      this.markDirty('code', codePrefix);
    }

    // --- Remove from INFO shard ---
    const infoPrefix = this.prefix('info', id);
    if (this.memory.info?.[infoPrefix]?.[id]) {
      delete this.memory.info[infoPrefix][id];
      this.markDirty('info', infoPrefix);
    }
    // remove from bot and pw

  }

  /**
   * Renames an object
   * @param {string} id 
   * @param {string} newName 
   * @returns 
   */
  async rename(id, newName) {
    const obj = await this.get('id', id);
    if (!obj) return;

    const oldNameKey = obj.name.toLowerCase();
    const newNameKey = newName.toLowerCase();

    // --- Remove from old name list ---
    const oldList = await this.get('name', oldNameKey) ?? [];
    await this.set('name', oldNameKey, oldList.filter(x => x !== id));

    // --- Add to new name list ---
    const newList = await this.get('name', newNameKey) ?? [];
    newList.push(id);
    await this.set('name', newNameKey, newList);

    // --- Update object ---
    obj.name = newName;
    await this.set('id', id, obj);
  }

  async debounceSave() {
    // Clear any existing timer
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
    }

    // Set a new 5-second timer
    this.saveTimeout = setTimeout(async () => {
      // console.log(`${this.app.name} @@ timeout debounce save to disk`);
      this.saveTimeout = null;
      await this.saveToDisk();
    }, this.interval);
  }

  /**
   * Save any pending dirty writes, then wipe memory so it re-reads fresh from the server.
   */
  async flush() {
    if (this.saveTimeout) {
      clearTimeout(this.saveTimeout);
      this.saveTimeout = null;
      await this.saveToDisk();
    }
    console.log(`${this.app.name} flush memory and reset counter...`);
    this.memory = {};
    this._inflight = {};
    this.dirty = {};
    this.counter = 1;
  }

  /**
   * Returns the entire memory object as a json string
   * @returns string
   */
  toString() {
    return JSON.stringify(this.memory, null, 2);
  }

  /**
   * Combines class and name then splits into words
   * TODO: will add extra and prefix words too, amd exclude common 'called', 'named', 'of' etc..
   * @param {object} obj 
   * @returns 
   */
  classNameWords(obj) {
    let className = obj.class;
    if (obj.name) {
      className += ` ${obj.name}`;
    }
    return className.split(' ');
  }

  /**
   * Loads all objects from counter 1..max and re-saves them to rebuild indexes
   * @returns {number} count of re-saved objects
   */
  async resaveAll() {
    const maxId = this.app.id.counter ?? 1;
    let count = 0;
    for (let i = 1; i <= maxId; i++) {
      const id = '_' + this.app.id.encodeInt(i);
      const obj = await this.getById(id);
      if (!obj) continue;
      const code = await this.getObjCode(id);
      if (code) obj.code = code;
      const oldObj = { ...obj };
      await this.save(obj, oldObj);
      count++;
    }
    return count;
  }

}
