// node --test
const test = require('node:test'), assert = require('node:assert'), Module = require('module'), load = Module._load;
Module._load = (name, ...a) => name === 'obsidian' ? { Plugin: class {}, ItemView: class {}, PluginSettingTab: class {} } : load(name, ...a);
const { buildTree, shape, grow, apart, MAX_THEMES } = require('./main.js');

const note = (path, tags = [], frontmatter = {}) => ({ path, tags, frontmatter, created: 1 });
const names = t => t.themes.map(x => x.name), groups = t => t.groups.map(g => `${g.name}:${g.items.length}`);
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test('folders become topics and subfolders become branches', () => {
  const t = buildTree([note('A/x/1.md'), note('A/x/2.md'), note('A/y/3.md'), note('A/4.md'), note('B/5.md')]);
  assert.equal(t.way, 'folders'); assert.deepEqual(names(t), ['A', 'B']);
  assert.deepEqual(groups(t.themes[0]), ['x:2', 'y:1', 'Other notes:1']); assert.deepEqual(groups(t.themes[1]), ['Notes:1']);
});
test('tags are used when the notes are not in folders', () => {
  const t = buildTree([note('1.md', ['#Work/plan']), note('2.md', ['#work/log', '#home']), note('3.md', ['#home']), note('4.md')]);
  assert.equal(t.way, 'tags'); assert.deepEqual(names(t), ['home', 'Work', 'No topic yet']);
  assert.deepEqual(groups(t.themes[1]), ['log:1', 'plan:1']);
  assert.equal(t.themes.reduce((n, x) => n + x.notes.length, 0), 4, 'each note stands on one limb only');
});
test('a setting wins over the automatic choice', () => {
  const files = [note('A/1.md', ['#x']), note('B/2.md', ['#x'])];
  assert.deepEqual(names(buildTree(files, { by: 'tags' })), ['x']); assert.deepEqual(names(buildTree(files, { by: 'folders' })), ['A', 'B']);
});
test('a vault inside a single folder starts from the folders below it', () => {
  assert.deepEqual(names(buildTree([note('Notes/A/1.md'), note('Notes/B/2.md'), note('Notes/3.md')])), ['A', 'B', 'No topic yet']);
  assert.deepEqual(names(buildTree([note('Notes/1.md'), note('Notes/2.md')])), ['Notes']);
});
test('names with numbers come in order', () => {
  assert.deepEqual(groups(buildTree([note('A/Week 10/1.md'), note('A/Week 9/2.md'), note('B/3.md')]).themes[0]), ['Week 9:1', 'Week 10:1']);
});
test('ignored folders stay out, at any depth', () => {
  const t = buildTree([note('A/1.md'), note('Templates/2.md'), note('B/templates/3.md'), note('B/Old/4.md'), note('B/5.md')], { ignore: 'Templates, /B/Old/' });
  assert.equal(t.notes.length, 2);
});
test('too many topics share one limb, and no note is lost', () => {
  const t = buildTree(many(400, i => note(`${i}.md`, i % 9 ? [`#t${i % 60}`] : [])));
  assert.equal(t.themes.length, MAX_THEMES); assert.match(t.index.desc, /400 notes in 60 topics/); assert(names(t).includes('Everything else')); assert(names(t).includes('No topic yet'));
  assert.equal(t.themes.reduce((n, x) => n + x.notes.length, 0), 400);
});
test('the page of a topic gives its description and color', () => {
  const t = buildTree([note('A/A.md', [], { description: 'About A', color: '#ff0000' }), note('A/1.md'), note('B/2.md')]);
  assert.equal(t.themes[0].path, 'A/A.md'); assert.equal(t.themes[0].desc, 'About A'); assert.equal(t.themes[0].color, '#ff4b4b');
});
test('roots say where a note came from', () => {
  const from = source => buildTree([note('A/1.md', [], { source })]).notes[0].well;
  assert.equal(from('https://m.youtube.com/watch?v=1'), 'youtube'); assert.equal(from('https://youtu.be/1'), 'youtube');
  assert.equal(from(['https://example.com/youtube.com/']), 'web'); assert.equal(from('A book'), 'own'); assert.equal(from(undefined), 'own');
});
test('colors never repeat and stay with their topic', () => {
  const files = many(16, i => note(`T${i}/1.md`)), a = buildTree(files), colors = Object.fromEntries(a.themes.map(t => [t.id, t.color]));
  assert.equal(new Set(Object.values(colors)).size, 16);
  a.themes.forEach((x, i) => a.themes.slice(i + 1).forEach(y => assert(apart(x.color, y.color) > .08)));
  const b = buildTree(files.slice(5).concat(note('New/1.md')), { colors });
  for (const t of b.themes) if (colors[t.id]) assert.equal(t.color, colors[t.id]);
});
test('odd properties do not break it', () => {
  const t = buildTree([note('A/1.md', [], { description: 5, source: null, created: 'soon', color: 12 }), note('constructor/__proto__/2.md', ['#__proto__'])]);
  assert.equal(t.notes.length, 2); assert.deepEqual(names(t), ['A', 'constructor']);
});
test('a folder with the name of a JavaScript built-in is an ordinary topic', () => {
  const t = buildTree(['constructor', 'toString', 'valueOf', 'B'].map(d => note(`${d}/1.md`))), limbs = shape(t).limbs;
  const plain = limbs.map((l, i) => ({ ...l, id: `t${i}` })), at = m => Object.values(m.places);
  assert.deepEqual(at(grow({ limbs, seeds: {} })), at(grow({ limbs: plain, seeds: {} })));
});
for (const [title, files] of [['an empty vault', []], ['one note', [note('1.md')]], ['one folder', many(300, i => note(`A/${i}.md`))],
  ['16 folders with 12 subfolders', many(960, i => note(`T${i % 16}/s${i % 12}-${i % 3}/${i}.md`))], ['10,000 notes', many(10000, i => note(`T${i % 13}/s${i % 7}/${i}.md`))]])
  test(`the model is whole with ${title}`, () => {
    const t = buildTree(files), plan = shape(t), m = grow({ limbs: plan.limbs, seeds: {} });
    assert(!m.verts.some(Number.isNaN) && !m.leaves.some(Number.isNaN)); assert(m.nodes <= 1024, `${m.nodes} pieces`); assert(m.faces.length / 3 < 6e5, `${m.faces.length / 3} triangles`);
    plan.notes.forEach((twigs, k) => { assert.equal(twigs.reduce((n, x) => n + x.notes.length, 0), t.themes[k].notes.length); assert.equal(m.model[k].twigs.length, twigs.length); });
    const again = grow({ limbs: plan.limbs, seeds: m.places }), turn = (a, b) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 57.3;
    for (const x of t.themes) assert(turn(m.places[x.id], again.places[x.id]) < 25, `${x.name} moved`);
  });
