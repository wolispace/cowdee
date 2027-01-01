import { SetMap } from './SetMap.js';

export class LookManager {
  seen = [];
  found = {};
  objs = {};
  groups = new SetMap();
  seen = new Set();
  sentences = [];
  sentenceCounter = 0;
  objCounter = 0;
  maxPerGroup = 2;

  constructor(app) {
    this.app = app;
  }

  /**
   * Returns an object for adding to the msg queue with a list of all obj
   * @param {Context} context 
   */
  async list(context) {
    this.info = null;
    if (context.actor === this.app.player.id) this.app.player.editing = true;
    this.context = context;
    const loc = await this.app.db.getById(this.context.loc);
    if (this.context.found) {
      this.sentences = [`Choose wisely: `];
      this.found = this.context.found;
    } else {
      if (!loc) {
        this.sentences.push('Nothing interesting here');
        return this.returnData();
      }
      this.found = await this.app.db.findInLoc(loc.id);
      this.sentences = [`In [${loc.id}] you see: `];
      if (!this.found || this.found.length < 1) {
        this.sentences.push('Nothing interesting here');
        return this.returnData();
      }
    }

    let list = '';
    for (const id of this.found) {
      const obj = await this.app.db.getById(id);
      const thisLoc = await this.app.db.getById(obj.loc);
      const inon = thisLoc.lochow ? thisLoc.lochow : 'in';
      list += `<li>[${id}] ${inon} [${thisLoc.id}] </li>`;
    }
    this.sentences.push(list);
    // TODO: better way needed to INV shoing what you hold noone
    if (this.loc) {
      this.context.loc = loc.loc;
    }
    return this.returnData();
  }

  /**
   * Builds a list of all colors with the clickcmd to paoint the context.target each color
   * @param {Context} context 
   */
  async colorpicker(context) {
    if (context.actor === this.app.player.id) this.app.player.editing = true;
    this.context = context;
    this.sentences = [];
    if (this.context.ntarget === 'it') {
      this.context.ntarget = this.context.it;
    }
    if (this.app.db.isId(this.context.ntarget)) {
      const obj = await this.app.db.getById(this.context.ntarget);
      if (!obj) return 'No object found';
      this.app.db.formatObject(obj);
      this.context.ntarget = (obj.name) ? obj.name : obj.class;
    }
    let html = '';
    for (const color of this.app.ui.colorNames()) {
      html += `<span class='click' data-cmd='paintas' data-id='${context.target}' data-color='${color}' style='color:${color};' title='paint ${context.ntarget} ${color}'>${context.ntarget} </span>`;
    }
    this.info = this.wrapInfo(html);
    this.context.clickcmd = `paint [${context.target}] {color}`;
    return this.returnData();
  }

  /**
   * Returns the default info of the object
   * @param {Object} obj
   */
  defaultMsg(obj) {
    return (!obj) ? `Opps.. I can't find object ID ${context.target}. Reload. ` : `It's a pretty ordinary ${obj.class}`;
  }

  /**
 * Returns the html info of the object
 * @param {Context} context 
 */
  async examine(context) {
    if (context.actor === this.app.player.id) this.app.player.editing = true;
    this.context = context;
    this.sentences = [];
    const obj = await this.app.db.getById(context.target);
    let html = await this.app.db.getInfo(context.target);
    //html = html.replaceAll("\n", "<br/>");
    if (!html) {
      html = this.defaultMsg(obj);
    };
    html = `## ${this.app.utils.sentenceCase(obj.longname)}\n${html}`;
    html = this.app.markdown.render(html);
    html = this.app.ui.makeClickLinks(html);
    const stats = await this.addStats('', obj);

    html += this.readFooter(obj);

    this.info = this.wrapInfo(html) + stats;
    return this.returnData();
  }

  /**
   * Displays a 'book' and all of the objects within it 
   * Meant for displying in top 
   * @param {object} context 
   * @returns {object}
   */
  async read(context) {
    if (context.actor === this.app.player.id) this.app.player.editing = true;
    this.context = context;
    this.sentences = [];
    const obj = await this.app.db.getById(this.context.target);
    let html = await this.app.db.getInfo(context.target);
    if (!html) {
      html = this.defaultMsg(obj);
    };
    // only allowed to read inside some classes of object
    if (/(book|newspaper|magazine|box)/.test(obj.class)) {
      this.found = await this.app.db.findInLoc(obj.id);
    }
    if (this.found?.length > 0) {
      await this.app.db.preLoad('id', this.found);
      await this.app.db.preLoad('info', this.found);
      for (const found of this.found) {
        const foundObj = await this.app.db.getById(found);
        this.app.db.formatObject(foundObj);
        const foundRead = await this.app.db.getInfo(foundObj.id);
        let title = foundObj.longname;
        if (foundObj.class === 'cowmand') {
          title = foundObj.name;
        }
        html += `
        <fieldset><legend>${title}</legend>
          ${foundRead}
          ${this.readFooter(foundObj)}
        </fieldset>`;
      }
    }
    html += this.readFooter(obj);
    html = `## ${this.app.utils.sentenceCase(obj.longname)}\n${html}`;
    html = this.app.markdown.render(html); 
    html = this.app.ui.makeClickLinks(html);
    this.info = this.wrapInfo(html);
    return this.returnData();
  }

  readFooter (obj) {
    return `<div class="readfooter"><span class="click" title="Examine ${obj.longname} ${obj.id}" data-cmd="examine" data-id="${obj.id}">${obj.id}</span></div>`;
  }

  /**
   * Formats the contets of a book for displaying in the help 
   * so no impact on top or bottom and simpler layout
   * @param {object} context (only need context.target)
   * @returns {object}
   */
  async readText(context) {
    this.context = context;
    if (!this.context.target) return;
    this.sentences = [];
    let html = '';
    const obj = await this.app.db.getById(this.context.target);
    if (!obj) return;
    this.found = await this.app.db.findInLoc(obj.id);
    if (this.found) {
      await this.app.db.preLoad('id', this.found);
      await this.app.db.preLoad('info', this.found);
      for (const found of this.found) {
        const foundObj = await this.app.db.getById(found);
        this.app.db.formatObject(foundObj);
        const foundRead = await this.app.db.getInfo(foundObj.id);
        html += `<div class="menutext"><strong>${foundObj.longname}</strong>: ${foundRead}</div>`;
      }
    }
    //html = this.app.markdown.render(html);
    html = this.app.ui.makeClickLinks(html);
    return html;
  }

  /**
   * Wraps the html in a div showing the info with a close button etc..
   * @param {string} html 
   * @returns {string}
   */
  wrapInfo(html) {
    return `<div class='info'>${html}</div>
    <div class="click buttonize click-close" data-cmd="close">X</div>`;
  }

  /**
   * Add created, updated stats and edit buttons for this object to its look when examining/reading
   * @param {string} html 
   * @param {object} obj 
   * @returns 
   */
  async addStats(html, obj) {
    if (!obj) return html;
    const createDate = this.app.utils.toLocalTime(obj.created);
    const updateDate = this.app.utils.toLocalTime(obj.updated);
    const buttons = ['edit', 'paint', 'code', 'lock', 'push', 'pull', 'get', 'drop'];
    
    let buttonsHtml = '';
    for (const btn of buttons) {
      buttonsHtml += `<span class="click button buttonize" data-cmd="${btn}" 
      data-id="${obj.id}" title="${btn} this">${btn}</span>`;
    }
    let updateHtml = '';
    if (obj.updater) {
      updateHtml = `, updated ${updateDate} by [${obj.updater}]`;
    }

    return html += `<div class='objStats'>
  <div class='tiny'><a href="?${obj.id}" title="Direct link to read this">ID=${obj.id}</a>. Created ${createDate} by [${obj.owner}]${updateHtml}</div>
  <div class='statsButtons'>${buttonsHtml}</div>
</div>`;
  }

  /**
 * Returns the the about cow table of data as if reading a book
 * @param {Context} context
 * @returns {object}
 */
  async about(context) {
    // show info about cow using server.php?stats=1
    if (context.actor === this.app.player.id) this.app.player.editing = true;
    this.context = context;
    this.sentences = [];
    const html = await this.aboutText();
    this.info = this.wrapInfo(html);
    return this.returnData();
  }

  /**
   * Returns the html table about cow for embedding in an objects info
   * @returns {string}
   */
  async aboutText () {
    const stats = await this.app.io.fetchJson('server', { stats: 1 });
    // {"totalObjects":34,"totalDbSize":31532,"totalCodeSize":216590}

    let html = `## ${this.app.title} v${this.app.version}\n`;
    html += await this.app.listPlayers();
    html += `
|----|---|
| Total objects | ${stats.totalObjects} |
| Data size | ${Math.round(stats.totalDbSize / 1024)} KB |
| Code size | ${Math.round(stats.totalCodeSize / 1024)} KB |
| Players | ${stats.totalPlayers} |
    `;
    html = this.app.markdown.render(html);

    return html;
  }

  /**
* Returns the html info of the object
* @param {Context} context 
*/
  async code(context) {
    if (context.actor === this.app.player.id) this.app.player.editing = true;
    this.context = context;
    this.sentences = [];
    const actor = await this.app.db.getById(this.app.player.id);
    const obj = await this.app.db.getById(context.target);
    if (!this.editAllowed(obj, actor)) return;

    let val = await this.app.db.getCode(context.target, false);
    if (!val) {
      if (!obj) {
        val = `Opps.. I can't find object ID ${context.target}. Reload. `;
      } else {
        val = ``;
      }
    };
    const form = this.wrapEditForm('code', obj, val);
    this.sentences.push(form);
    return this.returnData();
  }

  /**
   * Returns true if the actor can edi the object's info or code
   * @param {object} obj 
   * @param {object} actor 
   * @returns {boolean}
   */
  editAllowed(obj, actor) {
    if (!obj.admin) return true;
    if (!actor.admin) return false;
    return obj.admin >= actor.admin;
  }

  /**
   * Returns the html form to edit info of the object
   * @param {Context} context 
   */
  async edit(context) {
    if (context.actor === this.app.player.id) this.app.player.editing = true;
    this.context = context;
    this.sentences = [];
    const actor = await this.app.db.getById(this.app.player.id);
    const obj = await this.app.db.getById(context.target);
    if (!this.editAllowed(obj, actor)) return;

    let val = await this.app.db.getInfo(context.target);
    if (!val) {
      const obj = await this.app.db.getById(context.target);
      if (!obj) {
        val = `Opps.. I can't find object ID ${context.target}. Reload. `;
      } else {
        val = ``;
      }
    };

    const form = this.wrapEditForm('info', obj, val);
    this.info = form;
    return this.returnData();
  }

  wrapEditForm(type, obj, value) {

    value = value.replaceAll("\n", "&#10;");

    // Restore previously saved textarea dimensions
    const sizeKey = `textarea_${type}`;
    const savedH = this.app.storage?.getItem(`${sizeKey}_h`) || '';
    let sizeStyle = '';
    if (savedH) {
      sizeStyle = ` style="height:${savedH}px"`;
    }

    let html = '';
    for (const [key, value] of Object.entries(this.app.editFields)) {
      const fieldVal = Array.isArray(obj[key]) ? obj[key].join(' ') : (obj[key] ?? '');
      html += `<label class="infolabel">${key}</label>
      <input class="infoinput" type="text" name="${key}" value="${fieldVal}" placeholder="${value}" title="${value}" />`
    }
    const placeholder = (type === 'code') ? 'Code to that runs when this object is interacted with' : 'What players see when they read this';
    return `<form class='info'>
      <input type="hidden" name="type" value="${type}">
      <input type="hidden" name="id" value="${obj.id}">
      <h2>${this.app.utils.sentenceCase(obj.longname)}</h2>
      <div class="editcols">
        <div class="left">
          <textarea class="infoinput testarea_${type}" name="val" placeholder="${placeholder}"${sizeStyle}>${value}</textarea>
          <div class="infogrid">${html}</div>
        </div>
        <div class="right">
          <div class="buttons">
            <button type="submit" class="button" name="action" value="cancel">Close</button>
            <button type="submit" class="button" name="action" value="save">Save</button>
          </div>
        </div>
      </div>
      </form>`;
  }

  /**
   * Returns an object for adding to the msg queue with a paragraph of all obj
   * @param {Context} context 
   */
  async look(context) {
    this.info = null;
    if (this.app.ui?.formDirty) {
      return;
    }
    // Ignore look/relook from other players while this player is reading/editing
    if (this.app.player.editing && context.actor !== this.app.player?.id) {
      console.log(`${this.app.name} player is reading/editing so not going to look`);
      return;
    }
    if (context.actor === this.app.player?.id) {
      this.app.player.editing = false;
    }
    this.seen = new Set();
    this.groups = new SetMap();
    this.sentenceCounter = 0;
    this.context = context;
    this.context.trigger = 'look';
    this.sentences = [];
    this.objs = {};
    const lostMsg = 'You have fallen asleep and are in limbo. Reload the page to wake up.';
    if (!this.context.loc) {
      this.sentences.push(lostMsg);
      return this.returnData();
    }
    let loc = await this.app.db.getById(this.context.loc);
    if (!loc) {
      this.sentences.push(lostMsg);
      return this.returnData();
    }
    this.app.db.formatObject(loc);
    this.objs[loc.id] = loc;
    this.found = await this.app.db.findInLoc(loc.id);
    const inon = loc.lochow ? loc.lochow : 'in';
    this.sentences = [`You are ${inon} [${loc.id}]`];
    const info = await this.app.db.getInfo(loc.id);
    if (info) {
      this.sentences.push(`${info}`);
    }
    if (!this.found || this.found.length < 1) {
      this.sentences.push('Nothing interesting here');
      return this.returnData();
    }

    // TODO: use preload?
    this.objs = await this.populateObjs();
    this.hosted = this.buildHosted();
    // console.log(this.hosted.entries);
    // console.dir(this.hosted, { depth: null, colors: true });
    const unhosted = this.hosted['_'];
    if (unhosted) {
      this.recursiveLook(unhosted);
    }
    // console.dir(this.groups, { depth: null, colors: true });
    this.buildSentences();
    if (loc) this.objs[loc.id] = loc;
    // console.log(this.sentences);
    return this.returnData();
  }

  /**
   * Returns a list of all visible objects 
   * @returns {object}
   */
  async populateObjs() {
    const objs = {};
    if (!this.found || this.found.length === 0) return objs;

    await this.app.db.preLoad('id', this.found);

    for (const id of this.found) {
      const obj = await this.app.db.getById(id);
      if (!obj || obj.pose == 'hidden') continue;
      objs[id] = obj;
      this.app.db.formatObject(objs[id]);
    }
    return objs;
  }

  /**
   * Returns an object grouped by hosting, hosthow and pose so sentences can be structued by these
   * @returns {object}
   */
  buildHosted() {
    const hosted = {};
    for (const [id, obj] of Object.entries(this.objs)) {
      const key = obj.host || '_';
      const sub = obj.hosthow || '_';
      const pose = obj.pose || '_';
      if (!hosted[key]) hosted[key] = {};
      if (!hosted[key][sub]) hosted[key][sub] = {};
      if (!hosted[key][sub][pose]) hosted[key][sub][pose] = [];

      hosted[key][sub][pose].push(id);
      // console.log(key, sub, pose, id);
    }
    return hosted;
  }

  /**
   * Puts all objects into groups for formatting into setences
   * @param {*} hosthows 
   */
  recursiveLook(hosthows) {
    // hosthows is always an object:
    // { on: { _: [...], flying: [...] }, under: {...}, ... }
    for (const [hosthow, poses] of Object.entries(hosthows)) {
      // poses is an object of pose → ids[]
      // { _: ['1'], flying: ['H'] }
      for (const [pose, ids] of Object.entries(poses)) {
        for (const id of ids) {
          if (this.seen.has(id)) continue;
          this.groups.set(this.sentenceCounter, id);
          this.seen.add(id);
          const hosted = this.hosted[id];
          if (!hosted) continue;
          this.sentenceCounter++;
          // hosted[id] is again hosthows
          this.recursiveLook(hosted);
          // this.incrementCount();
        }
        this.sentenceCounter++;
      }
      this.sentenceCounter++;
    }
  }

  /**
   * Format sentences as replaceable params for display 
   */
  buildSentences() {
    let sentenceCount = 0;
    let lastHost = '';

    for (const [key, ids] of this.groups.map) {
      const firstId = ids.values().next().value; // read first from a Set
      const obj = this.objs[firstId];
      const host = obj?.host;
      const showClass = obj?.qty == 1 ? 'class' : 'plural';
      let showHost = 'You also see';
      if (host) {
        if (lastHost == host) {
          showHost = `[${obj.id}.pose] [${obj.id}.hosthow] the [${host}.class] there [${obj.id}.is]`;
        } else {
          showHost = `[${obj.id}.pose] [${obj.id}.hosthow] the [${host}.class] there [${obj.id}.is]`;
        }
      }
      const allIds = [...ids];
      const chunks = [];
      const wordsPerSentence = 6;
      for (let i = 0; i < allIds.length; i += wordsPerSentence) chunks.push(allIds.slice(i, i + wordsPerSentence));
      for (const chunk of chunks) {
        const list = chunk.map(id => `[${id}]`).join(', ').replace(/, ([^,]+)$/, ' and $1');
        const sentence = (sentenceCount++ < 1 ? 'You see' : showHost) + ' ' + list;
        this.sentences.push(sentence);
      }
      lastHost = obj.id;
    }
  }

  /**
   * Returns a data structure sor sening as a message to the front-end
   * @returns {object}
   */
  returnData() {
    // console.log(`${this.app.name}  ## sentences:`, this.sentences);
    let msg = '<p>' + this.sentences.join(`.</p><p>`) + '.</p>';
    if (this.info && this.info.length > 0) {
      msg = this.info;
    }
    return {
      msg: msg,
      loc: this.context.loc,
      to: this.context.to,
      actor: this.context.actor,
      cmd: this.context.clickcmd,
      trigger: this.context.trigger,
      top: true, // this message replaces the top section if true
    };
  }
};
