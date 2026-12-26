# Engraved Yggdrasil

See your Obsidian notes as one engraved tree, in 3D.

<p align="center"><img src="docs/demo.webp" width="100%" alt="A white tree engraved on black, slowly turning. A click on Garden lights its branch in green and opens a small window with the notes."></p>

Each **folder or tag** is a branch. Each **note** is a twig. Click a colored leaf and its whole branch lights up, from the ground to the tip.

## Use it

Click the tree icon in the left ribbon, or run **Open the tree** from the command palette.

| Do this | To |
|---|---|
| Drag, or use the arrow keys | Turn the tree |
| Scroll or pinch | Come closer |
| Click a colored leaf | Light up a topic and list its notes |
| `Ctrl`/`Cmd` + click a note | Open it in a new tab |
| Double-click the background | Go back to the front |
| `Esc` | Go back |

## How your vault becomes a tree

| In the vault | On the tree |
|---|---|
| Folder, or tag | Branch with its own color |
| Subfolder, or nested tag like `#garden/soil` | Smaller branch |
| Note | Twig with leaves |
| `source`, `url` or `link` property | Root: Web, YouTube or Your notes |

- **Folders or tags?** It uses folders when most notes are in them, and tags otherwise. You can choose in the settings, and ignore folders there too.
- **Topic page.** A note with the same name as its folder or tag becomes its page. Add `description` or `color: "#4ac4ff"` to its properties, and the tree shows the text and uses the closest free color.
- **Big vaults.** The 15 or so largest topics get their own branch. The rest share one called *Everything else*.
- **It remembers.** A topic keeps its place and its color as the vault grows.

## Light and private

- Plain WebGL2, no libraries. While the tree stands still, it draws nothing.
- No network access. Your notes are only read, never changed.

## Install

Open **[Engraved Yggdrasil in the Obsidian store](https://community.obsidian.md/plugins/engraved-yggdrasil)** and click **Add to Obsidian**. It's free.

To install it by hand, put `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/thalysonluizfernandes/engraved-yggdrasil/releases/latest) in `<your vault>/.obsidian/plugins/engraved-yggdrasil/`, restart Obsidian and turn it on in *Settings → Community plugins*.

Tested on Windows, macOS, Linux and Android. It should work on iPhone too, but I haven't tried it there yet. If you do, [tell me how it went](https://github.com/thalysonluizfernandes/engraved-yggdrasil/issues).

## Develop

There is no build step: `main.js` is the source.

```bash
node --test                        # run the tests
node scripts/make-vault.js my-vault   # create a made-up vault to play with
```

---

Designed by [Thales](https://github.com/thalysonluizfernandes), coded with Claude Code. [MIT license](LICENSE).
