'use strict';
(async () => {
  const out = document.getElementById('out'), checks = [], ids = [];
  const assert = (ok,msg) => {if(!ok) throw Error(msg); checks.push(msg);};
  const delay = () => new Promise(resolve=>setTimeout(resolve,0));
  async function ui(type,id) {
    const response=await fixture.ui(type,id);
    if (response.error) throw Error(response.error);
    return response.data;
  }
  async function archived(id) {
    const response=await fixture.archive('export',id);
    if(response.error) throw Error(response.error);
    return response.data;
  }
  const meet=document.getElementById('meeting');
  function region(label='Captions') {
    const container=document.createElement('div');
    container.setAttribute('role','region');container.setAttribute('aria-label',label);
    meet.replaceChildren(container);return container;
  }
  function row(parent,speaker,text,explicit=false) {
    const block=document.createElement('div'),who=document.createElement('div'),words=document.createElement('div');
    if(explicit) {block.className='nMcdL';who.className='NWpY1d';words.className='ygicle';}
    who.textContent=speaker;words.textContent=text;block.append(who,words);parent.append(block);
    return words;
  }
  try {
    const root=region('Untertitel');
    row(root,'Before','Already visible');
    const a=await ui('start'); ids.push(a.id);
    assert(a.phase==='active' && a.count===0,'Start excludes existing caption history');
    const first=row(root,'Alex','First point.',true); row(root,'Alex','Yes');
    await delay();
    first.textContent='First point with a correction.';
    row(root,'You','Final words 🎉');
    const stopped=await ui('stop',a.id);
    const saved=await archived(a.id);
    assert(stopped.count===3,'Stop flushes final words without waiting for a timer');
    assert(saved.turns.map(t=>t.text).join('|')==='First point with a correction.|Yes|Final words 🎉','IndexedDB stores corrected turns, duplicate display names, short answers and Unicode');
    assert(TurnScribe.formatText(saved.draft,saved.turns).includes('You\nFinal words 🎉'),'Text export includes the visible self label and last words');
    fixture.active.room='ddd-eeee-fff';
    assert((await ui('status')).phase==='idle','A new meeting has no selected draft from the old meeting');
    const secondRegion=region();
    const b=await ui('start');ids.push(b.id);
    row(secondRegion,'Morgan','Meeting B only');
    await delay();
    const denied=await fixture.send({to:'drafts',type:'save',id:b.id,room:fixture.active.room,turns:[]},
      fixture.fromMeet({documentId:'other-document'}));
    assert(!!denied.error,'Draft writes are bound to the owning document');
    const activeDelete=await fixture.archive('delete',b.id);
    assert(!!activeDelete.error,'Deleting an active draft is blocked');
    await ui('stop',b.id);
    assert((await archived(b.id)).turns.map(t=>t.text).join('|')==='Meeting B only','The second meeting exports only its own turns');
    assert((await archived(a.id)).turns.length===3,'Starting a second capture preserves the previous draft');
    await fixture.archive('delete',a.id);
    assert(!!(await fixture.archive('export',a.id)).error,'Deleting a draft removes its stored record');
    assert((await archived(b.id)).turns.length===1,'Deleting one draft leaves the other intact');
    const c=await ui('start');ids.push(c.id);
    const extra=row(secondRegion,'Kim','Before leaving');
    await delay(); fixture.active.room='ggg-hhhh-iii'; extra.textContent='Different meeting';
    await ui('status'); await delay();
    assert(!(await archived(c.id)).turns.some(t=>t.text==='Different meeting'),'A same-tab room change cannot append the next meeting to the previous draft');
    const temp=await Drafts.create(crypto.randomUUID(),{tab:1,room:'test',document:'test'});
    ids.push(temp.id);
    const owner={tab:1,room:'test',document:'test'};
    const turn={seq:1,rev:2,at:123,speaker:'Sam',text:'Latest version'};
    await Promise.all([Drafts.save(temp.id,owner,[turn]),Drafts.save(temp.id,owner,[{...turn,rev:1,text:'Late old message'}])]);
    assert((await archived(temp.id)).turns[0].text==='Latest version','Retries cannot overwrite a newer revision');
    const now=Date.now;
    try {Date.now=()=>now()+25*3600000;await Drafts.prune();} finally {Date.now=now;}
    assert(!!(await fixture.archive('export',temp.id)).error,'Expired drafts are removed');
    out.textContent='PASS — '+checks.length+' checks. '+checks.join(' • ');
    document.title='PASS — TurnScribe browser checks';
  } catch (error) {
    out.textContent='FAIL after '+checks.length+' checks — '+error.stack;
    document.title='FAIL — TurnScribe browser checks';
  } finally {for(const id of ids) await Drafts.remove(id);}
})();
