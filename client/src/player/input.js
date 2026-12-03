/**
 * Keyboard / mouse input with pointer lock, edge-triggered keys and mouse
 * delta accumulation. Consumed once per frame by the controller and weapons.
 */

export class InputManager {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { dx: 0, dy: 0 };
    this.sensitivity = 0.0022;
    this.locked = false;
    this.firing = false;
    this.buttons = 0;
    /** @type {Array<(locked: boolean) => void>} */
    this.lockListeners = [];

    this.onKeyDown = (e) => {
      if (e.repeat) return;
      if (['Tab', 'Space', 'ShiftLeft', 'ControlLeft'].includes(e.code) && this.locked) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      this.pressed.add(e.code);
    };
    this.onKeyUp = (e) => {
      this.keys.delete(e.code);
    };
    this.onMouseMove = (e) => {
      if (!this.locked) return;
      this.mouse.dx += e.movementX || 0;
      this.mouse.dy += e.movementY || 0;
    };
    this.onMouseDown = (e) => {
      this.buttons = e.buttons;
      if (e.button === 0) this.firing = true;
    };
    this.onMouseUp = (e) => {
      this.buttons = e.buttons;
      if (e.button === 0) this.firing = false;
    };
    this.onLockChange = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.keys.clear();
        this.firing = false;
        this.buttons = 0;
      }
      for (const cb of this.lockListeners) cb(this.locked);
    };
    this.onBlur = () => {
      this.keys.clear();
      this.firing = false;
      this.buttons = 0;
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onLockChange);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  onLockChange(cb) {
    this.lockListeners.push(cb);
  }

  requestLock() {
    if (this.locked) return;
    const request = this.canvas.requestPointerLock?.();
    if (request?.catch) request.catch(() => {});
  }

  releaseLock() {
    if (this.locked) document.exitPointerLock?.();
  }

  /** True while the physical key is held. */
  down(code) {
    return this.keys.has(code);
  }

  /** True only on the frame the key went down. */
  hit(code) {
    return this.pressed.has(code);
  }

  /** Returns the accumulated look delta and clears it. */
  takeLook() {
    const out = { dx: this.mouse.dx * this.sensitivity, dy: this.mouse.dy * this.sensitivity };
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    return out;
  }

  endFrame() {
    this.pressed.clear();
  }

  dispose() {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onLockChange);
  }
}
