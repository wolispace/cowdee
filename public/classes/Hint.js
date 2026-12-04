export class Hint {
  constructor() {
    this._arrow = null;
    this._bubble = null;
    this._dismiss = null;
  }

  _setup() {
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
    const ax = flipX === 1 ? cx : cx - aw;
    const ay = flipY === 1 ? cy : cy - ah;

    this._arrow.style.left = `${ax}px`;
    this._arrow.style.top = `${ay}px`;
    this._arrow.style.transform = `scale(${flipX}, ${flipY})`;
    this._arrow.style.display = 'block';

    if (msg) {
      this._bubble.textContent = msg;
      this._bubble.style.display = 'block';
      const bw = this._bubble.offsetWidth;
      const bh = this._bubble.offsetHeight;
      const ox = aw * 0.3;
      const oy = ah * 0.3;
      const bx = ax + aw - ox - (flipX === -1 ? bw + aw - ox * 2 : 0);
      const by = ay + ah - oy - (flipY === -1 ? bh + ah - oy * 2 : 0);
      this._bubble.style.left = `${bx}px`;
      this._bubble.style.top = `${by}px`;
    }
  }

  hide() {
    if (this._arrow) this._arrow.style.display = 'none';
    if (this._bubble) this._bubble.style.display = 'none';
  }
}
