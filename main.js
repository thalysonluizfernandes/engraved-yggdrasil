/* Engraved Yggdrasil: your vault as one engraved tree, in 3D. No libraries, no network, no build step.
   Each topic (a folder or a tag) is a great limb that starts in the ground and winds around the others to
   make the trunk. Each subfolder or nested tag is a branch of that limb, each note a twig with small leaves,
   and the colored leaves at the tip are the topic. The three families of roots say where the notes came from.
   The model is built once, in a worker. A frame is drawn only while something moves. */
'use strict';
const obsidian = require('obsidian');
const { ItemView, Keymap, Setting, debounce, getAllTags } = obsidian;

const VIEW = 'engraved-yggdrasil';
const DEFAULTS = { by: 'auto', ignore: 'Templates, Attachments', dome: {}, colors: {} };
const WELLS = [['web', 'Web'], ['youtube', 'YouTube'], ['own', 'Your notes']]; // left, middle, right
const LOOSE = '~loose', REST = '~rest'; // notes without a topic, and the small topics that did not fit
const extra = id => id === LOOSE || id === REST;
const INK = '#ece9df'; // also the color of a limb without a topic
const MAX_THEMES = 16, MIN_LIMBS = 7; // more topics than this would be noise; fewer limbs would not make a trunk
const MAX_TWIGS = 150, MIN_TWIGS = 8; // above the first, one twig stands for several notes; a small topic still gets a whole branch

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const base = p => p.split('/').pop().replace(/\.md$/, '');
const order = new Intl.Collator(undefined, { numeric: true }).compare, byName = (a, b) => order(a.name, b.name);
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------- vault -> tree ----------

/** Web Clipper and most templates keep the address of the original page in one of these properties. */
const wellOf = (fm) => {
  const at = [fm.source, fm.url, fm.link].flat().map(String).find(x => /^https?:\/\//i.test(x)) || '';
  return /^https?:\/\/([\w-]+\.)*(youtube\.com|youtu\.be)\//i.test(at) ? 'youtube' : at ? 'web' : 'own';
};

/** files: [{ path, frontmatter, tags, created }]. by: 'auto', 'folders' or 'tags'. ignore: folder names, with commas.
    colors: { topic id: color it had last time }. */
const buildTree = (files, { by = 'auto', ignore = '', colors = {} } = {}) => {
  const skip = String(ignore).toLowerCase().split(',').map(x => x.trim().replace(/^\/+|\/+$/g, '')).filter(Boolean);
  const notes = files.filter(f => !skip.some(s => `/${f.path.toLowerCase()}`.includes(`/${s}/`))).map(({ path, frontmatter, tags, created }) => {
    const fm = frontmatter || {};
    return { path, name: base(path), desc: String(fm.description || ''), color: fm.color, dirs: path.split('/').slice(0, -1),
      tags: (tags || []).map(t => t.replace(/^#/, '').split('/')), created: Date.parse(fm.created) || created || 0, well: wellOf(fm) };
  });

  // A vault that keeps everything inside one folder starts from the folders below it.
  let depth = 0;
  while (notes.length && notes.every(n => n.dirs[depth] !== undefined && n.dirs[depth] === notes[0].dirs[depth]) && notes.some(n => n.dirs.length > depth + 1)) depth++;
  const inFolder = notes.filter(n => n.dirs.length > depth), folders = new Set(inFolder.map(n => n.dirs[depth]));
  const way = by !== 'auto' ? by : (folders.size > 1 && inFolder.length * 2 >= notes.length) || !notes.some(n => n.tags.length) ? 'folders' : 'tags';
  const keys = n => way === 'tags' ? n.tags : n.dirs.length > depth ? [n.dirs.slice(depth)] : []; // [topic, subtopic, ...]

  const found = new Map();
  const topic = (id, name) => { if (!found.has(id)) found.set(id, { id, name, path: null, desc: '', color: null, groups: new Map() }); return found.get(id); };
  const put = (t, id, name, n) => { if (!t.groups.has(id)) t.groups.set(id, { name, items: new Set() }); t.groups.get(id).items.add(n); };
  for (const n of notes) for (const [a, b] of keys(n)) put(topic(a.toLowerCase(), a), b ? b.toLowerCase() : '', b || '', n);

  // The small topics share one limb when there are too many.
  const size = t => new Set([...t.groups.values()].flatMap(g => [...g.items])).size;
  const loose = notes.filter(n => !keys(n).length), all = [...found.values()].sort((a, b) => size(b) - size(a) || a.id.localeCompare(b.id));
  const room = MAX_THEMES - (loose.length ? 1 : 0), kept = all.length > room ? all.slice(0, room - 1) : [...all];
  if (kept.length < all.length) {
    const rest = { ...topic(REST, 'Everything else'), desc: 'The smaller topics, together' };
    for (const t of all.slice(kept.length)) for (const g of t.groups.values()) for (const n of g.items) put(rest, t.id, t.name, n);
    kept.push(rest);
  }
  if (loose.length) { const t = { ...topic(LOOSE, 'No topic yet'), desc: way === 'tags' ? 'Notes without a tag' : 'Notes outside any folder' }; for (const n of loose) put(t, '', '', n); kept.push(t); }

  const here = new Set(kept.map(t => t.id));
  for (const n of notes) { const own = keys(n).map(k => k[0].toLowerCase()); n.theme = own.find(id => here.has(id)) || (own.length ? REST : LOOSE); }

  const themes = kept.map(t => {
    // A note with the name of the topic is its page: it can bring a description and a color.
    const page = extra(t.id) ? null : notes.find(n => n.name.toLowerCase() === t.id && (way === 'tags' || n.dirs.length === depth || (n.dirs[depth] || '').toLowerCase() === t.id));
    const many = t.groups.size > 1;
    const groups = [...t.groups].map(([id, g]) => ({ id, name: id ? g.name : many ? 'Other notes' : 'Notes', items: [...g.items].sort(byName) }))
      .sort((a, b) => !a.id - !b.id || byName(a, b)).map(({ name, items }) => ({ name, items }));
    const place = new Map(); groups.forEach((g, i) => g.items.forEach(n => { if (!place.has(n.path)) place.set(n.path, i); }));
    return { id: t.id, name: t.name, path: page ? page.path : null, desc: page && page.desc || t.desc, color: page && /^#[0-9a-f]{6}$/i.test(page.color || '') ? page.color : null, groups, count: place.size,
      notes: notes.filter(n => n.theme === t.id).sort((a, b) => place.get(a.path) - place.get(b.path) || byName(a, b)) }; // a subtopic stays together on the branch
  });

  const wells = WELLS.map(([id, name]) => {
    const groups = themes.map(t => ({ name: t.name, items: t.notes.filter(n => n.well === id).sort(byName) })).filter(g => g.items.length).sort((a, b) => b.items.length - a.items.length);
    return { id, name, well: true, groups, count: groups.reduce((s, g) => s + g.items.length, 0), desc: id === 'own' ? 'Notes without a source address' : 'Notes that keep the address of their source' };
  });
  // The index: every topic in one list, and the newest notes.
  const recent = [...notes].sort((a, b) => b.created - a.created || byName(a, b)).slice(0, 20);
  const index = { id: '~index', name: 'Index', index: true, desc: `${count(notes.length, 'note', 'notes')} in ${count(all.length, 'topic', 'topics')}`,
    count: notes.length, groups: recent.length ? [{ name: 'Newest notes', items: recent }] : [], rows: [...themes].sort((a, b) => b.count - a.count || byName(a, b)) };
  distinct(themes, colors);
  return { themes, notes, wells, index, way };
};

/** One color per topic, never repeated. A topic keeps the color it already had; a new one takes the free color
    closest to the one in its page. The first ten are the clearest ones; the others come in when those run out. */
const PALETTE = ['#ff4b4b', '#ff9836', '#ffe04a', '#b4f03a', '#35e06f', '#1fdcc4', '#4ac4ff', '#4a78ff', '#9a68ff', '#ff5cd0', '#ffb7a3', '#c79a5b', '#d9c7ff', '#8fae6b', '#b0476f', '#7fa8b8'];
const oklab = hex => {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); });
  const l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
  return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s];
};
const apart = (a, b) => { const p = oklab(a), q = oklab(b); return Math.hypot((p[0] - q[0]) * .8, p[1] - q[1], p[2] - q[2]); };
const distinct = (themes, saved = {}) => {
  const free = [...PALETTE], real = themes.filter(t => !extra(t.id)), take = (t, c) => { t.color = c; free.splice(free.indexOf(c), 1); };
  for (const t of themes) if (extra(t.id)) t.color = INK;
  const fresh = real.filter(t => { if (t.color || !free.includes(saved[t.id])) return true; take(t, saved[t.id]); return false; });
  for (const t of fresh.sort((a, b) => !a.color - !b.color)) { // the ones that ask for a color choose first
    const cost = c => (t.color ? apart(t.color, c) : 0) + (PALETTE.indexOf(c) > 9 ? .15 : 0);
    take(t, free.reduce((a, b) => cost(b) < cost(a) ? b : a));
  }
};

/** What the model needs to know: how many twigs each limb has and to which subtopic each one belongs.
    A vault with few topics gets bare limbs, so there is always a trunk. */
const shape = (tree) => {
  const per = Math.max(1, Math.ceil(tree.notes.length / MAX_TWIGS)), notes = [];
  const limbs = tree.themes.map(t => {
    const place = new Map(), groups = Math.max(1, Math.min(12, t.groups.length)), twigs = [];
    t.groups.forEach((g, i) => g.items.forEach(x => { if (!place.has(x.path)) place.set(x.path, Math.min(i, groups - 1)); }));
    for (let g = 0; g < groups; g++) { const own = t.notes.filter(n => (place.get(n.path) ?? groups - 1) === g); for (let i = 0; i < own.length; i += per) twigs.push({ group: g, notes: own.slice(i, i + per) }); }
    for (let g = 0; twigs.length < Math.max(MIN_TWIGS, groups * 2); g++) twigs.push({ group: g % groups, notes: [] });
    notes.push(twigs);
    return { id: t.id, groups, twigs: twigs.map(x => x.group) };
  });
  while (limbs.length < MIN_LIMBS) limbs.push({ id: `~bare${limbs.length}`, groups: 2, twigs: [0, 0, 0, 0, 1, 1, 1, 1] });
  return { limbs, notes };
};

// ---------- the model ----------
/** Models the whole tree. Runs in a worker, so everything it needs is inside.
    limbs: [{ id, twigs: [group number of each twig], groups: how many }], seeds: { theme id: direction on the crown }.
    Units: the crown is about 9 wide, the ground is y = 0, the front is +z. */
const grow = ({ limbs, seeds }) => {
  let seed = 77;
  const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const some = k => (rnd() * 2 - 1) * k, lerp = (a, b, t) => a + (b - a) * t;
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), mid = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.sqrt(dot(a, a)), unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const RX = 4.5, RY = 4.5, RZ = 4.1, CY = 2.65, UP = [0, 1, 0];
  const crown = (u, k) => [u[0] * RX * k, CY + u[1] * RY * k, u[2] * RZ * k];
  const verts = [], faces = [], leaves = [];
  let nodes = 0;

  // ----- curves and tubes
  const through = (c, n) => { // smooth curve through its points
    const out = [], last = c.length - 1;
    for (let i = 0; i <= n; i++) {
      const f = i / n * last, a = Math.min(last - 1, Math.floor(f)), t = f - a, p0 = c[Math.max(0, a - 1)], p1 = c[a], p2 = c[a + 1], p3 = c[Math.min(last, a + 2)];
      out.push([0, 1, 2].map(k => .5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t)));
    }
    return out;
  };
  const bend = (a, b, c, d, n, wild, least = .1) => { // a branch that leaves along b and arrives along c, in soft curves: never a ruler, never an elbow
    const axis = unit(sub(d, a)), s1 = unit(cross(axis, Math.abs(axis[1]) > .9 ? [1, 0, 0] : UP)), s2 = cross(axis, s1), p1 = rnd() * 6.3, p2 = rnd() * 6.3, fine = n > 12 ? .3 : 0, turns = Math.min(8, n * .62);
    const soft = path => { for (let k = 0; wild && k < 3; k++) path = path.map((p, i) => i && i < n ? mid(p, mid(path[i - 1], path[i + 1], .5), .6) : p); return path; };
    const draw = k => soft(Array.from({ length: n + 1 }, (_, i) => {
      const t = i / n, u = 1 - t, e = Math.sin(t * 3.14159) * k;
      const p = [0, 1, 2].map(q => u * u * u * a[q] + 3 * u * u * t * b[q] + 3 * u * t * t * c[q] + t * t * t * d[q]);
      return add(add(p, s1, (Math.sin(t * turns + p1) + fine * Math.sin(t * 15 + p2)) * e), s2, (Math.sin(t * turns * .8 + p2) + fine * Math.sin(t * 13 + p1)) * e);
    }));
    const sway = path => { let far = 0; for (const p of path) { const v = sub(p, a); far = Math.max(far, len(add(v, axis, -dot(v, axis)))); } return far / len(sub(d, a)); };
    let path = draw(wild); for (let k = 0; wild && k < 7 && sway(path) < least; k++) path = draw(wild = Math.min(wild * 1.3, .24 * len(sub(d, a))));
    return path;
  };
  const ease = (path, thick, from = 1) => { // no turn tighter than the wood is thick: a thick piece that folds looks cut
    const n = path.length - 1;
    for (let k = 0, moved = true; moved && k < 80; k++) { moved = false; for (let i = from; i < n; i++) { const a = sub(path[i], path[i - 1]), b = sub(path[i + 1], path[i]); if (len(sub(unit(b), unit(a))) * thick(i / n) * 2.4 > (len(a) + len(b)) / 2) { path[i] = mid(path[i], mid(path[i - 1], path[i + 1], .5), .5); moved = true; } } }
    return path;
  };
  const slope = (p, i) => unit(sub(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)]));
  /** thick(q): radius along the branch; knot: how gnarled its skin is; t0, t1: when it grows. */
  const tube = (path, thick, sides, node, t0, t1, knot = 0) => {
    let side = null, v = rnd() * 20; const first = verts.length / 15, k1 = rnd() * 6.3, k2 = rnd() * 6.3;
    path.forEach((p, i) => {
      const T = slope(path, i), q = i / (path.length - 1);
      side = side ? unit(sub(side, [T[0] * dot(side, T), T[1] * dot(side, T), T[2] * dot(side, T)])) : unit(cross(T, Math.abs(T[1]) > .9 ? [1, 0, 0] : UP));
      const other = cross(T, side); if (i) v += len(sub(p, path[i - 1]));
      const r0 = thick(q) * (1 + knot * .5 * Math.sin(v * 3.1 + k1) + knot * .3 * Math.sin(v * 7.3 + k2));
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * 6.283185, c = Math.cos(a), s = Math.sin(a), D = [side[0] * c + other[0] * s, side[1] * c + other[1] * s, side[2] * c + other[2] * s];
        const l1 = 3 * a + v * 1.7 + k1, l2 = 5 * a - v * 2.3 + k2, r = r0 * (1 + knot * (.62 * Math.sin(l1) + .42 * Math.sin(l2))), tilt = knot * (1.86 * Math.cos(l1) + 2.1 * Math.cos(l2));
        const around = [other[0] * c - side[0] * s, other[1] * c - side[1] * s, other[2] * c - side[2] * s], N = unit(add(D, around, -tilt));
        verts.push(p[0], p[1], p[2], D[0], D[1], D[2], N[0], N[1], N[2], r, j / sides, v, lerp(t0, t1, q), node.call ? node(q) : node, r0);
      }
    });
    const ring = sides + 1;
    for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < sides; j++) { const a = first + i * ring + j, b = a + ring; faces.push(a, a + 1, b, b, a + 1, b + 1); }
  };
  const KEEP = .25; // added to a piece number: never thinned out in front of the reader
  const taper = (a, b, k = 1) => q => lerp(a, b, Math.pow(q, k));

  // ----- small leaves at the end of a twig
  const sprig = (p, dir, count, size, node, t, hue = -1) => {
    const s1 = unit(cross(dir, Math.abs(dir[1]) > .9 ? [1, 0, 0] : UP)), s2 = cross(dir, s1), turn = rnd() * 6.3;
    for (let i = 0; i < count; i++) {
      const a = turn + i * 2.4, open = i ? .75 + rnd() * .5 : some(.2), out = [s1[0] * Math.cos(a) + s2[0] * Math.sin(a), s1[1] * Math.cos(a) + s2[1] * Math.sin(a), s1[2] * Math.cos(a) + s2[2] * Math.sin(a)];
      const axis = unit(add([dir[0] * Math.cos(open), dir[1] * Math.cos(open), dir[2] * Math.cos(open)], out, Math.sin(open))), l = size * (.8 + rnd() * .4), flat = unit(cross(axis, add(out, [some(.6), some(.6), some(.6)])));
      const at = add(p, dir, -Math.ceil(i / 2) * size * .36);
      leaves.push(at[0], at[1], at[2], axis[0] * l, axis[1] * l, axis[2] * l, flat[0] * l * .27, flat[1] * l * .27, flat[2] * l * .27, node, t, hue, rnd());
    }
  };

  /** A soft tuft: small leaves around a point, all pointing away from the twig. */
  const tuft = (p, dir, count, size, wide, node, t) => {
    for (let i = 0; i < count; i++) {
      const o = unit([some(1), some(1), some(1)]), go = unit(add(add(o, dir, .9), UP, .25)), l = size * (.75 + rnd() * .5), at = add(add(p, o, wide * Math.cbrt(rnd())), dir, wide * .35), flat = unit(cross(go, [some(1), some(1), some(1)]));
      leaves.push(at[0], at[1], at[2], go[0] * l, go[1] * l, go[2] * l, flat[0] * l * .3, flat[1] * l * .3, flat[2] * l * .3, node, t, -1, rnd());
    }
  };

  // ----- the crown is shared out: each theme gets a patch as big as what it knows
  const total = limbs.reduce((n, l) => n + l.twigs.length, 0), K = limbs.length, dome = (n, low) => Array.from({ length: n }, (_, i) => { const y = lerp(.98, low, (i + .5) / n), r = Math.sqrt(1 - y * y), a = i * 2.399963 + .7; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
  const share = (points, centres, room, rounds) => { // nearest centre that still has room
    let owner = [];
    for (let k = 0; k < rounds; k++) {
      const pairs = []; points.forEach((p, i) => centres.forEach((c, j) => pairs.push([-dot(p, c), i, j]))); pairs.sort((a, b) => a[0] - b[0]);
      const left = room.slice(); owner = new Array(points.length).fill(-1);
      for (const [, i, j] of pairs) if (owner[i] < 0 && left[j] > 0) { owner[i] = j; left[j]--; }
      centres = centres.map((c, j) => { const s = [0, 0, 0]; let n = 0; points.forEach((p, i) => { if (owner[i] === j) { s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; n++; } }); return n ? unit(s) : c; });
    }
    return { owner, centres };
  };
  const points = dome(total, -.2), fresh = dome(K, -.04).reverse(), last = id => seeds && Object.hasOwn(seeds, id) ? seeds[id] : null, taken = limbs.map(l => last(l.id)).filter(Boolean);
  const bySize = limbs.map((l, i) => i).sort((a, b) => limbs[b].twigs.length - limbs[a].twigs.length), start = [];
  for (const i of bySize) { const known = last(limbs[i].id); if (known) { start[i] = known; continue; } // a new theme takes the emptiest place
    fresh.sort((a, b) => Math.max(-1, ...taken.map(t => dot(a, t))) - Math.max(-1, ...taken.map(t => dot(b, t)))); start[i] = fresh.shift(); taken.push(start[i]); }
  const patch = share(points, start, limbs.map(l => l.twigs.length), 9), places = {};
  limbs.forEach((l, i) => { places[l.id] = patch.centres[i]; });

  // ----- trunk: the limbs themselves, wound around each other in both directions
  const heart = y => [.14 * Math.sin(y * 1.25), y, .1 * Math.sin(y * .9 + 1)], trunk = nodes++;
  tube(through([[.3, -2.05, .2], [-.12, -1.25, .1], [.08, -.5, 0], heart(.3), heart(1), heart(2), heart(3.2)], 44), q => q < .42 ? lerp(.012, .74, Math.pow(q / .42, 1.5)) : lerp(.74, .26, Math.pow((q - .42) / .58, .8)) * Math.sqrt(1 - Math.pow(q, 9)), 22, trunk, 0, .3, .075); // it ends in a root of its own
  const most = Math.max(1, ...limbs.map(l => l.twigs.length)), turnOrder = limbs.map((l, i) => i).sort((a, b) => Math.atan2(patch.centres[a][2], patch.centres[a][0]) - Math.atan2(patch.centres[b][2], patch.centres[b][0]));
  const model = limbs.map(() => null);
  turnOrder.forEach((k, rank) => {
    const limb = limbs[k], c = patch.centres[k], wide = Math.hypot(c[0], c[2]), az = Math.atan2(c[2], c[0]), way = rank % 2 ? 1 : -1, node = nodes++;
    const R = .17 + .16 * Math.sqrt(limb.twigs.length / most), high = lerp(1.55, 3, Math.min(1, Math.max(0, c[1] * 1.15))) + some(.12), wind = way * (way > 0 ? 2.3 + rnd() * .8 : 1.4 + rnd() * .6), layer = way > 0 ? .5 : .36;
    const at = (y, ro) => { const a = az - way * .75 - wind * (1 - y / high), h = heart(y); return [h[0] + Math.cos(a) * ro, y, h[2] + Math.sin(a) * ro]; };
    const flat = [Math.cos(az), 0, Math.sin(az)], across = [-Math.sin(az), 0, Math.cos(az)], exit = at(high, layer * 1.12), tip = crown(c, .82), far = len(sub(tip, exit));
    const go = unit(add([flat[0] * wide, 0, flat[2] * wide], UP, .3 + Math.max(0, c[1]) * 1.1)), arc = bend(exit, add(exit, go, far * .42), add(add(tip, unit(sub(tip, [0, CY - .8, 0])), -far * .3), UP, .12), tip, 5, 0);
    const deep = 1.1 + rnd() * 1.5, low = -.25 - 1.75 * Math.sqrt(1 - Math.pow(deep / 4.1, 2)) * (.55 + rnd() * .4), foot = (y, ro, turn) => { const p = at(0, ro), a = Math.atan2(p[2], p[0]) + turn; return [Math.cos(a) * ro, y, Math.sin(a) * ro]; };
    const path = through([foot(low, deep, some(.3)), foot(low * .42, deep * .72, some(.25)), foot(-.12, .74, 0), at(high * .35, layer + .1), at(high * .7, layer), exit, ...arc.slice(1)], 90);
    const w1 = rnd() * 6.3, w2 = rnd() * 6.3;
    for (let i = 48; i < 90; i++) { const q = (i - 48) / 42, e = Math.min(1, q * 3) * Math.min(1, (1 - q) * 5); path[i] = add(add(path[i], across, (Math.sin(q * 11 + w1) * .19 + Math.sin(q * 25 + w2) * .06) * e), UP, (Math.sin(q * 9 + w2) * .16 + Math.sin(q * 21 + w1) * .05) * e); }
    const thick = q => q < .25 ? lerp(.012, R * 1.25, Math.pow(q / .25, .9)) : q < .5 ? lerp(R * 1.25, R, (q - .25) / .25) : lerp(R, R * .13, Math.pow((q - .5) / .5, .72));
    ease(path, thick, 50); tube(path, thick, 18, q => (q < .3 ? trunk : node) + KEEP, 0, .62, .1); // under the bark it belongs to the trunk: only the branch lights up

    // subtopics: one branch each, inside the patch of the theme
    const mine = points.filter((p, i) => patch.owner[i] === k), counts = Array.from({ length: limb.groups }, (_, g) => limb.twigs.filter(x => x === g).length);
    const spread = counts.map((n, g) => { const a = g / counts.length * 6.283 + k, s1 = unit(cross(c, UP)), s2 = cross(c, s1); return unit(add(add(c, s1, Math.cos(a) * .3), s2, Math.sin(a) * .3)); });
    const parts = share(mine, spread, counts, 6), subs = [], twigs = new Array(limb.twigs.length), waiting = counts.map((n, g) => limb.twigs.map((x, i) => x === g ? i : -1).filter(i => i >= 0));
    counts.forEach((count, g) => {
      const goal = crown(parts.centres[g], .84), own = nodes++; subs.push(own);
      let best = 52, gap = 1e9; for (let i = 52; i < 87; i++) { const to = sub(goal, path[i]), d = len(to) + Math.max(0, .55 - dot(slope(path, i), unit(to))) * 6; if (d < gap) { gap = d; best = i; } } // where it can leave without turning back
      best = Math.max(50, best - 7); const from = path[best], T = slope(path, best), L = len(sub(goal, from)), r = Math.min(thick(best / 90) * .78, .04 + .03 * Math.sqrt(count));
      const line = bend(from, add(from, T, L * .4), add(goal, unit(sub(goal, [0, CY, 0])), -L * .25), goal, 26, .07 + L * .08, L > 1.5 ? .2 : .13);
      tube(line, taper(r, Math.max(.016, r * .22), .8), 10, own, lerp(0, .62, best / 90), .78, .1);
      mine.forEach((p, i) => {
        if (parts.owner[i] !== g) return;
        const me = waiting[g].shift(), end = crown(p, .92 + rnd() * .12), id = nodes++; twigs[me] = id;
        let b = 5, d0 = 1e9; for (let q = 5; q <= 26; q++) { const d = len(sub(line[q], end)); if (d < d0) { d0 = d; b = q; } } b = Math.max(4, b - 5);
        const s = line[b], l = len(sub(end, s)), out = unit(sub(end, [0, CY - 1.2, 0])), shoot = bend(s, add(s, slope(line, b), l * .45), add(end, out, -l * .3), end, 14, .05 + l * .06), t0 = lerp(.5, .78, b / 26);
        const w = Math.min(r * .6, .042), thin = q => lerp(w, .009, Math.pow(q / 14, .8)); tube(shoot, taper(w, .009, .8), 5, id, t0, .92);
        tuft(end, slope(shoot, 14), 17, .145, .21, id, .93);
        for (const q of [3, 5, 7, 9, 11]) { // side shoots: some bare, the outer ones with leaves
          const f = shoot[q], go = unit(add(add(slope(shoot, q), out, .3 + rnd() * .5), [some(1), some(.8), some(1)])), far = (q > 8 ? .32 : .4) + rnd() * .3, e = add(f, go, far), tw = bend(f, add(f, slope(shoot, q), far * .4), add(add(e, go, -far * .3), UP, some(.12)), e, 7, .035), when = lerp(t0, .92, q / 14);
          tube(tw, taper(thin(q) * .6, .006), 4, id, when, .94); if (q > 6) tuft(e, slope(tw, 7), 11, .135, .16, id, .95);
        }
      });
    });
    // the theme itself: a sprig of colored leaves, at the outermost point of its limb
    const face = crown(c, 1.03), last = slope(path, 90), end = path[90], bridge = bend(end, add(end, last, .25), add(face, unit(sub(face, [0, CY, 0])), -.25), face, 8, .04);
    tube(bridge, taper(R * .13, .012), 7, node + KEEP, .62, .86); sprig(face, slope(bridge, 8), Math.max(4, Math.min(9, limb.groups)), .33, node, .96, k);
    model[k] = { node, subs, twigs, face: add(face, slope(bridge, 8), .12) };
  });

  // ----- roots: three families, one for each source
  const REACH = 4.1, bowl = r => -.12 - 2.08 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.min(r, REACH) / REACH, 2))), roots = [], close = f => q => f(q) * Math.sqrt(1 - Math.pow(q, 7)), base = ro => 1.25 * Math.exp(-(ro - .4) * 1.5) - .03;
  const turnTo = (T, a) => [T[0] * Math.cos(a) - T[2] * Math.sin(a), 0, T[0] * Math.sin(a) + T[2] * Math.cos(a)], great = [];
  const fork = (path, q, thick, way, l, sag, node, when, deep) => { // roots divide as branches do, always further out and down
    const s = path[q], T = slope(path, q), side = deep % 2 ? 1 : -1, go = unit(add(add(turnTo(T, side * (.4 + rnd() * .5)), [0, T[1], 0]), UP, -sag)), e = add(s, go, l), out = Math.hypot(e[0], e[2]);
    if (out > REACH) { e[0] *= REACH / out; e[2] *= REACH / out; } e[1] = Math.max(e[1], bowl(out));
    const line = bend(s, add(s, T, l * .4), add(add(e, go, -l * .25), UP, l * .1), e, thick > .035 ? 13 : 9, .03 + l * .06); tube(line, close(taper(thick, .008, .8)), thick > .035 ? 7 : 4, node, when, .56, .08);
    if (thick > .035) for (const z of [4, 6, 9]) fork(line, z, thick * .5, way, l * .5, sag + .15, node, when + .02, z);
  };
  [210, 90, 330].forEach((deg, g) => {
    const node = nodes++; roots.push(node);
    for (let i = 0; i < 7; i++) great.push({ node, a: (deg + (i - 3) * 17.1 + some(4)) / 57.3, L: (i % 2 ? 2.3 : 3.2) + rnd() * .95, R: .25 + rnd() * .09, f1: rnd() * 6.3, f2: rnd() * 6.3, up: rnd() < .5 });
    // thin ones fan out under the ground, from the trunk to the edge of the bowl
    for (let i = 0; i < 16; i++) {
      const a = (deg + (i - 7.5) * 7.5 + some(4)) / 57.3, end = .25 + 3.65 * Math.sqrt(((i * 5 % 16) + rnd()) / 16.5), way = [Math.cos(a), 0, Math.sin(a)], across = [-Math.sin(a), 0, Math.cos(a)], p = (ro, y, k) => add(add([0, y, 0], way, ro), across, k), sway = some(.3), low = bowl(end), thick = .085 + rnd() * .06;
      const path = through([p(.3, .1, 0), p(end * .42 + .2, -.16, sway * .5), p(end * .74 + .08, low * .36, -sway * .6), p(end * .95, low * .74, sway * .7), p(end, low, sway)], 30);
      tube(path, close(taper(thick, .012, .75)), 9, node, .1, .55, .1);
      [7, 11, 15, 19, 23].forEach((q, j) => fork(path, q, thick * .55 * (1 - q / 40), way, .5 + rnd() * .5, .35, node, .3, j));
    }
  });
  const swing = (g, ro) => Math.min(1, Math.max(0, ro - .5)) * (Math.sin(ro * 1.9 + g.f1) * .24 + Math.sin(ro * 4.3 + g.f2) * .08);
  for (const g of great) {
    const at = ro => { const k = ro / g.L, a = g.a + swing(g, ro) / ro; return [Math.cos(a) * ro, base(ro) + .03 + (Math.sin(ro * 2.9 + g.f2) * .07 + Math.sin(ro * 6.1 + g.f1) * .03) * Math.min(1, ro - .3) + (g.up ? .14 : -.55) * Math.pow(k, 5), Math.sin(a) * ro]; };
    const path = through(Array.from({ length: 13 }, (_, j) => at(.3 + (g.L - .3) * j / 12)), 46), body = q => lerp(g.R, .045, Math.pow(q, .85)) * Math.min(1, .15 + q * 7) * (1 + .14 * Math.sin(q * 19 + g.f1) + .08 * Math.sin(q * 37 + g.f2));
    ease(path, body, 6); tube(path, close(body), 14, g.node + KEEP, 0, .5, .12);
    [20, 26, 31, 36, 41].forEach((q, j) => fork(path, q, body(q / 46) * .55, null, .7 + rnd() * .7, .12 + rnd() * .5, g.node, lerp(0, .5, q / 46), j));
  }
  return { verts: new Float32Array(verts), faces: new Uint32Array(faces), leaves: new Float32Array(leaves), model, roots, wells: [210, 90, 330].map(d => [Math.cos(d / 57.3) * 2, -2.32, Math.sin(d / 57.3) * 2]), places, nodes };
};

/** The sky: loose stars around the tree, in space with it. Nothing here faces the reader: whatever does not turn
    with the tree looks like a backdrop. */
const sky = () => {
  let seed = 5; const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; }, out = [];
  for (let i = 0; i < 5200; i++) { const y = -.62 + 1.62 * rnd(), a = rnd() * 6.283185, k = Math.sqrt(1 - y * y), deep = .8 + rnd() * .42; out.push(Math.cos(a) * k * deep, y * deep, Math.sin(a) * k * deep, .009 + Math.pow(rnd(), 5) * .034); } // at many depths, so they never draw an edge
  return new Float32Array(out);
};

/** Work that would hold the screen goes to a worker; without one, it runs here. */
const away = (fn, arg, moves) => {
  return new Promise(done => {
    let worker, url;
    const end = x => { if (worker) worker.terminate(); if (url) URL.revokeObjectURL(url); done(x); };
    try {
      url = URL.createObjectURL(new Blob([`const f = ${fn}; onmessage = e => { const r = f(e.data); postMessage(r, (${moves})(r)); };`], { type: 'text/javascript' }));
      worker = new Worker(url);
      worker.onmessage = e => end(e.data);
      worker.onerror = e => { e.preventDefault(); end(fn(arg)); };
      worker.postMessage(arg);
    } catch { end(fn(arg)); }
  });
};

// ---------- the engraving ----------
const LIT = `uniform sampler2D uLit; uniform float uSap, uDim; float litOf(float node, float t) { return texelFetch(uLit, ivec2(int(node + .5), 0), 0).r * smoothstep(t - .04, t + .02, uSap); }`;
/* From any side the middle of the crown stays open: thin wood and leaves that would stand
   between the reader and the trunk draw back, and grow again as they turn away. A lit subject is always whole. */
const CLEAR = `uniform vec2 uEye; float clearing(vec3 p) {
  float f = dot(p.xz / max(length(p.xz), .001), uEye) * smoothstep(.5, 1.3, length(p.xz));
  return 1. - smoothstep(.52, .86, f) * smoothstep(6., 4.7, p.y) * step(.15, p.y);
}`;
const WOOD = [`#version 300 es
precision highp float;
in vec3 aC, aD, aN; in vec4 aI; in vec2 aX;
uniform mat4 uClip; uniform mat3 uTurn; uniform float uGrow, uRim, uPx, uFar; ${LIT} ${CLEAR}
out vec3 vN; out vec4 vI; out float vFade; flat out float vNode;
void main() {
  float grown = smoothstep(0., .07, uGrow * 1.08 - aI.w), kind = fract(aX.x + .01);
  vec3 C = aC, D = aD, N = aN;
  if (kind < .15) { float left = mix(mix(1., clearing(aC), smoothstep(.13, .06, aI.x)), 1., litOf(aX.x, aI.w)); grown *= left < .3 ? 0. : left; } // no threads left behind
  vec4 c = uClip * vec4(C, 1.);
  float px = uPx / c.w, r = aI.x * grown;
  gl_Position = uClip * vec4(C + D * (r + uRim / px * step(.002, r)), 1.);
  vN = uTurn * N; vI = vec4(aX.y * grown * px, aI.y, aI.z, aI.w); vFade = clamp((c.w - uFar + 3.6) / 7.2, 0., 1.); vNode = aX.x;
}`, `#version 300 es
precision highp float;
in vec3 vN; in vec4 vI; in float vFade; flat in float vNode;
uniform float uRim, uPx, uFar; uniform vec3 uInk, uColor; ${LIT}
out vec4 o;
float bump(vec2 p) { return sin(p.x * 1.7 + sin(p.y * 1.3)) * sin(p.y * 1.9 + sin(p.x * .7) * 1.7); }
/** One family of strokes along the wood: each one waves, swells and runs out, as the graver does. */
float strokes(float s, float v, float n, float tone, float sw, float vw) {
  float x = s * n + 1.1 * sin(v * 2.3 + s * 12.56637 + 1.4 * sin(v * 1.1)) + .42 * sin(v * 7.1 - s * 25.13274 + sin(v * 3.3)) + .2 * sin(v * 15.7 + s * 37.69911);
  float id = mod(floor(x), n), h = fract(sin(id * 12.9898 + vNode * 3.17) * 43758.5453), swell = sin(v * (6. + 6. * h) + h * 40.) * .58 + sin(v * (15. + 9. * h) + h * 91.) * .42;
  float cover = tone * 1.2 - .16 + swell * .4, w = min(sw * n + vw * 3., .5);
  return smoothstep(-w, w, cover - abs(fract(x) - .5) * 2.);
}
float stroke(float x, float w, float cover) { return smoothstep(-w, w, cover - abs(fract(x) - .5) * 2.); }
void main() {
  if (uRim > 0.) { o = vec4(0., 0., 0., 1.); return; } // a black edge keeps crossing branches apart
  vec3 N = normalize(vN); float r = vI.x, s = vI.y, v = vI.z;
  float light = dot(N, normalize(vec3(-.62, .58, .5)));
  float tone = clamp(.38 + light * .62 + bump(vec2(s * 18.8496, v * 2.6)) * .17, 0., 1.);
  float scale = max(r * 6.283 / 5.4, 2.), level = floor(log2(scale)), lanes = exp2(level), next = fract(log2(scale));
  float sw = fwidth(s) * 1.4, vw = fwidth(v) * 1.4, level2 = min(1., smoothstep(.3, .8, next));
  float ink = mix(strokes(s, v, lanes, tone, sw, vw), strokes(s, v, lanes * 2., tone, sw, vw), level2);
  float rings = exp2(floor(log2(uPx / uFar / 5.))); // across the grain, only in the shade
  ink *= mix(1., stroke(v * rings + .45 * sin(s * 18.8496 + v * 2.) + .2 * sin(s * 50.2655), min(vw * rings + sw * 3., .5), .66), smoothstep(.4, .16, tone));
  ink = mix(ink, .3 + tone * .75, smoothstep(3.2, 1.4, r)); // a thin twig is one line
  float lit = litOf(vNode, vI.w), fade = mix(1., .27, smoothstep(.42, 1., vFade));
  vec3 col = mix(uInk * mix(1., .42, uDim) * fade, uColor * mix(1., .6, vFade), lit);
  o = vec4(col * mix(ink, max(ink, .3), lit), 1.);
}`];
const LEAF = [`#version 300 es
precision highp float;
in vec2 aQ; in vec3 aP, aA, aW; in vec4 aL;
uniform mat4 uClip; uniform mat3 uTurn; uniform float uGrow, uFar; uniform vec3 uHue[24]; ${LIT}
out vec3 vCol; out vec2 vQ; out float vShade;
void main() {
  float open = smoothstep(0., .09, uGrow * 1.1 - aL.y) * (aL.z < 0. ? mix(smoothstep(.5, .85, min(clearing(aP), clearing(aP + vec3(0., .45, 0.)))), 1., litOf(aL.x, aL.y)) : 1.); // a leaf goes before its twig, never after
  vec3 up = normalize(cross(aA, aW)), p = aP + (aA * aQ.y + aW * aQ.x * 2. + up * length(aA) * (abs(aQ.x) * .22 - aQ.y * aQ.y * .16)) * open;
  gl_Position = uClip * vec4(p, 1.);
  float fade = mix(1., .3, smoothstep(.4, 1., clamp((gl_Position.w - uFar + 3.6) / 7.2, 0., 1.))), lit = litOf(aL.x, aL.y);
  vec3 n = uTurn * up; vShade = .86 + .24 * abs(dot(n, normalize(vec3(-.4, .6, .7)))) + (aQ.x > 0. ? .06 : -.06);
  vec3 plain = vec3(1., .985, .94) * (.8 + aL.w * .2) * mix(1., .42, uDim) * fade;
  vec3 hue = aL.z < 0. ? plain : uHue[int(aL.z + .5)] * mix(1., .72, 1. - fade);
  vCol = aL.z < 0. ? mix(plain, uColor * mix(1., .65, 1. - fade), lit) : hue * mix(1., mix(.55, 1.12, lit), uDim); vQ = aQ;
}`.replace('uniform vec3 uHue[24];', 'uniform vec3 uHue[24], uColor; ${CLEAR}'.replace('${CLEAR}', CLEAR)), `#version 300 es
precision highp float;
in vec3 vCol; in vec2 vQ; in float vShade; out vec4 o;
void main() {
  float y = clamp(vQ.y, 0., 1.), edge = .5 * pow(sin(3.1416 * pow(y, .78)), .85), d = edge - abs(vQ.x), w = fwidth(vQ.x) * 1.1;
  if (d < 0.) discard;
  float rib = smoothstep(w * .5, w * 1.6, abs(vQ.x)) , rim = smoothstep(0., w * 1.4, d);
  o = vec4(vCol * vShade * mix(.45, 1., rim) * mix(.8, 1., rib), 1.);
}`];

const SKY = [`#version 300 es
precision highp float;
in vec4 aS;
uniform mat4 uClip; uniform mat3 uTurn; uniform float uGrow, uPx, uDim, uAim, uBall, uDpr; out float vA;
void main() {
  vec3 p = aS.xyz, eye; float near;
  eye = uTurn * p * uBall; near = eye.z / uBall;
  vec4 c = uClip * vec4(eye * uTurn + vec3(0., uAim, 0.), 1.); gl_Position = c;
  float size = aS.w * uPx / c.w; gl_PointSize = clamp(size, 1.6 * uDpr, 8. * uDpr);
  float show = .85 * (1. - smoothstep(0., .5, near)), low = smoothstep(-.42, .12, p.y); // none in front of the tree
  vA = show * low * smoothstep(.15, .8, uGrow) * mix(1., .6, uDim) * min(1., size / uDpr + .25);
}`, `#version 300 es
precision highp float;
in float vA; out vec4 o;
void main() { float d = length(gl_PointCoord - .5) * 2.; o = vec4(1., .985, .94, 1.) * vA * smoothstep(1., .55, d); }`];

/** Draws the model with the video card. It only knows matrices and buffers; the view decides when. */
class Engraver {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, depth: true });
    if (!gl) throw new Error('WebGL2 desligado');
    this.canvas = canvas; this.later = gl.getExtension('KHR_parallel_shader_compile');
    this.programs = [WOOD, LEAF, SKY].map(pair => {
      const p = gl.createProgram();
      pair.forEach((src, i) => { const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); });
      ['aC', 'aD', 'aN', 'aI', 'aX'].forEach((n, i) => pair === WOOD && gl.bindAttribLocation(p, i, n)); ['aQ', 'aP', 'aA', 'aW', 'aL'].forEach((n, i) => pair === LEAF && gl.bindAttribLocation(p, i, n)); if (pair === SKY) gl.bindAttribLocation(p, 0, 'aS');
      gl.linkProgram(p); return p;
    });
    this.lit = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.lit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1024, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(1024));
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  }
  /** The card prepares the programs on its own time; the screen does not wait for it. */
  async ready() {
    const gl = this.gl;
    if (this.later) while (!gl.isContextLost() && this.programs.some(p => !gl.getProgramParameter(p, this.later.COMPLETION_STATUS_KHR))) await new Promise(r => window.setTimeout(r, 8));
    for (const p of this.programs) if (!gl.isContextLost() && !gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join(' ') || gl.getProgramInfoLog(p));
    this.at = this.programs.map(p => { const o = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name.replace('[0]', ''); o[n] = gl.getUniformLocation(p, n); } return o; });
  }
  load(m) {
    const gl = this.gl, attr = (at, size, stride, from, each) => { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, from * 4); if (each) gl.vertexAttribDivisor(at, 1); };
    (this.old || []).forEach(b => gl.deleteBuffer(b)); (this.vaos || []).forEach(v => gl.deleteVertexArray(v)); this.old = [];
    const buffer = (kind, data) => { const b = gl.createBuffer(); this.old.push(b); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); };
    this.vaos = [gl.createVertexArray(), gl.createVertexArray(), gl.createVertexArray()];
    const stars = sky(); gl.bindVertexArray(this.vaos[2]); buffer(gl.ARRAY_BUFFER, stars); attr(0, 4, 4, 0); this.stars = stars.length / 4;
    gl.bindVertexArray(this.vaos[0]); buffer(gl.ARRAY_BUFFER, m.verts); attr(0, 3, 15, 0); attr(1, 3, 15, 3); attr(2, 3, 15, 6); attr(3, 4, 15, 9); attr(4, 2, 15, 13); buffer(gl.ELEMENT_ARRAY_BUFFER, m.faces);
    gl.bindVertexArray(this.vaos[1]);
    const rows = [0, .3, .65, 1], quad = []; for (let i = 0; i < 3; i++) for (const s of [-.5, .5]) quad.push(0, rows[i], s, rows[i], 0, rows[i + 1], 0, rows[i + 1], s, rows[i], s, rows[i + 1]);
    buffer(gl.ARRAY_BUFFER, new Float32Array(quad)); attr(0, 2, 2, 0); this.corners = quad.length / 2;
    buffer(gl.ARRAY_BUFFER, m.leaves); attr(1, 3, 13, 0, 1); attr(2, 3, 13, 3, 1); attr(3, 3, 13, 6, 1); attr(4, 4, 13, 9, 1);
    gl.bindVertexArray(null); this.count = m.faces.length; this.leaves = m.leaves.length / 13;
  }
  mark(bytes) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.lit); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RED, gl.UNSIGNED_BYTE, bytes); }
  draw(s) {
    const gl = this.gl, { canvas } = this;
    gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    const common = u => { gl.uniformMatrix4fv(u.uClip, false, s.clip); gl.uniformMatrix3fv(u.uTurn, false, s.turn); gl.uniform1f(u.uGrow, s.grow); gl.uniform1f(u.uFar, s.far); gl.uniform1f(u.uSap, s.sap); gl.uniform1f(u.uDim, s.dim); gl.uniform3fv(u.uColor, s.color); gl.uniform1i(u.uLit, 0); gl.uniform2fv(u.uEye, s.eye); };
    let u = this.at[0]; gl.useProgram(this.programs[0]); common(u); gl.uniform1f(u.uPx, s.px); gl.uniform3f(u.uInk, .97, .955, .915); gl.bindVertexArray(this.vaos[0]);
    gl.cullFace(gl.BACK); gl.uniform1f(u.uRim, 0); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    gl.cullFace(gl.FRONT); gl.uniform1f(u.uRim, 1.5 * s.dpr); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_INT, 0);
    gl.disable(gl.CULL_FACE); u = this.at[1]; gl.useProgram(this.programs[1]); common(u); gl.uniform3fv(u.uHue, s.hues); gl.bindVertexArray(this.vaos[1]);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, this.corners, this.leaves);
    u = this.at[2]; gl.useProgram(this.programs[2]); common(u); gl.uniform1f(u.uPx, s.px); gl.uniform1f(u.uAim, AIM); gl.uniform1f(u.uBall, RING); gl.uniform1f(u.uDpr, s.dpr); gl.bindVertexArray(this.vaos[2]);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArrays(gl.POINTS, 0, this.stars); gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
  }
}

// ---------- view ----------
const FOV = 3.6, AIM = 2.8, RING = 5.2; // lens (long, so it stays close to a flat print), centre and radius of the scene
const FOOT = 32, WINDOW = 416, FRONT = -.12, TILT = .07;
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const near = (a, b) => a + Math.round((b - a) / 6.283185) * -6.283185; // the same angle, on the side closest to b

class TreeView extends ItemView {
  constructor(leaf, plugin) { super(leaf); this.plugin = plugin; this.navigation = false; }
  getViewType() { return VIEW; }
  getDisplayText() { return 'Yggdrasil'; }
  getIcon() { return 'tree-deciduous'; }

  async onOpen() {
    const box = this.contentEl; box.empty(); box.addClass('ygg-view');
    this.stage = box.createDiv({ cls: 'ygg-stage', attr: { tabindex: '0', role: 'group', 'aria-labelledby': 'ygg-how', 'data-ignore-swipe': 'true' } }); // on a phone, turning the tree must not open the sidebar
    this.stage.createSpan({ cls: 'ygg-hidden', text: 'Tree of notes. Drag or use the arrow keys to turn it, scroll to come closer.', attr: { id: 'ygg-how' } }); // Obsidian turns aria-label into a balloon
    this.sheet = this.stage.createEl('canvas', { cls: 'ygg-tree' });
    this.crown = this.stage.createDiv({ cls: 'ygg-crown' });
    const bar = box.createDiv({ cls: 'ygg-bar' });
    this.menu = bar.createEl('button', { text: 'Index', attr: { type: 'button', 'aria-expanded': 'false' } });
    this.menu.onclick = () => this.chosen === this.tree.index && !this.group ? this.shut() : this.show(this.tree.index);
    this.spinner = bar.createEl('button', { text: 'Spin', attr: { type: 'button', 'aria-pressed': 'false' } });
    this.spinner.onclick = () => this.spin(!this.spinning);
    this.panel = box.createEl('section', { cls: 'ygg-panel', attr: { tabindex: '-1' } });
    this.panel.hidden = true;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    // now: where the camera is. goal: where it is going.
    this.now = { yaw: FRONT, tilt: TILT, zoom: 1, x: 0, y: 0, px: 0, py: 0, unit: 1, grow: 0, sap: 0, dim: 0 }; this.goal = { ...this.now, grow: 1 };
    this.bytes = new Uint8Array(1024); this.color = [1, 1, 1]; this.bar = 0;

    try {
      this.print = null; await this.read(); if (this.closed) return;
      this.engraver = new Engraver(this.sheet);
      this.registerDomEvent(this.sheet, 'webglcontextlost', e => { e.preventDefault(); this.lost = true; });
      this.registerDomEvent(this.sheet, 'webglcontextrestored', async () => { this.engraver = new Engraver(this.sheet); await this.engraver.ready(); this.engraver.load(this.model); this.engraver.mark(this.bytes); this.lost = false; this.wake(); });
      await Promise.all([this.engraver.ready(), this.plant(), this.warm()]); if (this.closed) return;
      this.engraver.load(this.model); this.shown = true;
    } catch (e) {
      console.error('Engraved Yggdrasil', e); this.failed = true;
      this.crown.createDiv({ cls: 'ygg-message', text: 'The tree could not be drawn on this device. Your topics are still in the Index.' });
    }
    if (this.still) { this.now.grow = 1; }
    this.sizes = new ResizeObserver(() => this.resize());
    this.sizes.observe(box);

    const again = debounce(() => this.refresh(), 1200, true);
    this.registerEvent(this.app.metadataCache.on('resolved', again));
    this.registerEvent(this.app.vault.on('rename', again));
    this.registerEvent(this.app.vault.on('delete', again));
    this.registerDomEvent(box, 'keydown', e => {
      if (e.key === 'Escape' && this.chosen) { e.preventDefault(); this.group ? this.show(this.chosen) : this.shut(); return; }
      const step = { ArrowLeft: [.35, 0], ArrowRight: [-.35, 0], ArrowUp: [0, .12], ArrowDown: [0, -.12] }[e.key];
      if (step && !this.panel.contains(e.target)) { e.preventDefault(); this.goal.yaw += step[0]; this.lean(step[1]); this.wake(); }
    });
    this.hands();
    this.refresh(); // Obsidian may have finished reading the notes while the tree was being made
  }

  /** Drag to turn, wheel or pinch to come closer, double click to go back to the front. */
  hands() {
    const s = this.stage, on = new Map(); let moved = 0, apart = 0;
    const reach = () => { const [a, b] = [...on.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    this.registerDomEvent(s, 'pointerdown', e => { if (e.button) return; on.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; if (on.size === 2) apart = reach(); });
    this.registerDomEvent(s, 'pointermove', e => {
      const p = on.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (moved < 5) return;
      if (!s.hasPointerCapture(e.pointerId)) { s.setPointerCapture(e.pointerId); s.addClass('is-held'); this.spin(false); }
      if (on.size === 2) { const d = reach(); const [a, b] = [...on.values()]; this.closer(d / (apart || d), (a.x + b.x) / 2, (a.y + b.y) / 2); apart = d; }
      else { this.goal.yaw += dx * .0085; this.lean(dy * .005); }
      this.wake();
    });
    const up = e => { on.delete(e.pointerId); s.removeClass('is-held'); };
    this.registerDomEvent(s, 'pointerup', up); this.registerDomEvent(s, 'pointercancel', up);
    this.registerDomEvent(s, 'click', e => { if (moved >= 5) { e.stopPropagation(); e.preventDefault(); moved = 0; return; } if (!e.target.closest('button')) this.shut(); }, true);
    this.registerDomEvent(s, 'dblclick', e => { if (e.target.closest('button')) return; Object.assign(this.goal, { yaw: near(FRONT, this.now.yaw), tilt: TILT, zoom: 1, px: 0, py: 0 }); this.wake(); });
    this.registerDomEvent(s, 'wheel', e => { e.preventDefault(); this.closer(Math.exp(-e.deltaY * (e.deltaMode ? .03 : .0011)), e.clientX, e.clientY); }, { passive: false });
  }
  /** Comes closer to the point under the mouse. */
  closer(by, clientX, clientY) {
    const g = this.goal, box = this.stage.getBoundingClientRect(), old = g.zoom, zoom = clamp(old * by, .75, 3.4), k = zoom / old, room = Math.max(0, zoom - 1);
    const X = (clientX - box.left) / box.width * 2 - 1 - g.x, Y = 1 - (clientY - box.top) / box.height * 2 - g.y;
    g.zoom = zoom; g.px = clamp(X - (X - g.px) * k, -room, room); g.py = clamp(Y - (Y - g.py) * k, -room, room); this.wake();
  }
  lean(by) { this.goal.tilt = clamp(this.goal.tilt + by, -.12, .95); }
  spin(on) { if (!!this.spinning === on) return; this.spinning = on; this.spinner.setAttribute('aria-pressed', String(on)); this.spinner.setText(on ? 'Stop' : 'Spin'); if (on) this.wake(); }

  async read() {
    const { vault, metadataCache } = this.app;
    this.whole = true; // false while Obsidian is still reading the notes
    const files = vault.getMarkdownFiles().filter(f => !metadataCache.isUserIgnored?.(f.path)).map(f => {
      const seen = metadataCache.getFileCache(f), c = seen || {}; if (!seen) this.whole = false;
      return { path: f.path, frontmatter: c.frontmatter, tags: getAllTags(c) || [], created: f.stat.ctime };
    });
    const tree = buildTree(files, this.plugin.prefs), print = JSON.stringify([tree.themes, tree.wells]);
    if (print === this.print) return false;
    this.print = print; this.tree = tree; return true;
  }

  async refresh() {
    if (this.closed || this.failed || !this.shown || !this.contentEl.clientWidth || !await this.read() || this.closed) return;
    await this.plant(); if (this.closed) return;
    this.engraver.load(this.model);
    const id = this.chosen && this.chosen.id, t = this.tree, same = [...t.themes, ...t.wells, t.index].find(x => x.id === id);
    if (same) this.show(same, same.groups.find(g => this.group && g.name === this.group.name)); else this.shut();
    this.wake();
  }

  /** Asks for the model and builds the labels. They are real buttons: Tab and Enter work. */
  async plant() {
    const plan = shape(this.tree), data = this.plugin.prefs;
    this.model = await away(grow, { limbs: plan.limbs, seeds: data.dome }, m => [m.verts.buffer, m.faces.buffer, m.leaves.buffer]);
    if (this.closed) return;
    const dome = { ...data.dome, ...this.model.places }, colors = { ...data.colors, ...Object.fromEntries(this.tree.themes.map(t => [t.id, t.color])) };
    if (this.tree.notes.length && (this.whole || !Object.keys(data.dome).length) && JSON.stringify([dome, colors]) !== JSON.stringify([data.dome, data.colors])) { Object.assign(data, { dome, colors }); this.plugin.saveData(data); } // a topic never changes place or color
    this.path = new Map(); // note -> every piece of wood it stands on
    plan.notes.forEach((twigs, k) => { const m = this.model.model[k]; twigs.forEach(({ notes, group }, i) => notes.forEach(n => this.path.set(n.path, { theme: this.tree.themes[k].id, nodes: [m.node, m.subs[group], m.twigs[i]] }))); });
    this.hues = new Float32Array(72); for (let i = 0; i < 24; i++) this.hues.set(rgb(INK), i * 3); this.tree.themes.forEach((t, i) => this.hues.set(rgb(t.color), i * 3));
    this.crown.empty(); this.labels = [];
    if (!this.tree.notes.length) this.crown.createDiv({ cls: 'ygg-message is-hint', text: 'Your notes will grow here. Put them in folders or give them tags.' });
    const label = (item, cls, at) => {
      const b = this.crown.createEl('button', { cls: `ygg-tag ${cls}`, attr: { type: 'button', 'aria-expanded': 'false' } });
      const text = b.createSpan({ cls: 'ygg-label' });
      text.createSpan({ cls: 'ygg-name', text: item.name }); text.createSpan({ cls: 'ygg-count', text: String(item.count) });
      if (item.color) b.style.setProperty('--c', item.color);
      b.onclick = () => this.chosen === item && !this.group ? this.shut() : this.show(item);
      b.onpointerenter = () => { window.clearTimeout(this.hover); if (!this.chosen && !this.stage.hasClass('is-held')) this.hover = window.setTimeout(() => { if (!this.chosen && !this.closed && !this.stage.hasClass('is-held')) this.light(item); }, 150); }; // resting on it, not passing by
      b.onpointerleave = () => { window.clearTimeout(this.hover); if (!this.chosen) this.dark(); };
      b.onfocus = () => { if (!this.chosen && b.matches(':focus-visible')) this.light(item); };
      b.onblur = () => { if (!this.chosen) this.dark(); };
      this.labels.push({ item, b, text, at, spot: item.well ? 1 : 0, w: 0, h: 0 });
    };
    this.tree.themes.forEach((t, k) => label(t, 'is-theme', this.model.model[k].face));
    this.tree.wells.forEach((w, k) => { if (w.count) label(w, 'is-well', this.model.wells[k]); });
    this.measure();
  }
  measure() { for (const l of this.labels) { l.w = l.text.offsetWidth; l.h = l.text.offsetHeight; } }

  resize() {
    const w = this.contentEl.clientWidth, h = this.contentEl.clientHeight;
    if (!w || !h) { this.away = true; return; } // hidden tab
    if (this.away) { this.away = false; this.refresh(); this.wake(); } // what changed meanwhile
    if (w === this.w && h === this.h) return;
    const first = !this.w, narrow = w < 720; this.w = w; this.h = h;
    if (this.contentEl.hasClass('is-narrow') !== narrow || first) { this.contentEl.toggleClass('is-narrow', narrow); if (this.labels) this.measure(); }
    if (!this.shown) return;
    const dpr = this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.sheet.width = Math.round(w * dpr); this.sheet.height = Math.round(h * dpr);
    this.bar = parseFloat(getComputedStyle(this.crown).paddingBottom) || 0; // the floating bar of the phone app
    this.frameIt(); Object.assign(this.now, { x: this.goal.x, y: this.goal.y, unit: this.goal.unit });
    this.wake(true);
  }
  /** Where the tree stands on the screen: in the middle of whatever the window leaves free. */
  frameIt() {
    const under = this.w < 720, open = !!this.chosen, side = open && !under ? Math.min(WINDOW, this.w * .5) : 0, below = this.bar + (open && under ? Math.min(this.w - 12, 412, this.h * .6) : 0);
    const w = this.w - side, h = this.h - below, pad = under ? 1 : 1.06;
    this.goal.unit = Math.min((h - FOOT) / (RING * 2 * 1.075), w / (RING * 2 * pad)); // pixels per unit
    this.goal.x = -side / this.w; this.goal.y = (below + FOOT) / this.h;
  }

  /** Asks for frames until everything has arrived, then stops. At rest nothing runs. */
  wake(now) {
    if (!this.shown || this.closed || !this.w) return;
    if (now && !this.frame) this.last = 0;
    if (!this.frame) this.frame = window.requestAnimationFrame(t => this.tick(t));
  }
  tick(time) {
    this.frame = 0;
    if (this.closed || !this.contentEl.clientWidth) { this.last = 0; return; }
    const dt = this.last ? Math.min(.05, (time - this.last) / 1000) : .016, a = this.now, g = this.goal; let busy = false;
    if (this.spinning) { g.yaw += dt * .38; busy = true; }
    for (const [k, speed, end] of [['yaw', 9, .0004], ['tilt', 9, .0004], ['zoom', 10, .0006], ['x', 9, .0005], ['y', 9, .0005], ['px', 10, .0005], ['py', 10, .0005], ['unit', 9, .03], ['dim', 11, .004]]) {
      if (Math.abs(g[k] - a[k]) < end || this.still) a[k] = g[k]; else { a[k] += (g[k] - a[k]) * (1 - Math.exp(-dt * speed)); busy = true; }
    }
    if (a.grow < 1) { a.grow = this.still ? 1 : Math.min(1, a.grow + dt / 2.3); busy = true; }
    if (a.sap < g.sap) { a.sap = this.still ? g.sap : Math.min(g.sap, a.sap + dt / .6); busy = true; }
    this.render();
    this.last = busy ? time : 0;
    if (busy) this.wake();
  }

  render() {
    const a = this.now, ox = a.x + a.px, oy = a.y + a.py, unit = a.unit * a.zoom, dist = FOV * this.h / 2 / unit, cy = Math.cos(a.yaw), sy = Math.sin(a.yaw), cp = Math.cos(a.tilt), sp = Math.sin(a.tilt);
    const f = FOV, fx = FOV * this.h / this.w, n = Math.max(.5, dist - 7), m = dist + 7;
    // right, up and toward the eye, written out
    const R = [cy, 0, sy], U = [sp * sy, cp, -sp * cy], E = [-cp * sy, sp, cp * cy], tx = -R[1] * AIM, ty = -U[1] * AIM, tz = -E[1] * AIM - dist, z1 = (m + n) / (n - m), z2 = 2 * m * n / (n - m);
    const clip = new Float32Array(16);
    for (let i = 0; i < 3; i++) { clip[i * 4] = fx * R[i] - ox * E[i]; clip[i * 4 + 1] = f * U[i] - oy * E[i]; clip[i * 4 + 2] = z1 * E[i]; clip[i * 4 + 3] = -E[i]; }
    clip[12] = fx * tx - ox * tz; clip[13] = f * ty - oy * tz; clip[14] = z1 * tz + z2; clip[15] = -tz;
    this.clip = clip;
    if (!this.lost) this.engraver.draw({ clip, turn: new Float32Array([R[0], U[0], E[0], R[1], U[1], E[1], R[2], U[2], E[2]]), grow: a.grow, sap: a.sap, dim: a.dim, far: dist, px: f * this.h / 2 * this.dpr, dpr: this.dpr, eye: [-sy, cy], color: this.color, hues: this.hues });
    this.name(dist);
  }

  /** Puts each name beside its leaf. The nearest leaf chooses first; a name that would touch another one hides. */
  name(dist) {
    const c = this.clip, w = this.w, h = this.h, taken = [], shown = this.now.grow > .86, alone = this.chosen && w < 720; // a small tree under the window: only the open name
    const all = this.labels.map(l => { const [x, y, z] = l.at, k = c[3] * x + c[7] * y + c[11] * z + c[15]; return { l, x: ((c[0] * x + c[4] * y + c[8] * z + c[12]) / k + 1) * w / 2, y: (1 - (c[1] * x + c[5] * y + c[9] * z + c[13]) / k) * h / 2, k }; });
    const row = all.filter(p => p.l.item.well), floor = (1 - this.now.y - this.now.py) * h / 2 + RING * this.now.unit * this.now.zoom + 38; let from = (1 + this.now.x + this.now.px) * w / 2 - row.reduce((n, p) => n + p.l.w + 26, -26) / 2;
    for (const p of row) { p.x = from + p.l.w / 2; p.y = floor; p.k = dist; from += p.l.w + 26; }
    const free = (r, me) => r.x > 2 && r.y > 2 && r.x + r.w < w - 2 && r.y + r.h < h - 2 && taken.every(t => t.me === me || (t.me && me.item === this.chosen) || r.x > t.x + t.w || t.x > r.x + r.w || r.y > t.y + t.h || t.y > r.y + r.h);
    taken.push({ x: 0, y: 0, w: 190, h: 60 }); // the buttons in the corner
    for (const p of all) if (!p.l.item.well && p.k < dist + 1.2) { const g = 11 * clamp(this.now.zoom * dist / p.k, 1, 3.4); taken.push({ x: p.x - g, y: p.y - g, w: g * 2, h: g * 2, me: p.l }); }
    all.sort((a, b) => (b.l.item === this.chosen) - (a.l.item === this.chosen) || a.k - b.k);
    for (const p of all) {
      const { l } = p, W = l.w + 8, H = l.h + 6, near = l.item.well ? 1 : clamp(this.now.zoom * dist / p.k, 1, 3.4), gap = l.item.well ? 0 : 15 * near; // a bigger leaf pushes its name further
      const spots = [[-W / 2, -H - gap], [-W / 2, gap], [gap, -H / 2], [-W - gap, -H / 2], [gap * .5, -H - gap * .7], [-W - gap * .5, -H - gap * .7], [gap * .5, gap * .7], [-W - gap * .5, gap * .7], [-W / 2, -H - gap * 2.6], [-W / 2, gap * 2.6]];
      const at = i => ({ x: p.x + spots[i][0], y: p.y + spots[i][1], w: W, h: H, me: l });
      let i = free(at(l.spot), l) ? l.spot : spots.findIndex((s, q) => free(at(q), l)); // stays where it was, if it can
      const back = clamp((p.k - dist + .4) / 3.4, 0, 1), rim = Math.abs(p.x - (1 + this.now.x + this.now.px) * w / 2) > 2.9 * this.now.unit * this.now.zoom;
      const on = shown && i >= 0 && (!alone || l.item === this.chosen) && (l.item.well || back < .42 || rim || l.item === this.chosen); // a name behind the tree waits for its turn
      if (i >= 0) { l.spot = i; taken.push(at(i)); }
      l.b.style.transform = `translate(${(p.x - 18).toFixed(1)}px, ${(p.y - 18).toFixed(1)}px)`;
      l.text.style.transform = `translate(${(spots[l.spot][0] + 22).toFixed(1)}px, ${(spots[l.spot][1] + 21).toFixed(1)}px)`;
      l.b.style.setProperty('--z', String(Math.round(1000 - p.k * 10))); l.text.style.setProperty('--seen', on ? (1 - back * .5).toFixed(2) : '0'); l.text.style.pointerEvents = on ? '' : 'none';
    }
  }

  /** The video card takes 0.1 s to prepare the first sharp text. The window is painted once in the color of the
      background while the tree is still being made, so the first click does not pay for it. */
  async warm() {
    const p = this.stage.createDiv({ cls: 'ygg-panel is-warm', attr: { 'aria-hidden': 'true' } }), head = p.createEl('header'), t = 'Engraved Yggdrasil 0123456789';
    head.createSpan({ cls: 'ygg-back', text: t }); head.createSpan({ cls: 'ygg-hub', text: t }); head.createEl('h2', { text: t }); head.createEl('p', { text: t }); p.createDiv({ text: t });
    await Promise.race([new Promise(ok => window.requestAnimationFrame(() => window.requestAnimationFrame(() => window.setTimeout(ok, 60)))), new Promise(ok => window.setTimeout(ok, 400))]); // a hidden tab has no frames
    p.remove();
  }

  /** The sap: the wood of one subject lights up from the ground to the leaf. */
  light(item, items) {
    if (!this.shown) return;
    if (item.index) { this.dark(); return; }
    const k = this.tree.themes.indexOf(item), b = this.bytes, set = (nodes, v) => nodes.forEach(n => { if (n !== undefined) b[n] = Math.max(b[n], v); });
    b.fill(0);
    const rest = items ? 70 : 255;
    if (k >= 0) { const m = this.model.model[k]; set([m.node], items ? 150 : 255); set(m.subs, rest); set(m.twigs, rest); }
    if (item.well) set([this.model.roots[this.tree.wells.indexOf(item)]], 255);
    for (const x of item.well ? [...this.path.keys()].filter(p => this.wellOf(p) === item.id) : (items || item.groups.flatMap(g => g.items)).map(x => x.path)) { const p = this.path.get(x); if (p) set(item.well ? p.nodes.slice(2) : p.nodes, 255); }
    this.engraver.mark(b); this.color = rgb(item.color || '#ffd98a');
    if (this.lit !== item.id) this.now.sap = 0;
    this.lit = item.id; this.goal.sap = 1.1; this.goal.dim = 1;
    for (const l of this.labels) l.b.toggleClass('is-lit', l.item === item);
    this.contentEl.addClass('has-lit'); this.wake();
  }
  wellOf(path) { if (!this.wellMap) this.wellMap = new Map(); if (this.wellMap.tree !== this.tree) { this.wellMap = new Map(this.tree.notes.map(n => [n.path, n.well])); this.wellMap.tree = this.tree; } return this.wellMap.get(path); }
  dark() {
    if (!this.lit) return;
    this.lit = null; this.goal.dim = 0; this.goal.sap = this.now.sap = 0; this.bytes.fill(0); this.engraver.mark(this.bytes);
    this.labels.forEach(l => l.b.removeClass('is-lit')); this.contentEl.removeClass('has-lit'); this.wake();
  }
  /** Turns the tree until the subject faces the reader. */
  face(item) {
    const l = this.labels && this.labels.find(x => x.item === item); if (!l || !this.shown) return;
    const off = Math.hypot(l.at[0], l.at[2]) < .8 ? null : Math.atan2(-l.at[0], l.at[2]); // yaw that brings it to the front
    if (off !== null) { const to = near(off, this.goal.yaw), d = to - this.goal.yaw; this.goal.yaw += Math.sign(d) * Math.max(0, Math.abs(d) - .75); } // enough to see it well, no more
    this.spin(false); this.wake();
  }

  // ---------- the square window ----------
  show(item, group) {
    const p = this.panel, was = this.chosen, single = !item.index && item.groups.length === 1;
    this.chosen = item; this.group = group || null;
    if (single) group = item.groups[0];
    p.empty(); p.hidden = false;
    p.style.setProperty('--c', item.color || INK);
    (this.labels || []).forEach(l => l.b.setAttribute('aria-expanded', String(l.item === item)));
    this.menu.setAttribute('aria-expanded', String(!!item.index));

    const head = p.createEl('header'), up = group && !single ? item : item.index ? null : this.tree.index;
    if (up) {
      const back = head.createEl('button', { cls: 'ygg-back', text: up.name, attr: { type: 'button', 'aria-label': `Back to ${up.name}` } });
      back.onclick = () => this.show(up);
    }
    if (item.path && (!group || single)) {
      const hub = head.createEl('button', { cls: 'ygg-hub', attr: { type: 'button', 'aria-label': `Open the page of ${item.name}` } }); hub.createSpan({ text: 'Open page' });
      hub.onclick = e => this.go({ path: item.path }, e);
    }
    const close = head.createEl('button', { cls: 'ygg-close', attr: { type: 'button', 'aria-label': 'Close' } });
    close.onclick = () => this.shut();
    head.createEl('h2', { text: group && !single ? group.name : item.name });
    if ((!group || single) && item.desc) head.createEl('p', { text: item.desc });

    const ul = p.createEl('ul');
    const topic = (name, count, color, act, over, out) => {
      const b = ul.createEl('li').createEl('button', { cls: 'ygg-topic', attr: { type: 'button' } });
      if (color) b.createEl('i').style.background = color;
      b.createSpan({ text: name }); b.createSpan({ cls: 'ygg-count', text: String(count) });
      b.onclick = act; b.onpointerenter = b.onfocus = over; b.onpointerleave = b.onblur = out;
    };
    if (!group) {
      for (const g of item.groups) topic(g.name, g.items.length, null, () => this.show(item, g),
        () => this.light(item, item.well ? null : g.items), () => { if (this.chosen === item && !this.group) this.light(item); });
      for (const t of item.rows || []) topic(t.name, t.count, t.color, () => this.show(t), () => this.light(t), () => { if (this.chosen === item) this.dark(); });
    } else for (const n of group.items) {
      const b = ul.createEl('li', { cls: 'ygg-slip' }).createEl('button', { cls: 'ygg-note', attr: { type: 'button' } });
      b.createSpan({ text: n.name }); if (n.desc) b.createEl('small', { text: n.desc });
      const home = item.index ? this.tree.themes.find(t => t.id === n.theme) || item : item;
      b.onclick = e => this.go(n, e);
      b.onpointerenter = b.onfocus = () => { if (this.path && this.path.has(n.path)) this.light(home, [n]); };
      b.onpointerleave = b.onblur = () => { if (this.chosen === item) this.light(item, item.well || single ? null : group.items); };
    }
    if (!item.index && !item.groups.length) p.createEl('p', { cls: 'ygg-empty', text: 'No notes here yet.' });
    p.focus({ preventScroll: true });
    this.contentEl.addClass('is-open');
    if (this.w) this.frameIt();
    if (was !== item) this.face(item);
    this.light(item, group && !single && !item.well ? group.items : null);
  }

  shut() { // not "close": Obsidian has its own, and it is the one that calls onClose
    if (!this.chosen) return;
    const l = (this.labels || []).find(x => x.item === this.chosen), b = l ? l.b : this.menu;
    this.chosen = this.group = null; this.panel.hidden = true;
    (this.labels || []).forEach(x => x.b.setAttribute('aria-expanded', 'false')); this.menu.setAttribute('aria-expanded', 'false');
    this.contentEl.removeClass('is-open');
    this.dark(); this.frameIt(); this.wake();
    b.focus({ preventScroll: true });
  }

  async go(n, event) {
    const file = this.app.vault.getAbstractFileByPath(n.path);
    if (!file) return;
    const ws = this.app.workspace;
    let leaf = this.noteLeaf;
    if (Keymap.isModEvent(event)) leaf = ws.getLeaf('tab');
    else if (!leaf || !leaf.parent || !ws.getLeafById(leaf.id)) leaf = this.noteLeaf = ws.createLeafBySplit(this.leaf, 'vertical');
    await leaf.openFile(file);
  }

  async onClose() {
    this.closed = true; window.clearTimeout(this.hover);
    if (this.sizes) this.sizes.disconnect();
    if (this.frame) window.cancelAnimationFrame(this.frame);
    if (this.engraver) { const x = this.engraver.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } // gives the memory back at once
    this.contentEl.empty();
  }
}

class TreeSettings extends obsidian.PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  getSettingDefinitions() {
    return [
      { name: 'Grow branches from', desc: 'Auto uses folders when most notes are in them, and tags otherwise.', control: { type: 'dropdown', key: 'by', options: { auto: 'Auto', folders: 'Folders', tags: 'Tags' } } },
      { name: 'Ignore folders', desc: 'Folder names or paths, separated by commas.', control: { type: 'text', key: 'ignore' } },
    ];
  }
  getControlValue(key) { return this.plugin.prefs[key]; }
  setControlValue(key, value) { this.plugin.prefs[key] = value; this.plugin.changed(); }
  /** Only for Obsidian before 1.13, which does not read the list above. */
  display() {
    this.containerEl.empty();
    for (const { name, desc, control: { type, key, options } } of this.getSettingDefinitions()) {
      const row = new Setting(this.containerEl).setName(name).setDesc(desc), fill = c => c.setValue(this.getControlValue(key)).onChange(v => this.setControlValue(key, v));
      if (type === 'dropdown') row.addDropdown(d => fill(d.addOptions(options))); else row.addText(fill);
    }
  }
}

class TreePlugin extends obsidian.Plugin {
  async onload() {
    this.prefs = { ...DEFAULTS, ...await this.loadData() };
    this.changed = debounce(async () => { await this.saveData(this.prefs); this.app.workspace.getLeavesOfType(VIEW).forEach(l => l.view.refresh?.()); }, 500, true);
    this.registerView(VIEW, leaf => new TreeView(leaf, this));
    this.addSettingTab(new TreeSettings(this.app, this));
    this.addRibbonIcon('tree-deciduous', 'Open the tree', () => this.openTree());
    this.addCommand({ id: 'open', name: 'Open the tree', callback: () => this.openTree() });
  }
  async openTree() {
    const ws = this.app.workspace;
    let leaf = ws.getLeavesOfType(VIEW)[0];
    if (!leaf) { leaf = ws.getLeaf('tab'); await leaf.setViewState({ type: VIEW, active: true }); }
    ws.revealLeaf(leaf);
  }
}

module.exports = TreePlugin;
Object.assign(module.exports, { buildTree, shape, distinct, apart, grow, MAX_THEMES }); // for the tests
