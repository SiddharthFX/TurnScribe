'use strict';
const Drafts = (() => {
  const day = 24 * 60 * 60 * 1000;
  let connection;
  function open() {
    if (!connection) {
      connection = new Promise((resolve, reject) => {
        const request = indexedDB.open('turnscribe-drafts', 1);
        request.onupgradeneeded = () => {
          const db = request.result;
          db.createObjectStore('drafts', {keyPath: 'id'});
          db.createObjectStore('turns', {keyPath: ['draft', 'seq']});
        };
        request.onerror = () => { connection = null; reject(request.error); };
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => { db.close(); connection = null; };
          resolve(db);
        };
      });
    }
    return connection;
  }

  function read(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function run(mode, work) {
    const db = await open();
    const tx = db.transaction(['drafts', 'turns'], mode);
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || Error('Draft write was interrupted.'));
    });
    try {
      const result = await work(tx.objectStore('drafts'), tx.objectStore('turns'));
      await done;
      return result;
    } catch (error) {
      try { tx.abort(); } catch {}
      await done.catch(() => {});
      throw error;
    }
  }
  const range = id => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
  const sameOwner = (draft, owner) => draft && draft.document === owner.document &&
    draft.tab === owner.tab && draft.room === owner.room;

  function create(id, owner) {
    return run('readwrite', async drafts => {
      const existing = await read(drafts.get(id));
      if (existing) {
        if (sameOwner(existing, owner) && !existing.ended) return existing;
        throw Error('This capture has already ended.');
      }
      const now = Date.now();
      const draft = {id, ...owner, started: now, updated: now, count: 0, ended: null};
      await read(drafts.add(draft));
      return draft;
    });
  }

  function save(id, owner, changes, finish = false) {
    return run('readwrite', async (drafts, turns) => {
      const draft = await read(drafts.get(id));
      if (!sameOwner(draft, owner)) throw Error('The local draft is unavailable.');
      if (draft.ended && changes.length) throw Error('This capture has ended.');
      for (const turn of changes) {
        const previous = await read(turns.get([id, turn.seq]));
        if (previous && previous.rev >= turn.rev) continue;
        if (!previous) draft.count++;
        await read(turns.put({draft: id, seq: turn.seq, rev: turn.rev,
          at: previous?.at ?? turn.at, speaker: turn.speaker, text: turn.text}));
      }
      draft.updated = Date.now();
      if (finish) draft.ended ??= draft.updated;
      await read(drafts.put(draft));
      return draft.count;
    });
  }

  function remove(id) {
    return run('readwrite', async (drafts, turns) => {
      await read(turns.delete(range(id)));
      await read(drafts.delete(id));
    });
  }
  function prune() {
    return run('readwrite', async (drafts, turns) => {
      for (const draft of await read(drafts.getAll())) {
        if (draft.updated > Date.now() - day) continue;
        await read(turns.delete(range(draft.id)));
        await read(drafts.delete(draft.id));
      }
    });
  }
  function list() {
    return run('readonly', async drafts => (await read(drafts.getAll())).sort((a,b) => b.started - a.started));
  }
  function snapshot(id) {
    return run('readonly', async (drafts, turns) => {
      const draft = await read(drafts.get(id));
      if (!draft) throw Error('This draft has expired or was deleted.');
      return {draft, turns: await read(turns.getAll(range(id)))};
    });
  }
  return {create, save, list, snapshot, remove, prune};
})();
