import assert from 'node:assert/strict';
import { axisFor, createDockScrollTracker, dockWidth, edge, lensStretch, tabPosition, toggleWidth } from '../src/ui/dock/model.ts';

assert.equal(axisFor(2, 4), null);
assert.equal(axisFor(5, 1), 'x');
assert.equal(axisFor(-18, 7), 'x');
assert.equal(axisFor(3, -32), 'y');
assert.equal(axisFor(6, 40), 'y');

for (const viewport of [320, 360, 375, 390, 430, 768]) {
  const count = 4;
  assert.ok(dockWidth(viewport, count, true) < dockWidth(viewport, count, false));
  for (const small of [true, false]) {
    const track = dockWidth(viewport, count, small) - edge * 2 - toggleWidth;
    const slot = track / count;
    const dock = dockWidth(viewport, count, small);
    const stretch = lensStretch(viewport, dock, slot, small);
    assert.ok(stretch.x > 1.2 && stretch.x <= 1.4 && stretch.y > 1.2);
    // Anche sulla prima scheda restano visibili il bordo e il breve rimbalzo della lente.
    const inset = (viewport - dock) / 2 + edge;
    assert.ok(inset - slot * (stretch.x - 1) * 1.06 / 2 >= 2);
    assert.ok(slot * (stretch.x - 1) / 2 < toggleWidth / 2);
    const at = (x) => tabPosition(x, track, count);
    assert.ok(slot >= 44 && toggleWidth >= 44);
    assert.equal(at(-20), 0);
    assert.equal(at(track + 100), count - 1);
    for (let i = 0; i < count; i++) {
      const centre = (i + 0.5) * slot;
      assert.equal(at(centre), i);
      assert.equal(Math.round(at(centre - slot * 0.49)), i);
      assert.equal(Math.round(at(centre + slot * 0.49)), i);
      if (i < count - 1) {
        assert.equal(at(centre + slot * 0.25), i + 0.25);
        assert.equal(at(centre + slot * 0.5), i + 0.5);
      }
    }
  }
}
console.log('Dock e lente verificati su sei larghezze in entrambe le modalità.');

const home = createDockScrollTracker();
const scroll = (y) => home.update(y, 220);
assert.equal(home.resume(), false);
assert.equal(scroll(-50), null); // Rimbalzo in alto
assert.equal(scroll(0), null);
assert.equal(scroll(10), null);
assert.equal(scroll(22), null);
assert.equal(scroll(32), true);
assert.equal(scroll(31), null);
assert.equal(scroll(35), null);
assert.equal(scroll(29), null);
assert.equal(scroll(23), false); // Risalita anche lontano dalla cima
assert.equal(scroll(120), true);
assert.equal(scroll(250), true);
assert.equal(scroll(225), null);
assert.equal(scroll(220), null); // Il rientro dal rimbalzo non espande il dock
assert.equal(scroll(215), null);
const other = createDockScrollTracker();
assert.equal(other.resume(), false);
assert.equal(other.update(100, 0), null);
assert.equal(other.update(12, 12), null);
assert.equal(home.resume(), true);
assert.equal(scroll(208), null); // Nessuna deriva della scheda precedente
assert.equal(scroll(200), false);
assert.equal(scroll(8), false);
assert.equal(scroll(0), false);
console.log('Scorrimento, inversioni brevi, rimbalzi e cambio scheda verificati.');
