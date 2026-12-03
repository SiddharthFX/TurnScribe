'use strict';
// Meet has no public caption DOM API. Read only a recognized caption container.
const MeetCaptions = (() => {
  const labels = ['caption', 'subtitle', 'untertitel', 'sous-titre', 'sottotitoli',
    'subtítulo', 'subtitulo', 'legenda', 'ondertiteling', 'napisy', 'субтитр', '字幕', '자막'];
  const regions = labels.flatMap(word => [
    '[role="region"][aria-label*="' + word + '" i]',
    '[aria-live][aria-label*="' + word + '" i]'
  ]).join(',');
  const controls = 'button, [role="button"], [role="toolbar"], [role="dialog"], [role="alertdialog"], ' +
    '[role="listbox"], select, input, [aria-hidden="true"], [hidden]';
  const blockSelector = '[jsname="YSxPC"], .nMcdL';
  const nameSelector = '[jsname="r4nke"], .NWpY1d';
  const textSelector = '[jsname="bVV8Bd"], .ygicle, .bh44bd';
  const clean = value => value.replace(/\s+/gu, ' ').trim();

  function visible(node) {
    if (!node?.isConnected || node.closest(controls)) return false;
    const style = node.ownerDocument.defaultView.getComputedStyle(node);
    return style.visibility === 'visible' && node.getClientRects().length > 0;
  }

  function findRegion(doc) {
    const candidates = [...doc.querySelectorAll(regions + ',[jsname="tgaKEf"],[jsname="DS9Ooe"],.a4cQT')]
      .filter(visible);
    return candidates.find(node => node.querySelector(blockSelector)) ||
      candidates.find(node => rows(node).length) || candidates[0] || null;
  }

  function visibleText(node) {
    return clean((node.innerText || '').trim());
  }

  function rows(root) {
    if (!root) return [];
    const result = [];
    function visit(node) {
      if (node.matches(controls) || !visible(node)) return;
      if (!node.matches(blockSelector) && node.querySelector(blockSelector)) {
        for (const child of node.children) visit(child);
        return;
      }
      const body = node.matches(blockSelector) && node.querySelector(textSelector);
      if (body) {
        const text = visible(body) ? visibleText(body) : '';
        const name = node.querySelector(nameSelector);
        const speaker = visible(name) ? visibleText(name) : '';
        if (text) result.push({node, speaker: speaker || 'Unknown speaker', text});
        return;
      }
      const children = [...node.children].filter(child => visible(child) && visibleText(child));
      // Accept a two-part row only when the first part is a name field and
      // neither part contains another row or an interactive control.
      if (children.length === 2) {
        const [name, speech] = children;
        const nested = 'div, p, section, article, li, [role="region"], ' + controls;
        if (!name.querySelector(nested) && !speech.querySelector(nested)) {
          const speaker = visibleText(name);
          const text = visibleText(speech);
          if (speaker.length <= 128 && text) {
            result.push({node, speaker, text});
            return;
          }
        }
      }
      for (const child of children) visit(child);
    }
    for (const child of root.children) visit(child);
    return result;
  }

  // Return the revised text for one visible block, or null for a new utterance.
  // Keep a prefix that has already scrolled out of Meet's rolling window.
  function revise(full, previous, next) {
    const before = full.endsWith(previous) ? full.slice(0, -previous.length) : '';
    if (next === previous || next.startsWith(previous)) return before + next;
    const tokens = value => [...value.matchAll(/\S+/gu)].map(match => ({
      word: match[0].toLocaleLowerCase().replace(/^[\p{P}]+|[\p{P}]+$/gu, ''),
      start: match.index
    }));
    const old = tokens(previous), fresh = tokens(next);
    if (!old.length || !fresh.length) return null;
    let prefix = 0;
    while (old[prefix]?.word && old[prefix].word === fresh[prefix]?.word) prefix++;
    if (prefix === old.length && (prefix >= 2 || prefix === fresh.length)) return before + next;
    if (prefix >= 2 && prefix > Math.max(old.length, fresh.length) / 2) return before + next;
    for (let n = Math.min(old.length, fresh.length); n >= 1; n--) {
      const tail = old.length - n;
      if (tail === 0 || (n === 1 && (fresh.length === 1 || old[tail].word.length < 5))) continue;
      if (fresh.slice(0, n).every((t, i) => t.word && t.word === old[tail + i].word)) {
        return before + previous.slice(0, old[tail].start) + next;
      }
    }
    // Covers rolling windows in languages without whitespace word boundaries.
    for (let n = Math.min(previous.length, next.length, 400); n >= 8; n--) {
      if (previous.endsWith(next.slice(0, n)) && next.length > n) return full + next.slice(n);
    }
    return null;
  }

  class Tracker {
    constructor() {
      this.visible = new Map();
      this.sequence = 0;
    }
    read(rows, at, baseline = false, reattached = false) {
      const next = new Map(), changes = [];
      const present = new Set(rows.map(row => row.node));
      const removed = [...this.visible.entries()].filter(([node]) => !present.has(node));
      for (const [position, row] of rows.entries()) {
        let old = this.visible.get(row.node);
        // Transfer visible rows during a whole-region rebuild. In a live region
        // separate DOM rows stay separate even for two people both named Alex.
        if (!old && reattached) {
          const match = removed.find(([, item]) => item.position === position &&
            item.speaker === row.speaker && (item.window === row.text ||
              (row.text.startsWith(item.window) && row.text.length > item.window.length)));
          old = match?.[1];
        }
        if (old && old.speaker !== row.speaker &&
            !(old.speaker === 'Unknown speaker' && !reattached && revise(old.window, old.window, row.text) !== null)) {
          old = null;
        }
        if (old?.window === row.text && old.speaker === row.speaker) {
          next.set(row.node, {...old, position});
          continue;
        }
        let excluded = baseline ? row.text : (old?.excluded || '');
        if (excluded && !row.text.startsWith(excluded)) {
          const joined = revise(old.window, old.window, row.text);
          if (joined?.startsWith(excluded)) {
            const remaining = excluded.length - (joined.length - row.text.length);
            excluded = row.text.slice(0, Math.max(0, remaining));
          } else {
            excluded = joined !== null ? row.text : '';
          }
        }
        const value = excluded ? row.text.slice(excluded.length).trim() : row.text;
        let turn = old?.turn;
        if (value) {
          const merged = turn && revise(turn.text, old.value, value);
          if (merged == null) turn = {seq: ++this.sequence, rev: 1, at, speaker: row.speaker, text: value};
          else turn = {...turn, rev: turn.rev + 1, speaker: row.speaker, text: merged};
          changes.push(turn);
        } else turn = null;
        next.set(row.node, {speaker: row.speaker, window: row.text, value, excluded, turn, position});
      }
      this.visible = next;
      return changes;
    }
  }
  return {findRegion, rows, visible, Tracker, revise};
})();
