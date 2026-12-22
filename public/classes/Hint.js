export class Hint {
  constructor(app) {
    this.app = app;
    this._arrow = null;
    this._bubble = null;
    this._dismiss = null;
  }

  _setup() {
    if (!this.app.window) return;
    if (this._arrow) return;

    this._arrow = document.createElement('img');
    this._arrow.className = 'hint-arrow';
    this._arrow.src = 'images/hint_arrow.svg';

    this._bubble = document.createElement('div');
    this._bubble.className = 'hint-bubble buttonize';

    document.body.append(this._arrow, this._bubble);

    const dismiss = () => this.hide();
    document.addEventListener('click', dismiss);
    this._dismiss = dismiss;
  }

  /**
   * Point at a DOM element with data-id matching targetId, with optional message.
   * @param {string} targetId  e.g. '_4'
   * @param {string} msg     optional hint text
   */
  pointAt(targetId, msg = '') {
    if (!this.app.window) return;
    this.hide();
    let el = document.querySelector(`[data-id="${targetId}"]`);
    if (!el) {
      el = document.querySelector(targetId);
    }
    if (!el) return;

    this._setup();

    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    // Determine quadrant: flip arrow to point toward the element
    const flipX = cx > window.innerWidth / 2 ? -1 : 1;
    const flipY = cy > window.innerHeight / 2 ? -1 : 1;

    const aw = this._arrow.offsetWidth || 32;
    const ah = this._arrow.offsetHeight || 32;

    // Place arrow tip near the element centre
    let ax = flipX === 1 ? cx : cx - aw;
    let ay = flipY === 1 ? cy : cy - ah;
    //move tip of pointer down below centre of target
    ay = ay + 8;
    // off-screen start: opposite quadrant
    const offX = `${flipX * (window.innerWidth * 0.6)}px`;
    const offY = `${flipY * (window.innerHeight * 0.6)}px`;
    const anim = 'hint-slide 0.55s cubic-bezier(0.25,0.46,0.45,0.94) forwards';
    const resetAnim = (el) => { el.style.animation = 'none'; el.offsetWidth; };

    resetAnim(this._arrow);
    this._arrow.style.cssText += `left:${ax}px;top:${ay}px;transform:scale(${flipX},${flipY});display:block;--hx:${offX};--hy:${offY};`;
    this._arrow.style.animation = anim;

    if (msg) {
      msg = msg.replace(/\\n/g, '<br>');
      this._bubble.innerHTML = msg;
      this._bubble.style.display = 'block';
      const bw = this._bubble.offsetWidth;
      const bh = this._bubble.offsetHeight;
      const ox = aw * 0.3;
      const oy = ah * 0.3;
      const bx = ax + aw - ox - (flipX === -1 ? bw + aw - ox * 2 : 0);
      const by = ay + ah - oy - (flipY === -1 ? bh + ah - oy * 2 : 0);
      resetAnim(this._bubble);
      this._bubble.style.cssText += `left:${bx}px;top:${by}px;--hx:${offX};--hy:${offY};`;
      this._bubble.style.animation = anim;
    }
  }

  hide() {
    if (this._arrow) this._arrow.style.display = 'none';
    if (this._bubble) this._bubble.style.display = 'none';
  }
}
