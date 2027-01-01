// rudebom — pillbox bin slots for InteractiveHtmlBom.
// Installed as web/user.js (symlink) and baked into every generated ibom.html.
//
// Slot code: <box>-<row><col>, e.g. "X-C5" = box X, row C, column 5.
// Hotkeys (outside text fields):  b = bin picker for highlighted row,  p = toggle pillbox panel.
// In picker: x/y/z… = box (remembers last used), a-d + 1-7 in either order = slot, n = next free slot,
//            Enter = confirm sharing a taken slot, Del/Backspace = clear, Esc = close.

(function () {
  // ---------- config ----------
  // Box names in the order they get added. Count per board is set with +/- in the panel.
  const BOX_NAMES = ["X", "Y", "Z", "W", "V", "U"];
  const BOX_COLORS = ["#0e7c73", "#b23a7a", "#5b7d1e", "#a5571c", "#3d5ab8", "#7a6a12"];
  const ALL_BOXES = BOX_NAMES.map((name, i) => ({ name, color: BOX_COLORS[i % BOX_COLORS.length] }));
  const ROWS = [{ key: "A" }, { key: "B" }, { key: "C" }, { key: "D" }];
  const COLS = ["1", "2", "3", "4", "5", "6", "7"];
  const LAST_BOX_KEY = "ibom_pillbox__lastBox"; // global across boards (box on the desk, not per board)

  // ---------- state ----------
  let bins = null;               // ref name -> slot code
  const rowRefs = {};            // bom row id -> [[refName, fpIndex], ...]
  let refToIndex = null;         // ref name -> footprint index
  let currentRefs = null;        // refs of highlighted row
  let ui = {};                   // DOM handles
  let picker = null;             // picker state when open
  let panelCycle = { slot: null, i: 0 };

  // ---------- storage ----------
  function loadBins() {
    if (bins) return bins;
    try { bins = JSON.parse(readStorage("pillbox_bins")) || {}; } catch (e) { bins = {}; }
    return bins;
  }
  function saveBins() { writeStorage("pillbox_bins", JSON.stringify(bins)); }
  let notes = null;              // ref name -> free-text note (e.g. "lost 2")
  function loadNotes() {
    if (notes) return notes;
    try { notes = JSON.parse(readStorage("pillbox_notes")) || {}; } catch (e) { notes = {}; }
    return notes;
  }
  function saveNotes() { writeStorage("pillbox_notes", JSON.stringify(notes)); }
  // "Unsaved" = assignments differ from the last Export/Import (snapshot kept per board).
  function canon(b) { return JSON.stringify(Object.keys(b).sort().map(k => [k, b[k]])); }
  // snapshot = bins, plus notes when there are any (keeps snapshots from before notes existed valid)
  function snap(b, n) { return canon(b) + (n && Object.keys(n).length ? "|" + canon(n) : ""); }
  function markExported(b, n) { writeStorage("pillbox_exported", snap(b, n)); }
  function unexported() { return snap(loadBins(), loadNotes()) !== (readStorage("pillbox_exported") || canon({})); }
  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { } }
  function boxCount() {
    loadBins();
    let n = parseInt(readStorage("pillbox_boxCount")) || 1;
    // never hide a box that still has parts in it
    for (const r in bins) { const s = parseSlot(bins[r]); if (s) n = Math.max(n, BOX_NAMES.indexOf(s.box) + 1); }
    return Math.min(Math.max(n, 1), ALL_BOXES.length);
  }
  function boxes() { return ALL_BOXES.slice(0, boxCount()); }
  function setBoxCount(n) {
    const used = Math.max(0, ...Object.values(loadBins()).map(c => BOX_NAMES.indexOf((parseSlot(c) || {}).box) + 1));
    if (n < used) { alert(`Box ${BOX_NAMES[used - 1]} still has parts assigned. Empty it first.`); return; }
    writeStorage("pillbox_boxCount", String(Math.min(Math.max(n, 1), ALL_BOXES.length)));
    if (!boxes().some(b => b.name === readStorage("pillbox_panelBox"))) writeStorage("pillbox_panelBox", BOX_NAMES[0]);
    refreshAll();
  }
  function lastBox() {
    const b = lsGet(LAST_BOX_KEY);
    return boxes().some(x => x.name === b) ? b : BOX_NAMES[0];
  }

  // ---------- helpers ----------
  function parseSlot(code) {
    const m = /^(.+)-([A-Z])(\d+)$/.exec(code || "");
    return m ? { box: m[1], row: m[2], col: m[3] } : null;
  }
  function boxColor(name) { const b = ALL_BOXES.find(x => x.name === name); return b ? b.color : "#666"; }
  function rowIdx(key) { return ROWS.findIndex(r => r.key === key); }
  function getRefToIndex() {
    if (!refToIndex) {
      refToIndex = {};
      pcbdata.footprints.forEach((f, i) => { refToIndex[f.ref] = i; });
    }
    return refToIndex;
  }
  function slotsOf(refs) {
    loadBins();
    return [...new Set(refs.map(r => bins[r[0]]).filter(Boolean))];
  }
  function refsInSlot(code) {
    loadBins();
    return Object.keys(bins).filter(r => bins[r] === code).sort(refCompare);
  }
  function refCompare(a, b) {
    const ma = /^(\D*)(\d*)/.exec(a), mb = /^(\D*)(\d*)/.exec(b);
    return ma[1] === mb[1] ? (parseInt(ma[2]) || 0) - (parseInt(mb[2]) || 0) : ma[1] < mb[1] ? -1 : 1;
  }
  function placedName() {
    return (settings.checkboxes || []).find(c => c && c.toLowerCase() === "placed");
  }
  function placedSet() {
    const n = placedName();
    return n ? getStoredCheckboxRefs(n) : new Set();
  }
  // Refs ticked Sourced = physically in the box. null when the BOM has no Sourced column.
  function sourcedSet() {
    const n = (settings.checkboxes || []).find(c => c && c.toLowerCase() === "sourced");
    return n ? getStoredCheckboxRefs(n) : null;
  }
  function compactRefs(list, max) {
    if (list.length <= max) return list.join(" ");
    return list.slice(0, max).join(" ") + " +" + (list.length - max);
  }
  function valueOf(ref) {
    const vi = config.fields.indexOf("Value");
    const idx = getRefToIndex()[ref];
    if (vi < 0 || idx === undefined || !pcbdata.bom.fields[idx]) return "";
    return String(pcbdata.bom.fields[idx][vi]);
  }
  // Passives (C, R, L, FB): drop MPN-looking words from Value, add the package size from the footprint.
  // "100nF 50V X7R GRM155R71H104KE14D" + C_0402_… -> main "100nF", sub "50V X7R 0402". Others: Value as is.
  const PASSIVE = /^(C|R|L|FB)\d/;
  function fieldOf(ref, name) {
    const fi = config.fields.indexOf(name), idx = getRefToIndex()[ref];
    if (fi < 0 || idx === undefined || !pcbdata.bom.fields[idx]) return "";
    return String(pcbdata.bom.fields[idx][fi]);
  }
  function describe(ref) {
    const v = valueOf(ref);
    if (!PASSIVE.test(ref)) return { main: v, sub: "" };
    const words = v.split(/\s+/).filter(t => t && !(t.length >= 8 && /[A-Za-z]/.test(t) && /\d/.test(t)));
    const size = (/(?:^|[_:])(0201|0402|0603|0805|1206|1210|1812|2010|2512)(?=_|$)/.exec(fieldOf(ref, "Footprint")) || [])[1];
    return { main: words[0] || v, sub: [...words.slice(1), size].filter(Boolean).join(" ") };
  }
  function cellHTML(occ) {
    const d = describe(occ[0]);
    return `${d.main}${d.sub ? `<small>${d.sub}</small>` : ""}`;
  }
  function badgeHTML(code, big) {
    const s = parseSlot(code);
    if (!s) return "";
    const r = rowIdx(s.row);
    return `<span class="pbx-badge${big ? " pbx-big" : ""}">` +
      (boxCount() > 1 ? `<span class="pbx-box" style="background:${boxColor(s.box)}">${s.box}</span>` : "") +
      `<span class="pbx-slot pbx-row${r}">${s.row}${s.col}</span></span>`;
  }
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  // ---------- hook row creation to learn each row's refs ----------
  const origCreateRowHighlightHandler = window.createRowHighlightHandler;
  window.createRowHighlightHandler = function (rowid, refs, net) {
    rowRefs[rowid] = refs;
    return origCreateRowHighlightHandler(rowid, refs, net);
  };

  // ---------- confirm before a header double-click ticks/clears a whole checkbox column ----------
  const origSetUnsetAll = window.checkboxSetUnsetAllHandler;
  window.checkboxSetUnsetAllHandler = function (name) {
    const run = origSetUnsetAll(name);
    return function () {
      const i = settings.checkboxes.findIndex(c => c.toLowerCase() === name.toLowerCase());
      if (i < 0) return;
      const boxes = [...bombody.childNodes].map(r => r.childNodes[i + 1].childNodes[0]);
      if (!boxes.length) return;
      // same rule as iBOM: clears only if every listed row is fully ticked, otherwise ticks them all
      const clear = boxes.every(b => b.checked && !b.indeterminate);
      if (confirm(`${clear ? "Clear" : "Tick"} "${name}" for all ${boxes.length} listed rows?`)) run();
    };
  };

  // ---------- BOM table column ----------
  function decorateTable() {
    if (typeof bom === "undefined" || !bom || settings.bommode === "netlist") return;
    const headRow = bomhead && bomhead.querySelector("tr");
    if (headRow && !headRow.querySelector("th.pbx-th")) {
      const th = el("th", "pbx-th", "Bin");
      th.title = "Pillbox slot (b = pick, p = panel)";
      headRow.appendChild(th);
      const nth = el("th", "pbx-nth", "Notes");
      nth.title = "Click a cell to write a note (Enter = save, Esc = cancel)";
      headRow.appendChild(nth);
    }
    for (const tr of bom.children) decorateRow(tr);
  }
  function decorateRow(tr) {
    const refs = rowRefs[tr.id];
    if (!refs) return;
    let td = tr.querySelector("td.pbx-td");
    if (!td) {
      td = el("td", "pbx-td");
      td.addEventListener("mousedown", e => e.stopPropagation());
      td.addEventListener("click", e => {
        e.stopPropagation();
        // highlight the row too, so picker and table agree
        const h = highlightHandlers.find(h => h.id === tr.id);
        if (h) h.handler();
        openPicker(tr.id);
      });
      tr.appendChild(td);
    }
    const slots = slotsOf(refs);
    const assigned = refs.filter(r => bins[r[0]]).length;
    if (slots.length === 0) {
      td.innerHTML = `<span class="pbx-empty">+</span>`;
    } else if (slots.length === 1 && assigned === refs.length) {
      td.innerHTML = badgeHTML(slots[0]);
    } else {
      td.innerHTML = slots.map(s => badgeHTML(s)).join(" ") + ` <span class="pbx-mixed">mixed</span>`;
    }
    let ntd = tr.querySelector("td.pbx-ntd");
    if (!ntd) {
      ntd = el("td", "pbx-ntd");
      ntd.addEventListener("mousedown", e => e.stopPropagation());
      ntd.addEventListener("click", e => { e.stopPropagation(); editNote(tr, ntd); });
      tr.appendChild(ntd);
    }
    if (!ntd.querySelector("input")) renderNote(ntd, rowNote(refs));
  }
  function rowNote(refs) {
    loadNotes();
    const r = refs.find(r => notes[r[0]]);
    return r ? notes[r[0]] : "";
  }
  function renderNote(ntd, text) {
    ntd.textContent = text;
    if (!text) ntd.innerHTML = `<span class="pbx-empty">✎</span>`;
  }
  function editNote(tr, ntd) {
    if (ntd.querySelector("input")) return;
    const refs = rowRefs[tr.id] || [];
    const input = el("input", "pbx-ninput");
    input.type = "text";
    input.value = rowNote(refs);
    let done = false;
    const finish = (save) => {
      if (done) return;
      done = true;
      if (save) {
        loadNotes();
        const v = input.value.trim();
        for (const r of refs) { if (v) notes[r[0]] = v; else delete notes[r[0]]; }
        saveNotes();
      }
      renderNote(ntd, rowNote(refs));
      renderMenu();
    };
    input.addEventListener("keydown", e => {
      if (e.key === "Enter") { finish(true); e.preventDefault(); }
      else if (e.key === "Escape") { finish(false); e.preventDefault(); }
      e.stopPropagation();
    });
    input.addEventListener("blur", () => finish(true));
    ntd.textContent = "";
    ntd.appendChild(input);
    input.focus();
  }
  function refreshAll() {
    decorateTable();
    renderPanel();
    renderCallout();
    renderMenu();
    if (picker) renderPicker();
  }

  // ---------- assignment ----------
  function assign(rowid, code) {
    loadBins();
    const refs = rowRefs[rowid] || [];
    for (const r of refs) {
      if (code) bins[r[0]] = code; else delete bins[r[0]];
    }
    saveBins();
    if (code) { lsSet(LAST_BOX_KEY, parseSlot(code).box); tickSourced(rowid); }
    refreshAll();
  }
  // putting a part in a bin means it's in the box: tick the row's Sourced (through iBOM's own handler)
  function tickSourced(rowid) {
    const i = (settings.checkboxes || []).findIndex(c => c && c.toLowerCase() === "sourced");
    const row = document.getElementById(rowid);
    const td = i >= 0 && row && row.querySelectorAll("td")[i + 1];
    const box = td && td.querySelector("input[type=checkbox]");
    if (!box || box.checked && !box.indeterminate) return;
    box.checked = true;
    box.indeterminate = false;
    box.onchange();
  }
  function nextFree(box) {
    loadBins();
    const used = new Set(Object.values(bins));
    for (const r of ROWS) for (const c of COLS) {
      const code = `${box}-${r.key}${c}`;
      if (!used.has(code)) return code;
    }
    return null;
  }

  // ---------- picker ----------
  function openPicker(rowid) {
    if (!rowid || !rowRefs[rowid]) return;
    const slots = slotsOf(rowRefs[rowid]);
    const own = slots.length === 1 ? parseSlot(slots[0]) : null;
    picker = { rowid, box: own ? own.box : lastBox(), row: null, col: null, armed: null, msg: "" };
    ui.pickerWrap.style.display = "flex";
    renderPicker();
  }
  function closePicker() {
    picker = null;
    ui.pickerWrap.style.display = "none";
  }
  function pickerTry(code, confirmed) {
    const others = refsInSlot(code).filter(r => !(rowRefs[picker.rowid] || []).some(x => x[0] === r));
    if (others.length && !confirmed) {
      picker.armed = code;
      picker.msg = `${code.split("-")[1]} in ${picker.box} already holds ${compactRefs(others, 6)}. Enter or click again to share it.`;
      renderPicker();
      return;
    }
    const rowid = picker.rowid;
    closePicker();
    assign(rowid, code);
  }
  function renderPicker() {
    if (!picker) return;
    const refs = rowRefs[picker.rowid] || [];
    const own = new Set(slotsOf(refs));
    const placed = placedSet();
    const map = getRefToIndex();
    const refNames = refs.map(r => r[0]);
    let h = `<div class="pbx-ptitle"><b>${compactRefs(refNames, 8)}</b> <span class="pbx-dim">${(d => d.main + (d.sub ? " " + d.sub : ""))(describe(refNames[0]))}</span></div>`;
    if (boxCount() > 1) h += `<div class="pbx-tabs">` + boxes().map(b =>
      `<button class="pbx-tab${b.name === picker.box ? " on" : ""}" data-box="${b.name}" style="--bc:${b.color}">${b.name}</button>`).join("") + `</div>`;
    h += gridHTML(picker.box, code => {
      const occ = refsInSlot(code);
      const cls = [own.has(code) ? "own" : "", occ.length && !own.has(code) ? "taken" : "",
        picker.armed === code ? "armed" : "",
        occ.length && occ.every(r => placed.has(map[r])) ? "placed" : ""].join(" ");
      return { cls, text: own.has(code) ? "★" : occ.length ? cellHTML(occ) : "", title: occ.length ? occ.join(", ") + " — " + valueOf(occ[0]) : "free" };
    });
    const typed = (picker.row || "·") + (picker.col || "·");
    h += `<div class="pbx-pmsg">${picker.msg || `typed: <b>${typed}</b>`}</div>`;
    h += `<div class="pbx-pfoot"><button data-act="clear">Clear</button><button data-act="next">Next free (n)</button>` +
      `<span class="pbx-dim">${boxCount() > 1 ? "x/y/z box · " : ""}a-d + 1-7 · Esc</span></div>`;
    ui.picker.innerHTML = h;
  }
  function gridHTML(box, cellFn) {
    let h = `<table class="pbx-grid"><tr><th></th>` +
      COLS.map(c => `<th>${c}</th>`).join("") + `</tr>`;
    ROWS.forEach((r, ri) => {
      h += `<tr><th class="pbx-rh pbx-row${ri}">${r.key}</th>`;
      for (const c of COLS) {
        const code = `${box}-${r.key}${c}`;
        const cell = cellFn(code);
        h += `<td class="pbx-cell ${cell.cls}" data-code="${code}" title="${code}: ${cell.title}">${cell.text}</td>`;
      }
      h += `</tr>`;
    });
    return h + `</table>`;
  }
  function pickerClick(e) {
    const t = e.target.closest("[data-box],[data-code],[data-act]");
    if (!t) return;
    if (t.dataset.box) { picker.box = t.dataset.box; picker.armed = null; picker.msg = ""; renderPicker(); }
    else if (t.dataset.code) pickerTry(t.dataset.code, picker.armed === t.dataset.code);
    else if (t.dataset.act === "clear") { const id = picker.rowid; closePicker(); assign(id, null); }
    else if (t.dataset.act === "next") pickerNext();
  }
  function pickerNext() {
    const code = nextFree(picker.box);
    if (code) pickerTry(code, true);
    else { picker.msg = `Box ${picker.box} is full.`; renderPicker(); }
  }
  function pickerKey(e) {
    const k = e.key;
    const up = k.length === 1 ? k.toUpperCase() : k;
    if (k === "Escape") closePicker();
    else if (k === "Delete" || k === "Backspace") { const id = picker.rowid; closePicker(); assign(id, null); }
    else if (k === "Enter") { if (picker.armed) pickerTry(picker.armed, true); }
    else if (k === "n" || k === "N") pickerNext();
    else if (boxes().some(b => b.name === up)) { picker.box = up; picker.armed = null; picker.msg = ""; renderPicker(); }
    else if (ROWS.some(r => r.key === up)) { picker.row = up; maybeCommit(); }
    else if (COLS.includes(k)) { picker.col = k; maybeCommit(); }
    function maybeCommit() {
      picker.armed = null; picker.msg = "";
      if (picker.row && picker.col) {
        const code = `${picker.box}-${picker.row}${picker.col}`;
        picker.row = picker.col = null;
        pickerTry(code, false);
      } else renderPicker();
    }
  }

  // ---------- panel ----------
  function panelBox() {
    const b = readStorage("pillbox_panelBox");
    return boxes().some(x => x.name === b) ? b : lastBox();
  }
  function renderPanel() {
    if (!ui.panel || ui.panel.style.display === "none") return;
    const box = panelBox();
    const placed = placedSet(), sourced = sourcedSet();
    const map = getRefToIndex();
    const cur = new Set(currentRefs ? slotsOf(currentRefs) : []);
    let h = `<div class="pbx-phead"><span>Pillbox</span><span class="pbx-tabs">` + (boxCount() < 2 ? "" : boxes().map(b =>
      `<button class="pbx-tab${b.name === box ? " on" : ""}" data-pbox="${b.name}" style="--bc:${b.color}">${b.name}</button>`).join("")) +
      `</span><span><button data-pact="close" title="p">×</button></span></div>`;
    h += gridHTML(box, code => {
      const occ = refsInSlot(code);
      // assigned but not ticked Sourced yet: the bin is still physically empty
      const empty = occ.length && sourced && !occ.every(r => sourced.has(map[r]));
      const cls = [occ.length ? (empty ? "toload" : "taken") : "", cur.has(code) ? "cur" : "",
        occ.length && occ.every(r => placed.has(map[r])) ? "placed" : ""].join(" ");
      const text = occ.length ? `<span class="pbx-qty">${occ.length}</span>` + cellHTML(occ) : "";
      return { cls, text, title: occ.length ? occ.join(", ") + " — " + valueOf(occ[0]) + (empty ? " (not loaded yet)" : "") : "free" };
    });
    h += `<div class="pbx-pfoot"><button data-pact="freeplaced" title="Clear slots whose parts are all placed">Free placed</button>` +
      `<button data-pact="clearbox">Empty ${boxCount() > 1 ? box : "box"}</button></div>`;
    ui.panel.innerHTML = h;
  }
  function panelClick(e) {
    const t = e.target.closest("[data-pbox],[data-code],[data-pact]");
    if (!t) return;
    loadBins();
    if (t.dataset.pbox) { writeStorage("pillbox_panelBox", t.dataset.pbox); renderPanel(); return; }
    if (t.dataset.code) return highlightSlot(t.dataset.code);
    const act = t.dataset.pact;
    if (act === "close") togglePanel(false);
    else if (act === "togglepanel") togglePanel(t.checked);
    else if (act === "addbox") setBoxCount(boxCount() + 1);
    else if (act === "rmbox") setBoxCount(boxCount() - 1);
    else if (act === "freeplaced") {
      const placed = placedSet(), map = getRefToIndex();
      const bySlot = {};
      for (const r in bins) (bySlot[bins[r]] = bySlot[bins[r]] || []).push(r);
      let n = 0;
      for (const s in bySlot) if (bySlot[s].every(r => placed.has(map[r]))) { bySlot[s].forEach(r => delete bins[r]); n++; }
      saveBins(); refreshAll();
    } else if (act === "clearbox") {
      const box = panelBox();
      if (!confirm(boxCount() > 1 ? `Remove all slot assignments in box ${box} for this board?` : "Remove all slot assignments for this board?")) return;
      for (const r in bins) if (parseSlot(bins[r]).box === box) delete bins[r];
      saveBins(); refreshAll();
    } else if (act === "export") {
      const d = new Date(), p2 = n => String(n).padStart(2, "0");   // local time, sorts by name
      const day = [d.getFullYear(), p2(d.getMonth() + 1), p2(d.getDate())], time = [p2(d.getHours()), p2(d.getMinutes()), p2(d.getSeconds())];
      const data = { type: "ibom-pillbox", version: 2, board: pcbdata.metadata.title, revision: pcbdata.metadata.revision, exported: `${day.join("-")} ${time.join(":")}`, bins, notes: loadNotes() };
      saveFile(`${pcbdata.metadata.title}.${day.join("")}-${time.join("")}.pillbox.json`, new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      markExported(bins, notes); renderMenu();
    } else if (act === "import") importBins();
  }
  function renderMenu() {
    if (!ui.menu) return;
    const open = ui.panel.style.display !== "none";
    ui.menuBtn.classList.toggle("pbx-on", open);
    const n = boxCount();
    const dirty = unexported();
    ui.menuBtn.classList.toggle("pbx-dirty", dirty);
    ui.menuBtn.title = "Pillbox panel (p) — hover for options" + (dirty ? "\nChanges not exported yet" : "");
    ui.menu.innerHTML =
      `<div class="menu-label menu-label-top pbx-mhead">Pillbox</div>` +
      `<label class="menu-label"><input type="checkbox" data-pact="togglepanel"${open ? " checked" : ""}> Show pillbox panel <span class="pbx-dim">(p)</span></label>` +
      `<div class="menu-label pbx-mrow">Boxes for this board <span class="pbx-count">` +
      `<button data-pact="rmbox" title="Remove last box">−</button><b>${n}</b>` +
      `<button data-pact="addbox" title="Add a box">+</button></span>` +
      (n < 2 ? "" : `<div class="pbx-mboxes">${boxes().map(b => `<span class="pbx-badge"><span class="pbx-box" style="background:${b.color}">${b.name}</span></span>`).join(" ")}` +
      ` <span class="pbx-dim">picker opens on ${lastBox()}</span></div>`) + `</div>` +
      `<div class="menu-label pbx-mrow"><span>Slot assignments${dirty ? ` <span class="pbx-unsaved">● not exported</span>` : ""}</span><span class="pbx-count">` +
      `<button data-pact="export">Export</button><button data-pact="import">Import</button></span></div>` +
      `<div class="menu-label pbx-help"><b>b</b> pick slot for highlighted row · <b>p</b> panel<br>` +
      `In picker: <b>c5</b> or <b>5c</b> assign · <b>n</b> next free${n > 1 ? " · <b>x/y/z</b> box" : ""} · <b>Del</b> clear · <b>Esc</b></div>`;
  }
  function highlightSlot(code) {
    const occ = refsInSlot(code);
    if (!occ.length) return;
    const map = getRefToIndex();
    // distinct rows (handlers) for refs in this slot; cycle on repeated clicks
    const handlers = [...new Set(occ.map(r => footprintIndexToHandler[map[r]]).filter(Boolean))];
    if (!handlers.length) return;
    panelCycle = panelCycle.slot === code ? { slot: code, i: panelCycle.i + 1 } : { slot: code, i: 0 };
    handlers[panelCycle.i % handlers.length]();
    if (currentHighlightedRowId) smoothScrollToRow(currentHighlightedRowId);
  }
  function importBins() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = () => {
      const f = input.files[0];
      if (!f) return;
      f.text().then(txt => {
        let d;
        try { d = JSON.parse(txt); } catch (e) { return alert("Not valid JSON."); }
        if (d.type !== "ibom-pillbox" || !d.bins) return alert("Not an ibom-pillbox export.");
        if (d.board !== pcbdata.metadata.title &&
          !confirm(`File is for board "${d.board}", this is "${pcbdata.metadata.title}". Import anyway?`)) return;
        const replace = confirm("OK = replace current assignments, Cancel = merge into them.");
        loadBins(); loadNotes();
        if (replace) { bins = {}; notes = {}; }
        Object.assign(bins, d.bins);
        Object.assign(notes, d.notes || {});
        saveBins(); saveNotes(); markExported(d.bins, d.notes); refreshAll();
      });
    };
    input.click();
  }
  function togglePanel(show) {
    if (show === undefined) show = ui.panel.style.display === "none";
    ui.panel.style.display = show ? "block" : "none";
    writeStorage("pillbox_panel", show ? "1" : "0");
    renderPanel();
    renderMenu();
  }

  // ---------- callout for highlighted row ----------
  function renderCallout() {
    if (!ui.callout) return;
    const slots = currentRefs ? slotsOf(currentRefs) : [];
    if (!slots.length && !sub) { ui.callout.style.display = "none"; return; }
    ui.callout.innerHTML = slots.map(s => badgeHTML(s, true)).join("") +
      (sub ? `<b style="font:bold 28px Verdana,sans-serif">${sub.refs[sub.i][0]}` +
        (sub.refs.length > 1 ? ` &nbsp;${sub.i + 1}/${sub.refs.length}` : "") + `</b>` : "");
    ui.callout.style.display = "flex";
  }

  // ---------- events ----------
  EventHandler.registerCallback(IBOM_EVENT_TYPES.BOM_BODY_CHANGE_EVENT, () => {
    currentRefs = null;
    sub = null;
    decorateTable();
    renderCallout();
    renderPanel();
  });
  EventHandler.registerCallback(IBOM_EVENT_TYPES.HIGHLIGHT_EVENT, (e) => {
    currentRefs = e.args.refs;
    sub = null;
    renderCallout();
    renderPanel();
  });
  EventHandler.registerCallback(IBOM_EVENT_TYPES.CHECKBOX_CHANGE_EVENT, () => renderPanel());

  // numpad: one part at a time. Slots in pillbox order, column first: X 1A 1B 1C 1D 2A ..., then Y, Z; no slot last.
  // Inside a slot the parts go nearest-neighbour from the top left, so the hand moves little.
  let sub = null;                // {id: row id, refs: [[ref, index], ...] in placing order, i: current one}
  function slotList() {
    const bins = loadBins();
    const pos = id => {
      const code = (rowRefs[id] || []).map(r => bins[r[0]]).find(Boolean);
      const m = /^(.)-(.)(\d+)$/.exec(code || "");
      return m ? BOX_NAMES.indexOf(m[1]) * 1e4 + m[3] * 100 + m[2].charCodeAt(0) : Infinity;
    };
    return highlightHandlers.map((h, i) => ({ h, i, p: pos(h.id) }))
      .filter(x => (rowRefs[x.h.id] || []).length)
      .sort((a, b) => a.p === b.p ? a.i - b.i : a.p - b.p).map(x => x.h);
  }
  function placingOrder(id) {
    const at = r => { const b = pcbdata.footprints[r[1]].bbox; return b.pos; };
    const left = rowRefs[id].slice().sort((a, b) => (at(a)[0] + at(a)[1]) - (at(b)[0] + at(b)[1])), out = [left.shift()];
    while (left.length) {
      const [x, y] = at(out[out.length - 1]);
      let best = 0, bd = Infinity;
      left.forEach((r, k) => { const d = Math.hypot(at(r)[0] - x, at(r)[1] - y); if (d < bd) { bd = d; best = k; } });
      out.push(left.splice(best, 1)[0]);
    }
    return out;
  }
  function selectPart(h, refs, i) {
    if (h.id !== currentHighlightedRowId) h.handler();   // fires HIGHLIGHT_EVENT, which clears sub
    sub = { id: h.id, refs, i };
    highlightedFootprints = [refs[i][1]];
    drawHighlights();
    renderCallout();
    smoothScrollToRow(h.id);
  }
  function tickPlaced(id, ref) {
    const name = placedName();
    if (!name) return;
    setTick("placed", [ref[0]], true);
    if (settings.markWhenChecked === name) markedFootprints.add(ref[1]);
    const row = document.getElementById(id);
    const cell = row.childNodes[settings.checkboxes.indexOf(name) + 1 + settings.columnOrder.indexOf("checkboxes")];
    const box = cell && cell.childNodes[0];
    if (box && box.type === "checkbox") {
      setBomCheckboxState(name, box, rowRefs[id]);
      if (settings.markWhenChecked === name) row.classList.toggle("checked", box.checked);
    }
    renderPanel();
  }
  function numpadNext() {
    const list = slotList(), at = list.findIndex(h => h.id === currentHighlightedRowId);
    const open = refs => { const p = placedSet(); return refs.findIndex(r => !p.has(r[1])); };
    if (at >= 0) {
      const h = list[at], refs = placingOrder(h.id), picked = sub && sub.id === h.id;
      const cur = picked ? sub.i : refs.length === 1 ? 0 : -1;
      if (cur >= 0) tickPlaced(h.id, refs[cur]);
      // strictly the next one in order, ticked or not, so going forward after + never skips
      if (cur < 0) return selectPart(h, refs, Math.max(0, open(refs)));
      if (cur + 1 < refs.length) return selectPart(h, refs, cur + 1);
      if (at + 1 < list.length) return selectPart(list[at + 1], placingOrder(list[at + 1].id), 0);
    }
    // nothing selected yet, or the end of the list: first part not ticked
    for (let k = 1; k <= list.length; k++) {
      const h = list[k - 1], refs = placingOrder(h.id), i = open(refs);
      if (i >= 0) return selectPart(h, refs, i);
    }
    drawHighlights();
    ui.callout.innerHTML = '<b style="font:bold 28px Verdana,sans-serif">All placed</b>';
    ui.callout.style.display = "flex";
  }
  function numpadBack() {
    const list = slotList(), at = list.findIndex(h => h.id === currentHighlightedRowId);
    if (!list.length) return;
    if (sub && at >= 0 && sub.id === list[at].id && sub.i > 0) return selectPart(list[at], sub.refs, sub.i - 1);
    const h = list[at < 0 ? list.length - 1 : (at - 1 + list.length) % list.length], refs = placingOrder(h.id);
    selectPart(h, refs, refs.length - 1);
  }

  window.addEventListener("keydown", (e) => {
    if (picker) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      pickerKey(e);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const a = document.activeElement;
    // typing a note: let the input have every key; its own handler stops them reaching iBOM (arrows, n)
    if (a && a.classList && a.classList.contains("pbx-ninput")) return;
    if (a && (a.tagName === "INPUT" && a.type !== "checkbox" || a.tagName === "TEXTAREA")) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "b") { openPicker(currentHighlightedRowId); e.preventDefault(); e.stopPropagation(); }
    else if (e.key === "p") { togglePanel(); e.preventDefault(); e.stopPropagation(); }
    // numpad keys only (not the main Enter / +), one-handed while placing: Enter = next row, + = previous row
    else if (e.code === "NumpadEnter" || e.code === "NumpadAdd") {
      const fwd = e.code === "NumpadEnter";
      if (!fwd) numpadBack();                       // + leaves the ticks alone
      else if (!e.repeat) numpadNext();             // a held Enter must not tick its way down the list
      e.preventDefault(); e.stopPropagation();
    }
  }, true);

  // iBOM highlights the row under the mouse; when the numpad scrolls the list, rows slide under a resting pointer and
  // would steal the selection. So hover is off from the first numpad key until a row is clicked.
  let numpadMode = false;
  const inTable = e => e.target.closest && e.target.closest("#bombody tr");
  window.addEventListener("keydown", e => { if (e.code === "NumpadEnter" || e.code === "NumpadAdd") numpadMode = true; }, true);
  window.addEventListener("mousemove", e => { if (numpadMode && inTable(e)) e.stopPropagation(); }, true);
  window.addEventListener("mousedown", e => {
    const tr = numpadMode && inTable(e);
    if (!tr) return;
    numpadMode = false;
    const h = highlightHandlers.find(x => x.id === tr.id);
    if (h) h.handler();
  }, true);

  // keep zoom, pan and the split sizes across a reload of the tab
  window.addEventListener("pagehide", () => {
    const v = l => { const t = l.transform; return [t.panx, t.pany, t.zoom]; };
    try {
      sessionStorage.setItem("pbx_view", JSON.stringify({ f: v(allcanvas.front), b: v(allcanvas.back),
        s: bomsplit && bomsplit.getSizes(), c: canvassplit && canvassplit.getSizes() }));
    } catch (e) {}
  });
  window.addEventListener("load", () => {
    try {
      const o = JSON.parse(sessionStorage.getItem("pbx_view"));
      if (!o) return;
      if (o.s && bomsplit) bomsplit.setSizes(o.s);
      if (o.c && canvassplit) canvassplit.setSizes(o.c);
      for (const [l, v] of [[allcanvas.front, o.f], [allcanvas.back, o.b]]) [l.transform.panx, l.transform.pany, l.transform.zoom] = v;
      resizeAll();
    } catch (e) {}
  });

  // ---------- pin 1 pad of the selected part flashes ----------
  // Chips: pin 1. Diodes (pad 1 = cathode): where the band goes. Polarised caps: +. Nothing for R, C, L, connectors or
  // 3-pin parts, which only fit one way.
  function pin1Of(i) {
    const f = pcbdata.footprints[i], ref = f.ref, fp = fieldOf(ref, "Footprint");
    const names = new Set(f.pads.map(p => p.pos.join()));
    const kind = /^D\d/.test(ref) && f.pads.length === 2 ? "band" : /^C\d/.test(ref) && /(^|:)CP_/.test(fp) ? "+" :
      /^(U|IC|Q)\d/.test(ref) && names.size > 3 ? "1" : null;
    const pad = kind && f.pads.find(p => p.pin1);
    return pad ? { pad, pos: pad.pos, layer: f.layer } : null;
  }
  function placePin1() {
    requestAnimationFrame(placePin1);
    const r = ui.pin1;
    if (!r) return;
    const m = highlightedFootprints.length === 1 ? pin1Of(highlightedFootprints[0]) : null;
    const back = m && m.layer === "B", l = m && allcanvas[back ? "back" : "front"];
    const b = m && document.getElementById(back ? "backcanvas" : "frontcanvas").getBoundingClientRect();
    if (!m || !b.width) { r.style.display = "none"; return; }
    const t = l.transform;
    const v = rotateVector(m.pos, settings.boardRotation + (back && settings.offsetBackRotation ? 180 : 0));
    const cx = ((back ? -t.s * v[0] - t.x : t.s * v[0] + t.x) + t.panx) * t.zoom / devicePixelRatio + b.left;
    const cy = (t.s * v[1] + t.y + t.pany) * t.zoom / devicePixelRatio + b.top;
    if (cx < b.left || cx > b.right || cy < b.top || cy > b.bottom) { r.style.display = "none"; return; }
    const k = t.s * t.zoom / devicePixelRatio, a = (m.pad.angle || 0) - settings.boardRotation;
    r.style.display = "block";
    r.style.left = cx + "px"; r.style.top = cy + "px";
    r.style.width = Math.max(7, m.pad.size[0] * k) + "px"; r.style.height = Math.max(7, m.pad.size[1] * k) + "px";
    r.style.transform = `translate(-50%, -50%) rotate(${back ? a : -a}deg)`;
  }

  // ---------- flag on the board map: ref + bin of the part under the mouse ----------
  // Same screen -> board maths as iBOM's handleMouseClick. Overlapping parts: the smallest one wins.
  function refAt(layerdict, div, cx, cy) {
    const b = div.getBoundingClientRect(), t = layerdict.transform, flip = layerdict.layer === "B";
    let x = devicePixelRatio * (cx - b.left) / t.zoom - t.panx;
    x = flip ? (x + t.x) / -t.s : (x - t.x) / t.s;
    const y = (devicePixelRatio * (cy - b.top) / t.zoom - t.y - t.pany) / t.s;
    const v = rotateVector([x, y], -settings.boardRotation + (flip && settings.offsetBackRotation ? -180 : 0));
    const area = i => { const s = pcbdata.footprints[i].bbox.size; return s[0] * s[1]; };
    const hit = bboxHitScan(layerdict.layer, ...v).sort((a, b) => area(a) - area(b))[0];
    return hit === undefined ? null : pcbdata.footprints[hit].ref;
  }
  function moveFlag(e) {
    if (!ui.flag) return;
    let ref = null;
    if (!e.buttons && e.target.closest) {
      for (const [id, side] of [["frontcanvas", "front"], ["backcanvas", "back"]]) {
        const div = e.target.closest("#" + id);
        if (div) ref = refAt(allcanvas[side], div, e.clientX, e.clientY);
      }
    }
    if (!ref) { ui.flag.style.display = "none"; return; }
    const code = loadBins()[ref];
    ui.flag.innerHTML = `<b>${ref}</b>` + (code ? badgeHTML(code) : `<span class="pbx-dim">no bin</span>`);
    ui.flag.style.display = "flex";
    const w = ui.flag.offsetWidth, h = ui.flag.offsetHeight;
    ui.flag.style.left = (e.clientX + 16 + w > innerWidth ? e.clientX - 12 - w : e.clientX + 16) + "px";
    ui.flag.style.top = Math.max(4, e.clientY - h - 10) + "px";
  }
  // capture: iBOM stops propagation while dragging. Wheel: wait until iBOM has zoomed.
  document.addEventListener("pointermove", moveFlag, true);
  document.addEventListener("pointerdown", () => { if (ui.flag) ui.flag.style.display = "none"; }, true);
  document.addEventListener("wheel", e => setTimeout(() => moveFlag(e)), { capture: true, passive: true });
  document.documentElement.addEventListener("pointerleave", () => { if (ui.flag) ui.flag.style.display = "none"; });

  window.addEventListener("load", () => {
    const root = document.getElementById("topmostdiv");
    ui.flag = el("div", "pbx-flag");
    ui.callout = el("div", "pbx-callout");
    ui.panel = el("div", "pbx-panel");
    ui.pickerWrap = el("div", "pbx-pickerwrap");
    ui.picker = el("div", "pbx-picker");
    ui.pickerWrap.appendChild(ui.picker);
    ui.pickerWrap.addEventListener("mousedown", e => { if (e.target === ui.pickerWrap) closePicker(); });
    ui.picker.addEventListener("click", pickerClick);
    ui.panel.addEventListener("click", panelClick);
    ui.callout.addEventListener("click", () => openPicker(currentHighlightedRowId));
    ui.callout.title = "Click to change slot (b)";
    ui.pin1 = el("div", "pbx-pin1");
    root.append(ui.pin1);
    placePin1();
    root.append(ui.callout, ui.panel, ui.pickerWrap, ui.flag);
    const controls = document.getElementById("bomcontrols");
    if (controls) {
      const wrap = el("div", "hideonprint menu pbx-menu");
      ui.menuBtn = el("button", "pbx-btn");
      ui.menuBtn.title = "Pillbox panel (p) — hover for options";
      ui.menuBtn.addEventListener("click", () => togglePanel());
      ui.menu = el("div", "menu-content pbx-menucontent");
      ui.menu.addEventListener("click", panelClick);
      wrap.append(ui.menuBtn, ui.menu);
      controls.appendChild(wrap);
    }
    ui.panel.style.display = readStorage("pillbox_panel") === "1" ? "block" : "none";
    // placed parts green on the board: turn on iBOM's own "Mark when checked: Placed" once per board, then leave it to the user
    if (!readStorage("pillbox_markSet") && placedName()) {
      setMarkWhenChecked(placedName());
      populateMarkWhenCheckedOptions();
      writeStorage("pillbox_markSet", "1");
    }
    refreshAll();
  });

  // ---------- live link: apply changes that pillbox-live.py writes next to this page ----------
  // file:// pages can't fetch(), but they can load a script: pillbox-live.js calls ibomPillboxLive({board, cmds}).
  // Only polls when that file exists at page load. Each cmd: {id, ref, bin?: "X-A5"|null, placed?: bool, sourced?: bool}.
  // bin applies to the part's whole BOM group (one bag); placed/sourced to that one ref.
  function setTick(kind, refs, on) {
    const name = (settings.checkboxes || []).find(c => c && c.toLowerCase() === kind);
    if (!name) return;
    const set = getStoredCheckboxRefs(name), map = getRefToIndex();
    for (const r of refs) { if (on) set.add(map[r]); else set.delete(map[r]); }
    settings.checkboxStoredRefs[name] = [...set].join(",");
    writeStorage("checkbox_" + name, settings.checkboxStoredRefs[name]);
    updateCheckboxStats(name);
  }
  window.ibomPillboxLive = function (data) {
    if (data.board !== pcbdata.metadata.title) return;
    const last = parseInt(readStorage("pillbox_liveId")) || 0;
    const todo = data.cmds.filter(c => c.id > last && c.ref in getRefToIndex());
    if (!todo.length) return;
    if (picker || document.querySelector(".pbx-ninput")) return;   // busy: retry on the next poll
    loadBins();
    for (const c of todo) {
      if ("bin" in c) {
        const row = pcbdata.bom.both.find(g => g.some(r => r[0] === c.ref));
        const refs = row ? row.map(r => r[0]) : [c.ref];
        for (const r of refs) { if (c.bin) bins[r] = c.bin; else delete bins[r]; }
        if (c.bin) { lsSet(LAST_BOX_KEY, parseSlot(c.bin).box); setTick("sourced", refs, true); }
      }
      if ("sourced" in c) setTick("sourced", [c.ref], c.sourced);
      if ("placed" in c) setTick("placed", [c.ref], c.placed);
    }
    saveBins();
    writeStorage("pillbox_liveId", String(todo[todo.length - 1].id));
    populateBomTable();
    refreshAll();
    // show the last change: highlight its row and part
    const ref = todo[todo.length - 1].ref;
    const id = Object.keys(rowRefs).find(k => document.getElementById(k) && rowRefs[k].some(r => r[0] === ref));
    const h = highlightHandlers.find(h => h.id === id);
    if (h) { h.handler(); smoothScrollToRow(id); }
  };
  function pollLive() {
    const s = document.createElement("script");
    s.src = "pillbox-live.js?" + Date.now();
    s.onload = () => { s.remove(); setTimeout(pollLive, 1000); };
    s.onerror = () => s.remove();
    document.head.appendChild(s);
  }
  window.addEventListener("load", pollLive);

  // small API for poking from the console
  window.ibomPillbox = { assign, openPicker, togglePanel, get bins() { return loadBins(); }, get notes() { return loadNotes(); } };
})();
