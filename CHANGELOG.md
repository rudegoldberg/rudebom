# Changelog

Add-on for KiCad's InteractiveHtmlBom (iBOM). Newest first. Usage is in `README.md`.
New iBOMs pick up the current version when generated; existing pages don't change until regenerated.

## 2027-01-01

- Renamed to rudebom. Exports and saved data from before still work.
- Live link: fixed boards whose KiCad title differs from the file name; updates were ignored.

## 2026-12-31

- Numpad placing: `Enter` ticks the lit part Placed and goes to the next, `+` goes back. Numpad keys only.
- Order follows the pillbox, column first (1A 1B 1C 1D 2A …), box by box. Inside a slot, the nearest part next.
- One part at a time: a slot with 22 resistors lights one, with a count (13/22), instead of all 22.
- Placed parts are green on the board (iBOM's own "Mark when checked", switched on once per board).
- Hover highlighting is off while using the numpad, until a row is clicked. Rows scrolling under a resting mouse stole the selection.
- Pillbox map: quantity in the top left of each slot; references moved to the tooltip.
- Zoom, pan and split sizes survive a reload.
- The pad where the mark goes flashes on the selected part: pin 1 on chips, band on diodes, + on polarised caps.

## 2026-12-29

- Live link: `pillbox-live.py` sets slots and ticks in the open page, no server (made for voice input).
- Board map: hovering a part shows a flag with its reference and slot.
- Bin column: green `+` button, tinted column, strong hover effect.
- Panel and picker about 20 % smaller.

## 2026-12-28

- Export file names carry a date and time.

## 2026-12-27

- Assigning a bin ticks Sourced for that row.
- A slot whose parts aren't ticked Sourced shows as empty (grey, dashed).
- Double-clicking the Sourced / Placed column title asks before changing every row.

## 2026-12-03

- Notes column, saved per part and included in Export / Import.
- Slot labels for passives: value, rating and size instead of the part number.
- Orange dot and "not exported" when assignments changed since the last Export.

## 2026-11-27: first version

- Bin column with a keyboard picker (`b`, then `c5`; `n` = next free slot).
- Pillbox panel (`p`), several boxes, big slot callout for the highlighted row.
- Free placed, Empty box, Export / Import.
- `install.sh` links it into the iBOM plugin through iBOM's user-file hooks, without changing the plugin.
