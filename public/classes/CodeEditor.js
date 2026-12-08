// syntax highlighting code

export class CodeEditor {

  KEYWORDS = [
 'get', 'if', 'var', 'set', 'update', 'clear', 'unhost', 'say', 'call', 
 'msg', 'new', 'copy', 'foreach', 'runsub', 'relook', 'list', 'colorpicker', 
 'about', 'examine', 'read', 'code', 'edit', 'find', 'go', 'delete', 'flush', 'hibernate'];

 JOINWORDS = ['=', 'like', 'gt', 'lt', 'else', 'then', 'to'];

  constructor(textarea) {
    this.textarea = textarea;
    this.KW_RE = new RegExp(`\\b(${this.KEYWORDS.join('|')})\\b`, 'g');
    this.JW_RE = new RegExp(`\\b(${this.JOINWORDS.join('|')})\\b`, 'g');
    this.REM_RE = /^(rem [^;]*)(;?)|(#(?!#).*)/;
    this._build();
    this._sync();
    this.textarea.addEventListener('input', () => this._sync());
    this.textarea.addEventListener('scroll', () => this._syncScroll());
  }

  _build() {
    const wrap = document.createElement('div');
    wrap.className = 'ce-wrap';

    this.textarea.parentNode.insertBefore(wrap, this.textarea);
    wrap.appendChild(this.textarea);

    this.overlay = document.createElement('div');
    this.overlay.className = 'ce-hl';
    wrap.insertBefore(this.overlay, this.textarea);

    // copy computed styles that affect layout
    const cs = getComputedStyle(this.textarea);
    for (const prop of ['font', 'fontSize', 'fontFamily', 'lineHeight', 'letterSpacing',
      'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'borderWidth', 'boxSizing', 'whiteSpace', 'wordWrap', 'overflowWrap']) {
      this.overlay.style[prop] = cs[prop];
    }
  }

  _sync() {
    this.overlay.innerHTML = this.highlight(this.textarea.value);
    this._syncScroll();
  }

  _syncScroll() {
    this.overlay.scrollTop = this.textarea.scrollTop;
    this.overlay.scrollLeft = this.textarea.scrollLeft;
  }

  destroy() {
    const wrap = this.textarea.parentNode;
    if (!wrap.classList.contains('ce-wrap')) return;
    wrap.parentNode.insertBefore(this.textarea, wrap);
    wrap.remove();
  }

  highlightVars(escaped) {
    return escaped.replace(/\$(\w+(?:'s \w+)*)/g, '<span class="hl-var">$$$1</span>');
  }

  highlightLine(escaped) {
    const parts = escaped.split(/("[^"]*")/g);
    return parts.map(part => {
      if (part[0] === '"') {
        return `<span class="hl-str">${this.highlightVars(part)}</span>`;
      }
      return this.highlightVars(
        part
          .replace(/\bif (target|second) of\b/g, '<span class="hl-kw2">if $1 of</span>')
          .replace(this.KW_RE, '<span class="hl-kw">$1</span>')
          .replace(this.JW_RE, '<span class="hl-join">$1</span>')
      );
    }).join('');
  }

  highlight(text) {
    return text.split('\n').map(line => {
      const escaped = line.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      const blockMatch = escaped.match(/^(##[^\s:]+:)(.*)$/);
      if (blockMatch) {
        return `<span class="hl-block">${blockMatch[1]}</span>${this.highlightLine(blockMatch[2])}`;
      }
      const remMatch = escaped.match(this.REM_RE);
      if (remMatch) return `<span class="hl-rem">${escaped}</span>`;
      return this.highlightLine(escaped);
    }).join('\n') + '\n'; // trailing newline keeps caret aligned on last line
  }

}
