'use strict';
(() => {
  let current = null;
  let commands = Promise.resolve();
  const roomHere = () => TurnScribe.roomCode(location.href);
  async function request(session, type, turns = []) {
    const reply = await chrome.runtime.sendMessage({to:'drafts', type, id:session.id, room:session.room, turns});
    if (!reply || reply.error) throw Error('Local saving is unavailable. Download a text copy before leaving.');
    return reply.data;
  }

  function flush(s) {
    if (s.writing) return s.writing;
    s.writing = (async () => {
      while (s.pending.size) {
        const batch = [...s.pending.values()].slice(0, 64);
        await request(s, 'save', batch);
        for (const turn of batch) {
          if (s.pending.get(turn.seq) === turn) s.pending.delete(turn.seq);
        }
      }
      s.error = '';
    })().catch(error => {
      s.error = error.message;
      throw error;
    }).finally(() => { s.writing = null; });
    return s.writing;
  }

  function scan(s, baseline = false) {
    if (s.phase !== 'active' || s.room !== roomHere()) return;
    const root = MeetCaptions.visible(s.root) ? s.root : MeetCaptions.findRegion(document);
    const reattached = root !== s.root && s.seenRegion;
    if (root !== s.root) {
      s.observer.disconnect();
      s.root = root;
      if (root) {
        s.seenRegion = true;
        s.observer.observe(root, {childList:true, subtree:true, characterData:true});
      }
    }
    if (!root) return;
    for (const turn of s.tracker.read(MeetCaptions.rows(root), Date.now(), baseline, reattached)) {
      s.turns.set(turn.seq, turn);
      s.pending.set(turn.seq, turn);
    }
    if (s.pending.size && !s.error) flush(s).catch(() => {});
  }

  function tryEnableCaptions() {
    const buttons = document.querySelectorAll('button[aria-label], [role="button"][aria-label]');
    for (const button of buttons) {
      if (button.closest('[role="dialog"],[role="toolbar"] [aria-haspopup="menu"]') ||
          button.getAttribute('aria-pressed') === 'true') continue;
      const label = button.getAttribute('aria-label') || '';
      // Only operate an explicitly labelled ON action. Other locales and
      // ambiguous toggles are left to the user's native CC control.
      if (/^(turn on (?:closed )?captions|untertitel aktivieren|activer les sous-titres|activar (?:los )?subtítulos)(?:\s*\([^)]*\))?$/iu.test(label.trim())) {
        button.click();
        return;
      }
    }
  }

  async function start() {
    if (current && current.phase !== 'stopped') return status();
    const room = roomHere();
    if (!room) throw Error('Join a Meet call first.');
    const s = {id:crypto.randomUUID(), room, phase:'active', root:null,
      tracker:new MeetCaptions.Tracker(), turns:new Map(), pending:new Map(), error:''};
    const draft = await request(s, 'open');
    s.started = draft.started;
    if (room !== roomHere()) {
      await request(s, 'finish');
      throw Error('The meeting changed. Start capture in the current meeting.');
    }
    s.observer = new MutationObserver(() => scan(s));
    current = s;
    scan(s, true);
    if (!s.root) tryEnableCaptions();
    s.timer = setInterval(() => {
      if (s.room !== roomHere()) { detach(s); return; }
      if (s.phase === 'saving') { finish(s).catch(() => {}); return; }
      if (!MeetCaptions.visible(s.root)) scan(s);
      if (s.pending.size) flush(s).catch(() => {});
    }, 750);
    return status();
  }

  function finish(s) {
    if (s.finishing) return s.finishing;
    if (s.phase === 'stopped') return Promise.resolve();
    if (s.phase === 'active') {
      scan(s);
      s.phase = 'saving';
      s.observer.disconnect();
    }
    s.finishing = (async () => {
      await flush(s);
      await request(s, 'finish');
      s.phase = 'stopped';
      s.ended = Date.now();
      s.count = s.turns.size;
      s.turns.clear();
      s.error = '';
      s.root = null;
      s.tracker = null;
      clearInterval(s.timer);
    })().catch(error => {
      s.error = error.message;
      throw error;
    }).finally(() => { s.finishing = null; });
    return s.finishing;
  }

  function detach(s) {
    if (current === s) current = null;
    finish(s).catch(() => {});
  }
  function status() {
    if (current?.ended && Date.now() - current.ended >= 86400000) current = null;
    if (current && current.room !== roomHere()) detach(current);
    const s = current;
    if (!s) return {room:roomHere(), phase:'idle', count:0};
    return {id:s.id, room:s.room, started:s.started, phase:s.phase, ended:s.ended, count:s.count ?? s.turns.size,
      region:MeetCaptions.visible(s.root), error:s.error};
  }
  async function dispatch(msg) {
    const state = status();
    if (msg.type === 'status') return state;
    if (!state.room || msg.room !== state.room) throw Error('The active meeting changed.');
    if (msg.type === 'start') return start();
    if (!current || msg.id !== current.id) throw Error('This capture is no longer selected.');
    if (msg.type === 'stop') { await finish(current); return status(); }
    if (msg.type === 'snapshot') {
      scan(current);
      return {draft:{id:current.id, started:current.started}, turns:[...current.turns.values()]};
    }
    if (msg.type === 'forget' && current.phase === 'stopped') { current = null; return status(); }
    throw Error('Unknown capture action.');
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg?.to !== 'capture' || sender.id !== chrome.runtime.id) return;
    const result = commands.then(() => dispatch(msg));
    commands = result.catch(() => {});
    result.then(data => reply({data}), error => reply({error:error.message}));
    return true;
  });
  window.addEventListener('pagehide', () => { if (current) detach(current); });
})();
