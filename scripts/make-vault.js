// Writes a small made-up vault to try the plugin. Usage: node scripts/make-vault.js <folder>
const fs = require('fs'), path = require('path');
const out = process.argv[2]; if (!out) { console.error('Usage: node scripts/make-vault.js <folder>'); process.exit(1); }
const VAULT = {
  Astronomy: { Stars: 'Red giants|White dwarfs|Main sequence|Binary stars|Stellar nurseries', Planets: 'Rings of Saturn|Storms of Jupiter|Water on Mars|Tidal locking', Observing: 'Choosing a telescope|Star hopping|Dark sky sites|Averted vision' },
  Cooking: { Bread: 'Sourdough starter|Hydration|Shaping a loaf|Cold proofing', Sauces: 'Emulsions|Pan sauce|Tomato base|Brown butter', Techniques: 'Searing|Braising|Knife grip|Salting early|Resting meat', Recipes: 'Mushroom risotto|Lentil soup|Roast chicken' },
  Programming: { Algorithms: 'Binary search|Dynamic programming|Hash tables|Graph traversal|Sorting', Databases: 'Indexes|Transactions|Query plans|Normal forms', Craft: 'Naming things|Small commits|Code review|Reading old code|Debugging log', Web: 'Caching headers|Event loop|Accessibility tree' },
  Music: { Theory: 'Circle of fifths|Modes|Voice leading|Secondary dominants', Guitar: 'Barre chords|Travis picking|Alternate tunings|Practice routine', Listening: 'Kind of Blue|String quartets|Bossa nova' },
  History: { Ancient: 'Bronze Age collapse|Library of Alexandria|Roman roads|Silk Road', Modern: 'Printing press|Steam engine|Space race|Containers that changed trade' },
  Garden: { Soil: 'Compost|Mulch|Soil pH|Worms', Plants: 'Tomatoes|Basil|Lavender|Climbing beans|Garlic', Calendar: 'First frost|Seed starting|Autumn pruning' },
  Books: { Fiction: 'The Left Hand of Darkness|Invisible Cities|Frankenstein|Solaris', Essays: 'On walking|On noticing|Letters to a young poet', Reading: 'How to take notes|Books to reread' },
  Design: { Type: 'Line length|Pairing typefaces|Optical size|Hierarchy', Color: 'Contrast|Palettes from photos|Color and light', Layout: 'Grids|White space|Reading order' },
  Travel: { Places: 'Kyoto in autumn|Lisbon by tram|Patagonia|Night trains', Planning: 'Packing list|Slow travel|Offline maps' },
  Health: { Sleep: 'Morning light|Caffeine timing|Wind down', Movement: 'Easy runs|Hip mobility|Strength basics|Walking meetings' },
};
const ABOUT = { Astronomy: 'What is up there and how to look at it', Cooking: 'Things that made dinner better', Programming: 'Ideas worth keeping from work and study', Music: 'Playing, theory and records', Garden: 'What grows, when, and why it died' };
let i = 0;
const write = (dir, name, props, body) => { fs.mkdirSync(path.join(out, dir), { recursive: true }); fs.writeFileSync(path.join(out, dir, `${name}.md`), `---\n${Object.entries(props).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n\n# ${name}\n\n${body}\n`); };
for (const [topic, subs] of Object.entries(VAULT)) {
  if (ABOUT[topic]) write(topic, topic, { description: ABOUT[topic] }, 'Start here.');
  for (const [sub, names] of Object.entries(subs)) names.split('|').forEach((name, k, all) => {
    const props = { created: `2026-${String(1 + i % 12).padStart(2, '0')}-${String(1 + i * 7 % 28).padStart(2, '0')}`, tags: `[${topic.toLowerCase()}/${sub.toLowerCase()}]` };
    if (i % 5 === 1) props.source = `https://example.com/${name.toLowerCase().replace(/\W+/g, '-')}`;
    if (i % 7 === 2) props.source = 'https://www.youtube.com/watch?v=example';
    write(`${topic}/${sub}`, name, props, `A made-up note, only here to grow the tree. See also [[${all[(k + 1) % all.length]}]].`); i++;
  });
}
console.log(`${i} notes in ${path.resolve(out)}`);
