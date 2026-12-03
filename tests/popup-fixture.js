'use strict';
// Insert before popup.js in a file:// copy of the production popup.
(() => {
  const room = 'aaa-bbbb-ccc';
  const draft = {id:'1fab1234-aaaa-4abc-9aaa-555555555555', room, started:Date.now()-74000};
  const turns = [
    {at:draft.started+2000,speaker:'Maya',text:'Let’s start with the handoff.'},
    {at:draft.started+5000,speaker:'Alex',text:'The first draft is ready.'}
  ];
  const url = new URL(location.href);
  let phase = url.searchParams.get('preview') || 'idle';
  let count = phase === 'active' || phase === 'stopped' ? turns.length : 0;
  let list = [{...draft, count:turns.length, ended:Date.now()}];
  const snapshot = () => ({id:draft.id, room, phase, count, region:true, started:draft.started});
  Object.assign(window.chrome || (window.chrome={}), {
    tabs: {
      query: async () => [{id:1,url:'https://meet.google.com/'+room}],
      sendMessage: async (id,msg) => {
        if (msg.type === 'start') { phase = 'active'; count = turns.length; }
        if (msg.type === 'stop') phase = 'stopped';
        if (msg.type === 'snapshot') return {data:{draft,turns}};
        if (msg.type === 'forget') {phase='idle';count=0;}
        return {data:snapshot()};
      }
    },
    runtime: {
      sendMessage: async msg => {
        if (msg.type === 'export') return {data:{draft,turns}};
        if (msg.type === 'delete') list = [];
        if (msg.type === 'list') return {data:list};
        return {data:null};
      }
    }
  });
  if (!url.searchParams.has('test')) return;

  let downloaded, name;
  const original = URL.createObjectURL;
  URL.createObjectURL = blob => { downloaded = blob.text(); return original(blob); };
  HTMLAnchorElement.prototype.click = function () { name = this.download; };

  window.addEventListener('load', async () => {
    async function verify(predicate, label) {
      for (let i=0;i<50;i++) {
        if (await predicate()) return;
        await new Promise(resolve=>setTimeout(resolve,20));
      }
      throw Error(label);
    }
    const el = id => document.getElementById(id);
    const heading = () => el('heading').textContent;
    try {
      await verify(() => heading() === 'Ready to capture', 'ready');
      el('capture').click();
      await verify(() => heading() === 'Capturing captions' && el('count').textContent === '2 speaker turns', 'live count');
      el('capture').click();
      await verify(() => heading() === 'Transcript ready', 'stop');
      el('export').click();
      await verify(async () => /^TurnScribe-.*\.txt$/.test(name) &&
        (await downloaded).includes('[00:00:05] Alex\nThe first draft is ready.'), 'text download');
      el('archive').querySelector('summary').click();
      await verify(() => el('drafts').querySelector('li strong'), 'archive');
      const deleteButton = () => el('drafts').querySelector('.delete');
      deleteButton().click();
      await verify(() => deleteButton().textContent === 'Confirm delete', 'confirm delete');
      deleteButton().click();
      await verify(() => el('drafts').textContent === 'No saved transcripts.' && heading() === 'Ready to capture', 'deleted');
      document.title = 'PASS — TurnScribe popup checks';
    } catch (error) {
      document.title = 'FAIL — TurnScribe popup ('+error.message+')';
    }
  });
})();
