// Right-click a misspelled word → suggestions (Atha OS Dev 958d6065 / 71fb519d).
//
//   node scripts/context-menu-test.js
//
// Runs the real buildContextMenuTemplate()/wireContextMenu() from
// src/context-menu.js against stubs, and checks window.js actually wires it.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { buildContextMenuTemplate, wireContextMenu } = require('../src/context-menu');

const calls = [];
const actions = { replace: (w) => calls.push(['replace', w]), addToDictionary: (w) => calls.push(['add', w]) };
const labels = (t) => t.map((i) => i.label || i.role || i.type);

// A misspelled word in a text box: the suggestions first, each one replaces.
let t = buildContextMenuTemplate({
  isEditable: true, misspelledWord: 'recieve', dictionarySuggestions: ['receive', 'relieve'],
  editFlags: { canCut: true, canCopy: true, canPaste: true, canSelectAll: true },
}, actions);
assert.deepStrictEqual(labels(t).slice(0, 3), ['receive', 'relieve', 'Add to Dictionary']);
t[0].click(); t[2].click();
assert.deepStrictEqual(calls, [['replace', 'receive'], ['add', 'recieve']]);
assert.ok(labels(t).includes('cut') && labels(t).includes('paste'), 'a text box also gets Cut/Copy/Paste');

// Misspelled with no suggestions: say so, still offer Add to Dictionary.
t = buildContextMenuTemplate({ isEditable: true, misspelledWord: 'Atha', dictionarySuggestions: [], editFlags: {} }, actions);
assert.deepStrictEqual(labels(t).slice(0, 2), ['No spelling suggestions', 'Add to Dictionary']);
assert.strictEqual(t[0].enabled, false);

// A correctly spelled word in a text box: just the edit items.
t = buildContextMenuTemplate({ isEditable: true, misspelledWord: '', editFlags: { canPaste: true } }, actions);
assert.ok(!labels(t).includes('Add to Dictionary'));
assert.strictEqual(t.find((i) => i.role === 'paste').enabled, true);
assert.strictEqual(t.find((i) => i.role === 'cut').enabled, false);

// Selected text on the page: Copy. Nothing selected, not editable: no menu.
assert.deepStrictEqual(labels(buildContextMenuTemplate({ selectionText: 'hello', editFlags: {} }, actions)), ['copy']);
assert.deepStrictEqual(buildContextMenuTemplate({ selectionText: '  ', editFlags: {} }, actions), []);

// A photo (Dev f1c47779): Save Image As… and Copy Image, each wired to the page.
const imgCalls = [];
const imgActions = { ...actions, saveImage: (u) => imgCalls.push(['save', u]), copyImage: () => imgCalls.push(['copy']) };
t = buildContextMenuTemplate({ mediaType: 'image', srcURL: 'https://x.supabase.co/storage/v1/object/sign/p.jpg?token=a', editFlags: {} }, imgActions);
assert.deepStrictEqual(labels(t), ['Save Image As…', 'Copy Image'], 'a photo gets a menu (it was empty before)');
t[0].click(); t[1].click();
assert.deepStrictEqual(imgCalls, [['save', 'https://x.supabase.co/storage/v1/object/sign/p.jpg?token=a'], ['copy']]);
// A photo with selected text: image items, a separator, then Copy.
assert.deepStrictEqual(labels(buildContextMenuTemplate({ mediaType: 'image', srcURL: 'https://a/b.png', selectionText: 'hi', editFlags: {} }, imgActions)),
  ['Save Image As…', 'Copy Image', 'separator', 'copy']);
// Not a web image (e.g. file:// or no src): no image items.
assert.deepStrictEqual(buildContextMenuTemplate({ mediaType: 'image', srcURL: 'file:///etc/x.png', editFlags: {} }, imgActions), []);
assert.deepStrictEqual(buildContextMenuTemplate({ mediaType: 'image', srcURL: '', editFlags: {} }, imgActions), []);

// wireContextMenu: the right-click event pops the menu, with replace wired to the page.
let handler = null, popped = null;
const wc = {
  on: (ev, fn) => { if (ev === 'context-menu') handler = fn; },
  replaceMisspelling: (w) => calls.push(['wc-replace', w]),
  session: { addWordToSpellCheckerDictionary: (w) => calls.push(['wc-add', w]) },
};
const Menu = { buildFromTemplate: (tpl) => ({ popup: (o) => { popped = { tpl, o }; } }) };
wireContextMenu(wc, { Menu, getWindow: () => 'WIN' });
assert.ok(handler, 'listens for context-menu');
handler({}, { isEditable: true, misspelledWord: 'teh', dictionarySuggestions: ['the'], editFlags: {} });
assert.ok(popped && popped.o.window === 'WIN', 'the menu pops over the window');
popped.tpl[0].click();
assert.deepStrictEqual(calls.slice(-1), [['wc-replace', 'the']]);
// Right-click a photo: Save downloads its URL (Save dialog), Copy copies at the click point.
wc.downloadURL = (u) => calls.push(['wc-download', u]);
wc.copyImageAt = (x, y) => calls.push(['wc-copyimg', x, y]);
handler({}, { mediaType: 'image', srcURL: 'https://a/p.jpg', x: 10, y: 20, editFlags: {} });
popped.tpl[0].click(); popped.tpl[1].click();
assert.deepStrictEqual(calls.slice(-2), [['wc-download', 'https://a/p.jpg'], ['wc-copyimg', 10, 20]]);
popped = null; handler({}, { editFlags: {} });
assert.strictEqual(popped, null, 'an empty menu is never shown');

// And the window actually uses it.
const winSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'window.js'), 'utf8');
assert.match(winSrc, /wireContextMenu\(win\.webContents/, 'window.js wires the context menu');
assert.match(winSrc, /spellcheck: true/, 'spellcheck stays on');
console.log('context-menu-test: ok');
assert.match(winSrc, /wireContextMenu\(childWin\.webContents/, 'a photo opened in a child window gets the menu too (Dev f1c47779)');
