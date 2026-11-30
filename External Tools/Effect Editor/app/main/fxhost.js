// fxhost.js - the main process's side of the worker (fxworker.js): one request at a time in order, each answered.
import { Worker } from 'node:worker_threads';
import nodePath from 'node:path';

export class FxHost {
  constructor(app_dir) { this.app_dir = app_dir; this.w = null; this.next = 1; this.wait = new Map(); this.opened = null; }
  start() {
    if (this.w) return;
    this.w = new Worker(nodePath.join(this.app_dir, 'main', 'fxworker.js'), { workerData: { app_dir: this.app_dir } });
    // a restarted worker gets the last opened folder again first (the worker answers in order)
    if (this.opened) { const id = this.next++; this.wait.set(id, () => {}); this.w.postMessage({ id, op: this.opened.op, args: this.opened.args }); }
    this.w.on('message', (m) => { const f = this.wait.get(m.id); if (f) { this.wait.delete(m.id); f(m); } });
    this.w.on('error', (e) => { for (const f of this.wait.values()) f({ refused: 'the reader worker stopped: ' + e.message }); this.wait.clear(); this.w = null; });
  }
  call(op, args) {
    this.start();
    const id = this.next++;
    if (op === 'open') this.opened = { op, args };
    return new Promise((res) => { this.wait.set(id, res); this.w.postMessage({ id, op, args }); });
  }
  close() { if (this.w) this.w.terminate(); this.w = null; }
}
