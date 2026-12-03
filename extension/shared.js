'use strict';
const TurnScribe = (() => {
  function roomCode(address) {
    try {
      const url = new URL(address);
      if (url.origin !== 'https://meet.google.com') return '';
      return url.pathname.match(/^\/(?:u\/\d+\/)?([a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/)?.[1] || '';
    } catch { return ''; }
  }

  function elapsed(ms) {
    const seconds = Math.max(0, Math.floor(ms / 1000));
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map(value => String(value).padStart(2, '0')).join(':');
  }

  function formatText(draft, turns) {
    const lines = ['TurnScribe transcript', 'Started ' + new Date(draft.started).toLocaleString(), ''];
    for (const turn of turns) {
      lines.push('[' + elapsed(turn.at - draft.started) + '] ' + turn.speaker, turn.text, '');
    }
    return lines.join('\n');
  }

  function filename(draft) {
    const time = new Date(draft.started).toISOString().replace(/:/g, '-').replace(/\.\d{3}/, '');
    return 'TurnScribe-' + time + '-' + draft.id.slice(0, 8) + '.txt';
  }

  return { roomCode, elapsed, formatText, filename };
})();
