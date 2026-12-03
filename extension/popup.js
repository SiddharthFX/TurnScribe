'use strict';
const byId = id => document.getElementById(id);
let activeTab, state, busy = false, polling = false, listVersion = 0;
const $capture = byId('capture'), $export = byId('export'), $archive = byId('archive');
function note(text = '') {
  byId('notice').textContent = text;
  byId('notice').hidden = !text;
}
function unpack(reply) {
  if (!reply || reply.error) throw Error(reply?.error || 'Chrome could not reach TurnScribe.');
  return reply.data;
}
async function archive(type, id) {
  return unpack(await chrome.runtime.sendMessage({to:'drafts', type, id}));
}
async function capture(type, selected = state) {
  const data = unpack(await chrome.tabs.sendMessage(selected.tab, {to:'capture', type,
    id:selected.id, room:selected.room}, {frameId:0}));
  return type === 'snapshot' ? data : {...data, tab:selected.tab};
}

function render() {
  const s = state || {};
  const active = s.phase === 'active', saving = s.phase === 'saving', stopped = s.phase === 'stopped';
  const ready = s.room && s.phase === 'idle';
  const room = byId('room');
  room.textContent = s.room || '';
  room.hidden = !s.room;
  let title = 'Open a Meet call', hint = 'Join a meeting to capture captions, or pick up a draft below.';
  let mode = 'idle', label = 'Standby';
  if (s.phase === 'unreachable') {
    title = 'Refresh your Meet tab';
    hint = 'Reload the meeting page to connect TurnScribe.';
    mode = 'waiting';
    label = 'Setup needed';
  } else if (ready) {
    title = 'Ready to capture';
    hint = 'Let everyone know before you start. TurnScribe saves the captions visible to you.';
    label = 'Ready';
  } else if (active) {
    if (!s.region) {
      title = 'Waiting for captions';
      hint = 'Turn on CC in Google Meet. New captions will appear in your transcript.';
      mode = 'waiting';
      label = 'Captions off or unavailable';
    } else {
      title = s.count ? 'Capturing captions' : 'Waiting for speech';
      hint = s.count ? 'You can close this popup and keep capturing.' :
        'The turn count updates when Meet displays new speech.';
      mode = 'live';
      label = 'Live';
    }
  } else if (saving) {
    title = 'Saving final turns';
    hint = 'Keep the meeting tab open until your draft is saved.';
    mode = 'waiting';
    label = 'Saving';
  } else if (stopped) {
    title = s.count ? 'Transcript ready' : 'Capture stopped';
    hint = s.count ? 'Download the text file or find this draft in Saved transcripts.' : 'Meet supplied no new readable captions.';
    mode = s.count ? 'saved' : 'idle';
    label = s.count ? 'Saved on device' : 'Stopped';
  }
  if (s.error) {
    hint = s.error;
    mode = 'error';
    label = 'Save interrupted';
  }
  byId('capture-card').dataset.mode = mode;
  byId('state-label').textContent = label;
  byId('heading').textContent = title;
  byId('hint').textContent = hint;
  byId('meter').hidden = !(active || saving || stopped);
  byId('count').textContent = (s.count || 0) + (s.count === 1 ? ' speaker turn' : ' speaker turns');
  byId('elapsed').textContent = s.started ? TurnScribe.elapsed((s.ended || Date.now()) - s.started) : '';
  $capture.hidden = !(ready || active || saving || stopped);
  byId('capture-label').textContent = active ? 'Stop capture' : saving ? 'Retry save' : stopped ? 'Start new capture' : 'Start capture';
  $capture.dataset.kind = active ? 'stop' : 'start';
  $export.hidden = !(s.count > 0);
  $capture.className = stopped && s.count ? 'button secondary' : 'button primary';
  $export.className = stopped ? 'button primary' : 'button secondary';
  byId('actions').hidden = $capture.hidden && $export.hidden;
  $capture.disabled = busy;
  $export.disabled = busy;
}

async function refresh() {
  if (polling || busy) return;
  polling = true;
  try {
    const [tab] = await chrome.tabs.query({active:true, currentWindow:true});
    const room = TurnScribe.roomCode(tab?.url);
    const previous = activeTab;
    activeTab = tab;
    let updated = {phase:'idle', room:''};
    if (room) {
      try { updated = await capture('status', {tab:tab.id, room}); }
      catch { updated = {phase:'unreachable', room}; }
    }
    if (!busy) { state = updated; render(); }
    if (previous && previous.id !== tab?.id && $archive.open) await showDrafts();
  } finally { polling = false; }
}

function download({draft, turns}) {
  if (!turns?.length) throw Error('There are no saved speaker turns in this draft.');
  const text = TurnScribe.formatText(draft, turns);
  const blob = new Blob([text], {type:'text/plain;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = TurnScribe.filename(draft);
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  note('Download requested. Your draft is still available.');
}
async function act(work) {
  if (busy) return;
  busy = true; note(); render();
  try { await work(); }
  catch (error) { note(error.message); }
  finally {
    busy = false;
    await refresh();
    if ($archive.open) await showDrafts();
  }
}
$capture.addEventListener('click', () => act(async () => {
  state = await capture(['active','saving'].includes(state.phase) ? 'stop' : 'start');
}));
$export.addEventListener('click', () => act(async () => {
  download(state.phase === 'stopped' ? await archive('export', state.id) : await capture('snapshot'));
}));

async function showDrafts() {
  const version = ++listVersion;
  const list = byId('drafts');
  try {
    const all = await archive('list');
    if (version !== listVersion) return;
    list.replaceChildren();
    if (!all.length) {
      const row = document.createElement('li');
      row.className = 'empty';
      row.textContent = 'No saved transcripts.';
      list.append(row);
    }
    for (const draft of all) {
      const row = document.createElement('li');
      const name = document.createElement('strong');
      name.textContent = draft.room;
      const meta = document.createElement('span');
      meta.className = 'draft-meta';
      meta.textContent = new Date(draft.started).toLocaleString(undefined, {
        dateStyle: 'medium', timeStyle: 'short'
      }) + ' · ' + draft.count + (draft.count === 1 ? ' turn' : ' turns');
      const actions = document.createElement('div');
      actions.className = 'draft-actions';
      const save = document.createElement('button');
      save.className = 'button secondary';
      save.textContent = 'Download .txt';
      save.disabled = !draft.count;
      save.addEventListener('click', () => act(async () => download(await archive('export', draft.id))));
      const del = document.createElement('button');
      del.className = 'button delete';
      del.textContent = 'Delete';
      del.disabled = state?.id === draft.id && state.phase !== 'stopped';
      del.addEventListener('click', () => {
        if (del.textContent === 'Delete') { del.textContent = 'Confirm delete'; return; }
        act(async () => {
          await archive('delete', draft.id);
          if (state?.id === draft.id) await capture('forget');
          note('Local draft deleted.');
        });
      });
      actions.append(save, del);
      row.append(name, meta, actions);
      list.append(row);
    }
  } catch (error) { note(error.message); }
}
$archive.addEventListener('toggle', () => { if ($archive.open) showDrafts(); });
refresh().catch(() => note('Could not read the active tab.'));
setInterval(() => refresh().catch(() => {}), 1000);
