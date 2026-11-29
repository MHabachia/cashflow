import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createControllerChangeHandler } from "../../src/components/pwa/controller-change";

function setup(initiallyControlled: boolean) {
  let reloads = 0;
  const handle = createControllerChangeHandler({ initiallyControlled, reload: () => reloads++ });
  return { handle, reloads: () => reloads };
}

describe("Service Worker: Neuladen bei controllerchange (#75)", () => {
  it("lädt beim ersten Einrichten (vorher kein Controller) nicht neu", () => {
    const s = setup(false);
    s.handle();
    assert.equal(s.reloads(), 0);
  });

  it("lädt bei einem späteren Update in derselben Sitzung neu", () => {
    const s = setup(false);
    s.handle();
    s.handle();
    assert.equal(s.reloads(), 1);
  });

  it("lädt neu, wenn die Seite schon kontrolliert war", () => {
    const s = setup(true);
    s.handle();
    assert.equal(s.reloads(), 1);
  });

  it("lädt bei mehreren Wechseln nur einmal neu", () => {
    const s = setup(true);
    s.handle();
    s.handle();
    s.handle();
    assert.equal(s.reloads(), 1);
  });
});
