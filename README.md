# rudebom

**[InteractiveHtmlBom](https://github.com/openscopeproject/InteractiveHtmlBom), upgraded for building boards by hand.**

iBOM shows you where every part goes. rudebom also knows where every part *is*: in a weekly pill organizer,
slot B6. Load the box once, then keep your eyes on the board and tap one key per part.

![A BOM with bin slots, the pillbox panel and the board map](docs/rudebom.png)

## What you get

**A pillbox that knows your BOM**

- **Load it fast.** Two keys put a part in a slot, one key takes the next free slot.
- **Place without hunting.** Numpad `Enter` marks a part placed and lights up the next: where it goes, and which slot it's in.
- **Read it from the bench.** The current slot is shown in huge type.
- **See the whole box.** A live map of what's in every slot, what's loaded and what's used up, for up to six boxes.

**And a better iBOM around it**

- **Polarity at a glance.** The pad that matters flashes: pin 1, the diode band, the + side.
- **Progress on the board.** Placed parts turn green.
- **Labels on hover.** Point at a part for its reference and slot.
- **Notes on any row.** "Lost 2" goes where you'll see it.
- **Backups.** Export and import slots and notes, with a reminder when you have unsaved changes.
- **Scriptable.** Update slots and ticks in the open page from the command line.
- **Fewer accidents.** It asks before ticking or clearing a whole column, and reloading keeps your view.

It plugs into iBOM's own hooks, so the plugin stays untouched.

## Install

iBOM is a KiCad plugin, and rudebom is an add-on to it, so you need both.

1. In KiCad, open **Plugin and Content Manager** and install **Interactive Html Bom**.
2. Get rudebom and link it into the plugin:

       git clone https://github.com/rudegoldberg/rudebom.git
       cd rudebom
       ./install.sh

3. In the PCB editor, generate the BOM as usual. Every new `ibom.html` has rudebom built in; existing files don't change.

Keep the folder: the plugin links to it, so a `git pull` is all an update needs. A plugin update may wipe the
links; run `./install.sh` again. `./install.sh --remove` uninstalls.

The script is Linux only: it looks in `~/.local/share/kicad`. Elsewhere (untested), copy `pillbox.js` to the
plugin's `web/user.js` and `pillbox.css` to `web/user.css`.

## Slot codes

`X-C5` = box **X**, row **C**, column **5**.

Rows A–D top to bottom, columns 1–7 left to right.

Boxes are named X, Y, Z, W, V, U in the order you add them (count is per board, default 1). Names/colours are at the top of `pillbox.js`.

## Use

| Where            | Action |
|------------------|--------|
| Toolbar (top right) | pillbox icon: click toggles the panel; hover for box count (− / +), Export/Import, key help |
| BOM table        | **Bin** column: click `+` or a badge to open the picker |
| `b`              | open picker for the highlighted row |
| `p`              | toggle the pillbox panel |
| Numpad `Enter` / `+` | one part at a time: `Enter` ticks it Placed and goes to the next one in order, `+` goes back (ticks stay). First press after a reload, or at the end of the list: first part not ticked. Hover highlighting is off until you click a row. Slots in order X 1A 1B 1C 1D 2A …, then Y, Z, no slot last; inside a slot, nearest part next, with a count (7/22) |
| Picker: `c5` / `5c` | assign (letter + number, either order) |
| Picker: `x`/`y`/… | switch box — it remembers the last box you used, so normally you never press it |
| Picker: `n`      | next free slot in the current box |
| Picker: `Enter`  | confirm sharing a slot that's already taken (or click the cell twice) |
| Picker: `Del`    | clear the row's slot |
| Picker: `Esc`    | close |
| Panel cell click | highlight that part on the board; click again to cycle if several rows share it |
| BOM table        | **Notes** column: click a cell, type ("lost 2"), `Enter` saves, `Esc` cancels, empty clears |
| Board map        | hover a part: a flag shows its reference and bin |
| Callout (top right) | big slot code for the highlighted row; click to change it |

Fast sort pass: `↓` `b` `n` repeated fills the box in order (A1, A2 … A7, B1 …).

Loading: a bin with parts assigned looks empty (grey, dashed) in the panel until its parts are ticked **Sourced**. Assigning a bin ticks Sourced for that row; clearing the bin leaves the tick.

The pad where the mark goes flashes on the selected part: pin 1 on chips, the band on diodes, + on polarised caps. The pillbox panel shows the quantity per board in the top left of each slot. Zoom, pan and the split sizes survive a reload of the tab.

Placing: ticking **Placed** turns the part green on the board (iBOM's "Mark when checked", switched on once per board) and greys out the slot in the panel. **Free placed** clears every slot whose parts
are all placed, and **Empty X** wipes a whole box for this board.

Double-clicking a **Sourced** / **Placed** column title ticks or clears every listed row (iBOM feature); the add-on asks first.

## Live link (update the open page from a script)

    ./pillbox-live.py BOM_DIR                    # start, then reload the page once
    ./pillbox-live.py BOM_DIR R7=A5 U9=Y-C2      # slot for the part's whole BOM row, ticks Sourced
    ./pillbox-live.py BOM_DIR C52+placed R7=none

It writes `pillbox-live.js` next to `ibom.html`; the page checks it every second (no server). One way only: the page can't report
back. Delete that file to turn the link off.

## Storage

Assignments are kept in the browser's localStorage under iBOM's per-board key (title + revision), next to its
Sourced/Placed checkboxes, so regenerating the HTML keeps them. iBOM's own **Reset settings** also clears them.
`file://` storage is tied to the file location in some browsers. Use **Export** / **Import** in the toolbar pillbox menu
(`<board>.<YYYYMMDD-HHMMSS>.pillbox.json`, local time) to move or back up assignments. An orange dot on the pillbox icon (and "● not exported" in its menu) means the
assignments have changed since the last Export or Import; it clears when you export. Note that iBOM's own settings export does *not*
include them.

Assignments are stored per reference (C12, R4…), so they survive BOM regrouping and regeneration. Notes are stored the same way
and go into the same Export file.

## License

[MIT](LICENSE)
