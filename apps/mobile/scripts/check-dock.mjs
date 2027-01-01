import assert from 'node:assert/strict';
import { dockBottom, dockGeometry, DOCK_PAD, lensTarget, SWELL, tabAt } from '../src/ui/dock/model.ts';

for (const viewport of [320, 360, 375, 390, 430, 599]) {
  const g = dockGeometry(viewport, 4);
  const side = (viewport - g.width) / 2;
  assert.ok(g.pitch >= 44, 'area di tocco');
  // Selezione a filo dei due estremi e barra simmetrica.
  assert.ok(Math.abs(g.centre(0) - g.pill / 2 - DOCK_PAD) < 1e-9);
  assert.ok(Math.abs(g.centre(3) + g.pill / 2 - (g.width - DOCK_PAD)) < 1e-9);
  // Barra allargata, lente agli estremi e cedimento dell'elastico restano nello schermo.
  const reach = (g.width / 2 - lensTarget(-1000, g) + g.lens / 2) * (1 + SWELL);
  assert.ok(viewport / 2 - reach >= 0, `lente fuori dallo schermo a ${viewport}`);
  assert.ok(side - (g.width * SWELL) / 2 >= 8);
  for (let i = 0; i < 4; i++) {
    assert.equal(tabAt(g.centre(i), g), i);
    assert.equal(tabAt(g.centre(i) - g.pitch * 0.49, g), i);
    assert.equal(tabAt(g.centre(i) + g.pitch * 0.49, g), i);
    assert.equal(lensTarget(g.centre(i), g), g.centre(i));
  }
  assert.equal(tabAt(-50, g), 0);
  assert.equal(tabAt(viewport + 50, g), 3);
}
assert.equal(dockBottom(34), 21);
assert.equal(dockBottom(0), 12);
console.log('Dock, selezione e lente verificati su sei larghezze.');
