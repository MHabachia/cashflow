import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { watchRegistration } from "../../src/components/pwa/registration-watch";

class FakeWorker extends EventTarget {
  state = "installing";
}

class FakeRegistration extends EventTarget {
  waiting: FakeWorker | null = null;
  installing: FakeWorker | null = null;
  updates = 0;
  failUpdate = false;
  async update() {
    this.updates++;
    if (this.failUpdate) throw new Error("offline");
  }
}

class FakeDocument extends EventTarget {
  visibilityState = "visible";
}

/** Lässt ausstehende Promise-Callbacks laufen */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

function setup(options: { reg?: FakeRegistration; controlled?: boolean } = {}) {
  const reg = options.reg ?? new FakeRegistration();
  const doc = new FakeDocument();
  const waiting: FakeWorker[] = [];
  const errors: string[] = [];
  let resolveRegistration!: (r: FakeRegistration | undefined) => void;
  const registration = new Promise<FakeRegistration | undefined>((r) => (resolveRegistration = r));

  const watch = () =>
    watchRegistration({
      getRegistration: () => registration,
      isControlled: () => options.controlled ?? true,
      onWaiting: (w) => waiting.push(w),
      onError: (message) => errors.push(message),
      doc,
    });

  return { reg, doc, waiting, errors, watch, resolve: () => resolveRegistration(reg) };
}

describe("Service Worker: Registrierung beobachten (#79)", () => {
  it("sucht bei Rückkehr in die App nach Updates", async () => {
    const s = setup();
    s.watch();
    s.resolve();
    await flush();
    s.doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(s.reg.updates, 1);
  });

  it("sucht nicht, solange die App im Hintergrund ist", async () => {
    const s = setup();
    s.watch();
    s.resolve();
    await flush();
    s.doc.visibilityState = "hidden";
    s.doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(s.reg.updates, 0);
  });

  it("entfernt den visibilitychange-Listener beim Aufräumen", async () => {
    const s = setup();
    const stop = s.watch();
    s.resolve();
    await flush();
    stop();
    s.doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(s.reg.updates, 0);
  });

  it("prüft nach erneutem Einbinden nur einmal statt doppelt", async () => {
    const s = setup();
    const stopFirst = s.watch();
    s.resolve();
    await flush();
    stopFirst();
    s.watch();
    await flush();
    s.doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(s.reg.updates, 1);
  });

  it("meldet nichts an, wenn die Registrierung erst nach dem Aufräumen auflöst", async () => {
    const s = setup();
    const stop = s.watch();
    stop();
    s.resolve();
    await flush();
    s.doc.dispatchEvent(new Event("visibilitychange"));
    s.reg.installing = new FakeWorker();
    s.reg.dispatchEvent(new Event("updatefound"));
    s.reg.installing.state = "installed";
    s.reg.installing.dispatchEvent(new Event("statechange"));
    assert.equal(s.reg.updates, 0);
    assert.deepEqual(s.waiting, []);
  });

  it("meldet eine bereits wartende Version", async () => {
    const reg = new FakeRegistration();
    reg.waiting = new FakeWorker();
    const s = setup({ reg });
    s.watch();
    s.resolve();
    await flush();
    assert.deepEqual(s.waiting, [reg.waiting]);
  });

  it("meldet eine wartende Version nicht, wenn die Seite unkontrolliert ist", async () => {
    const reg = new FakeRegistration();
    reg.waiting = new FakeWorker();
    const s = setup({ reg, controlled: false });
    s.watch();
    s.resolve();
    await flush();
    assert.deepEqual(s.waiting, []);
  });

  it("meldet eine neu installierte Version", async () => {
    const s = setup();
    s.watch();
    s.resolve();
    await flush();
    const worker = new FakeWorker();
    s.reg.installing = worker;
    s.reg.dispatchEvent(new Event("updatefound"));
    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));
    assert.deepEqual(s.waiting, [worker]);
  });

  it("entfernt den updatefound-Listener beim Aufräumen", async () => {
    const s = setup();
    const stop = s.watch();
    s.resolve();
    await flush();
    stop();
    const worker = new FakeWorker();
    s.reg.installing = worker;
    s.reg.dispatchEvent(new Event("updatefound"));
    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));
    assert.deepEqual(s.waiting, []);
  });

  it("meldet keine Version, deren Installation erst nach dem Aufräumen endet", async () => {
    const s = setup();
    const stop = s.watch();
    s.resolve();
    await flush();
    const worker = new FakeWorker();
    s.reg.installing = worker;
    s.reg.dispatchEvent(new Event("updatefound"));
    stop();
    worker.state = "installed";
    worker.dispatchEvent(new Event("statechange"));
    assert.deepEqual(s.waiting, []);
  });

  it("meldet einen fehlgeschlagenen Update-Versuch statt ihn zu verschlucken", async () => {
    const s = setup();
    s.reg.failUpdate = true;
    s.watch();
    s.resolve();
    await flush();
    s.doc.dispatchEvent(new Event("visibilitychange"));
    await flush();
    assert.deepEqual(s.errors, ["Suche nach App-Update fehlgeschlagen"]);
  });

  it("meldet eine nicht lesbare Registrierung", async () => {
    const doc = new FakeDocument();
    const errors: string[] = [];
    watchRegistration({
      getRegistration: () => Promise.reject(new Error("SecurityError")),
      isControlled: () => true,
      onWaiting: () => {},
      onError: (message) => errors.push(message),
      doc,
    });
    await flush();
    assert.deepEqual(errors, ["Service-Worker-Registrierung nicht lesbar"]);
  });
});
