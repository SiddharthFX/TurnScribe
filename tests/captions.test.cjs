const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', 'extension');
const script = name => fs.readFileSync(path.join(root, name), 'utf8');
const context = vm.createContext({URL});
vm.runInContext(script('shared.js') + '\n' + script('captions.js'), context);
const { Tracker } = vm.runInContext('MeetCaptions', context);
const shared = vm.runInContext('TurnScribe', context);
function replay(frames) {
  const tracker = new Tracker(), turns = new Map();
  frames.forEach((frame,i) => {
    for (const turn of tracker.read(frame.map(([node,speaker,text]) => ({node,speaker,text})), i)) turns.set(turn.seq,turn);
  });
  return [...turns.values()].map(t => [t.speaker,t.text]);
}
test('updates rolling and revised captions without duplicating punctuation changes', () => {
  assert.deepEqual(replay([
    [[1,'Sam','We start now.']], [[1,'Sam','We start now with the first topic.']],
    [[1,'Sam','the first topic. Next up is lunch.']], [[1,'Sam','Next up is lunch and coffee.']]
  ]), [['Sam','We start now with the first topic. Next up is lunch and coffee.']]);
});
test('retains a genuine repeated short reply and preserves namesakes', () => {
  assert.deepEqual(replay([[[1,'Alex','That was good']], [[1,'Alex','good']],
    [[2,'Alex','good'],[3,'Alex','Yes']]]),
    [['Alex','That was good'],['Alex','good'],['Alex','good'],['Alex','Yes']]);
});
test('handles revisions from overlapping speakers independently and keeps order', () => {
  assert.deepEqual(replay([[[1,'You','Next'],[2,'李','好']],[[1,'You','Next item'],[2,'李','好的']]]),
    [['You','Next item'],['李','好的']]);
});
test('does not backfill visible text from before Start', () => {
  const t = new Tracker(), row = text => [{node:1,speaker:'A',text}];
  assert.equal(t.read(row('Before start'),0,true).length,0);
  assert.equal(t.read(row('Before start'),1).length,0);
  assert.equal(t.read(row('Before start then we began'),2)[0].text,'then we began');
});
test('same-document meeting IDs and immutable downloads', () => {
  assert.equal(shared.roomCode('https://meet.google.com/abc-defg-hij?authuser=1'),'abc-defg-hij');
  for (const url of ['https://meet.google.com/','https://meet.google.com.evil.test/abc-defg-hij','https://meet.google.com/landing']) assert.equal(shared.roomCode(url),'');
  const draft={id:'deadbeef-1234',started:0};
  const turns=[{at:1000,speaker:'李',text:'Hello 👋'}];
  assert.ok(shared.formatText(draft,turns).includes('[00:00:01] 李\nHello 👋'));
  assert.match(shared.filename(draft),/^TurnScribe-.*deadbeef\.txt$/);
});
test('manifest and packaged scripts have only local assets and Meet access', () => {
  const m=JSON.parse(script('manifest.json'));
  assert.deepEqual(m.host_permissions,['https://meet.google.com/*']);
  assert.deepEqual(m.permissions,['alarms']);
  assert.match(m.content_security_policy.extension_pages,/connect-src 'none'/);
  const js=fs.readdirSync(root).filter(name=>name.endsWith('.js')).map(script).join('\n');
  assert.doesNotMatch(js,/\b(fetch|WebSocket|XMLHttpRequest|RTCPeerConnection|MediaRecorder|sendBeacon|getUserMedia|getDisplayMedia)\s*\(/);
  assert.doesNotMatch(js,/api\.github\.com|chrome\.storage\.sync|navigator\.clipboard|console\.log/);
  for(const f of [...Object.values(m.icons),m.background.service_worker,m.action.default_popup,...m.content_scripts[0].js]) assert.ok(fs.existsSync(path.join(root,f)),f);
});
