
/**
 * This class holds a bunch of random utilities everyone can enjoy
 */
export class Utils {

  constructor(app) {
    this.app = app;
  }

  /**
   * Returns a random (not psudo random) number from 0 to max
   * @param {int} max 
   * @returns {int}
   */
  random(max) {
    return Math.floor(rand * max);
  }

  /**
   * Returns true if the value is 0, 1, 3.1415 etc.. but not 'random' or 'blue' or ''
   * @param {string} value 
   * @returns {boolean}
   */
  isNumber(value) {
    return value.trim() !== '' && Number.isFinite(Number(value));
  }

  /**
   * Universal string encoder - safe for transport, JSON, HTML, cowscript commands, and DB.
   * Encodes special characters including quotes, newlines, semicolons, dollar signs, and hashes.
   * @param {string} str 
   * @returns {string}
   */
  encodeString(str) {
    if (str === null || str === undefined) return '';
    if (typeof str !== 'string') str = String(str);
    return encodeURIComponent(str).replace(/[!'()*~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  }

  /**
   * Universal string decoder - restores a string previously encoded with encodeString().
   * Safely returns the original string if decoding fails or if it's already plain text.
   * @param {string} str 
   * @returns {string}
   */
  decodeString(str) {
    if (str === null || str === undefined) return '';
    if (typeof str !== 'string') return str;
    try {
      return decodeURIComponent(str);
    } catch (e) {
      return str;
    }
  }

  /**
   * Generate a random number form 0 to max eg 0 - 10 without a seed (unlike ID.random())
   * @param {int} max 
   * @returns {int}
   */
  random(max = 1) {
    return Math.floor(Math.random() * max);
  }

  /**
   * Removes wrapping quotes and brackets if present:
   * - from the string eg:
   *   "'hello'" -> 'hello'
   *   {"hello"} -> "hello"
   *   (hello) => hello
   *   [hello] -> hello
   *   hello -> hello 
   * @param {string} msg 
   * @returns {string}
   */
  trimQuotes(msg) {
    if (!/^["'{(\[]/.test(msg)) return msg;
    return msg.substring(1, msg.length - 1);
  }

  /**
   * Returns the string with first letters uppercased
   * @param {string} string
   * @return {string} 
   */
  sentenceCase(string) {
    return string.charAt(0).toUpperCase() + string.slice(1);
  }

  /**
   * Removes all new line and blanks from the end of a string
   * @param {string} msg 
   * @returns {string}
   */
  trimTrailingBlanks(msg) {
    return msg.replace(/\s+$/, '');
  }

  /**
   * Sanitises a string to only contain letters, numbers, and spaces. Removes all other characters.
   * Used for 'extra' text or material strings or any other value wesave agains an object.
   * 'info' and 'code' are sanatized differently
   * @param {string} str 
   * @returns {string}
   */
  sanitiseWords(str) {
    if (!str) return '';
    return str.replace(/[^a-z0-9\_\- ]+/gi, '').trim();
  }


  isString(v) {
    return typeof v === "string" || v instanceof String;
  }

  isObject(v) {
    return v !== null && typeof v === "object" && !this.isString(v);
  }

  /**
   * Splits off the first word, leaving the rest
   * @param {string} whole 
   * @returns {firstword, rest, whole}
   */
  splitFirstWord(whole) {
    const trimmed = whole.trim();
    const spaceIndex = trimmed.indexOf(' ');
    let firstword = spaceIndex === -1 ? trimmed : trimmed.substring(0, spaceIndex);
    let rest = spaceIndex === -1 ? '' : trimmed.substring(spaceIndex + 1).trim();
    return { firstword, rest };
  }

  
  /**
   * Waits for x milliseconds
   * @param {int} ms 
   * @returns 
   */
  sleep = (ms) => {
    return new Promise((resolve) => setTimeout(resolve, ms));
  };


  /**
   * Returns todays datetime UTC "2026-10-16T05:49:19.111Z". 
   * Use toLocalTime() to show this in the browsers local time
   * @returns {string}
   */
  now() {
    return new Date().toISOString();
  }

  /**
   * Takes a UTC date string andoutputs in local time a string like:
   * "2026-10-16T05:49:19.349Z"
   * "Fri 16 Oct 2026 at 4:19pm"
   * @param {string} isoString 
   * @returns {string}
   */
  toLocalTime(isoString) {
    return this.formatDate(new Date(isoString));
  }
  
  /**
   * Returns a formatted string of a datetime eg "Mon 23 Jan 2023 at 10:23am"
   * @param {Date} d 
   * @returns {string}
   */
  formatDate(d) {
    const days = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
    const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

    const day = days[d.getDay()];
    const date = d.getDate();
    const month = months[d.getMonth()];
    const year = d.getFullYear();

    let hours = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, "0");
    const ampm = hours >= 12 ? "pm" : "am";
    hours = hours % 12 || 12;

    return `${day} ${date} ${month} ${year} at ${hours}:${minutes}${ampm}`;
  }

  /**
   * Adds a value to a keys array
   * @param {Map} map 
   * @param {string} key 
   * @param {string} value 
   */
  addToMap(map, key, value) {
    if (!map.has(key)) map.set(key, []);
    if (map.get(key).includes(value)) return;
    map.get(key).push(value);
  }

}

