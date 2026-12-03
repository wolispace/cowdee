// syntax highlighting code

const KEYWORDS = [
 'get', 'if', 'var', 'set', 'update', 'clear', 'unhost', 'say', 'call', 
 'msg', 'new', 'copy', 'foreach', 'runsub', 'relook', 'list', 'colorpicker', 
 'about', 'examine', 'read', 'code', 'edit', 'find', 'go', 'delete', 'flush', 'hibernate'];
 
const KW_RE = new RegExp(`\\b(${KEYWORDS.join('|')})\\b`, 'g');

function highlight(text) {
  return text.split('\n').map(line => {
    const escaped = line.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    if (/^##.+:/.test(line)) return `<span class="hl-block">${escaped}</span>`;
    return escaped
      .replace(KW_RE, '<span class="hl-kw">$1</span>')
      .replace(/\$(\w+)/g, '<span class="hl-var">$$$1</span>');
  }).join('\n') + '\n'; // trailing newline keeps caret aligned on last line
}

export class CodeEditor {
  constructor(textarea) {
    this.ta = textarea;
    this._build();
    this._sync();
    this.ta.addEventListener('input', () => this._sync());
    this.ta.addEventListener('scroll', () => this._syncScroll());
  }

  _build() {
    const wrap = document.createElement('div');
    wrap.className = 'ce-wrap';

    this.ta.parentNode.insertBefore(wrap, this.ta);
    wrap.appendChild(this.ta);

    this.hl = document.createElement('div');
    this.hl.className = 'ce-hl';
    wrap.insertBefore(this.hl, this.ta);

    // copy computed styles that affect layout
    const cs = getComputedStyle(this.ta);
    for (const prop of ['font', 'fontSize', 'fontFamily', 'lineHeight', 'letterSpacing',
      'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'borderWidth', 'boxSizing', 'whiteSpace', 'wordWrap', 'overflowWrap']) {
      this.hl.style[prop] = cs[prop];
    }
  }

  _sync() {
    this.hl.innerHTML = highlight(this.ta.value);
    this._syncScroll();
  }

  _syncScroll() {
    this.hl.scrollTop = this.ta.scrollTop;
    this.hl.scrollLeft = this.ta.scrollLeft;
  }

  destroy() {
    const wrap = this.ta.parentNode;
    if (!wrap.classList.contains('ce-wrap')) return;
    wrap.parentNode.insertBefore(this.ta, wrap);
    wrap.remove();
  }
}
