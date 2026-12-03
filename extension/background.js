'use strict';
importScripts('shared.js', 'database.js');

const popupURL = chrome.runtime.getURL('popup.html');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function archive(msg) {
  await Drafts.prune();
  if (msg.type === 'list') return Drafts.list();
  if (!uuid.test(msg.id)) throw Error('Choose a saved draft.');
  if (msg.type === 'export') return Drafts.snapshot(msg.id);
  if (msg.type === 'delete') {
    const draft = (await Drafts.list()).find(item => item.id === msg.id);
    if (draft && !draft.ended) {
      const live = await chrome.tabs.sendMessage(draft.tab, {to:'capture', type:'status'},
        {documentId: draft.document}).catch(() => null);
      if (live?.data?.id === draft.id && live.data.phase !== 'stopped') {
        throw Error('Stop this capture before deleting it.');
      }
    }
    await Drafts.remove(msg.id);
    return;
  }
  throw Error('Unknown draft action.');
}

async function handle(msg, sender) {
  if (sender.id !== chrome.runtime.id) throw Error('Unavailable.');
  if (sender.url === popupURL) return archive(msg);
  const room = TurnScribe.roomCode(sender.url);
  if (!Number.isInteger(sender.tab?.id) || sender.frameId !== 0 || !sender.documentId ||
      !uuid.test(msg.id) || !/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(msg.room)) {
    throw Error('Open a Google Meet call.');
  }
  const owner = {tab: sender.tab.id, document: sender.documentId, room: msg.room};
  if (msg.type === 'open' && msg.room === room) return Drafts.create(msg.id, owner);
  // A final batch may arrive after a same-document navigation. The original
  // tab, document, room and random capture ID must still own that draft.
  if (msg.type === 'save' || msg.type === 'finish') {
    if (new URL(sender.url).origin !== 'https://meet.google.com') throw Error('Invalid source.');
    const batch = msg.turns;
    if (!Array.isArray(batch) || batch.length > 64 || !batch.every(t =>
      Number.isSafeInteger(t.seq) && t.seq > 0 && Number.isSafeInteger(t.rev) && t.rev > 0 &&
      Number.isFinite(t.at) && typeof t.speaker === 'string' && typeof t.text === 'string')) {
      throw Error('Invalid caption batch.');
    }
    return Drafts.save(msg.id, owner, batch, msg.type === 'finish');
  }
  throw Error('Invalid capture action.');
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.to !== 'drafts') return;
  handle(msg, sender).then(data => reply({data}), () => reply({error:'The local draft action failed. Try again.'}));
  return true;
});

async function maintain() {
  if (!await chrome.alarms.get('expire-drafts')) {
    await chrome.alarms.create('expire-drafts', {periodInMinutes: 30});
  }
  await Drafts.prune();
}
chrome.runtime.onInstalled.addListener(maintain);
chrome.runtime.onStartup.addListener(maintain);
chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === 'expire-drafts') return Drafts.prune();
});
