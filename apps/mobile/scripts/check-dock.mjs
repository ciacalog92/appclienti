import assert from 'node:assert/strict';
import { axisFor, dockWidth, edge, tabPosition, toggleWidth } from '../src/ui/dock/model.ts';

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
console.log('Dock verificato su sei larghezze in entrambe le modalità.');
