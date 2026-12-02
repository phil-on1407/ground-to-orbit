// Same-frame keyboard and pointer input controller for Ground to Orbit.

export class InputController {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.keys = new Set();
    this.pointerActive = false;
    this.pointerScreenX = 0;
    this.pointerWorldX = null;

    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleKeyUp = this.handleKeyUp.bind(this);
    this.handleBlur = this.handleBlur.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handleVisibility = this.handleVisibility.bind(this);

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibility);
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
  }

  destroy() {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
  }

  getMoveAxis() {
    const left = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const right = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    if (left && !right) return -1;
    if (right && !left) return 1;
    return 0;
  }

  handleKeyDown(e) {
    const code = e.code;
    if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);
    if (code === 'ArrowLeft' || code === 'ArrowRight' || code === 'KeyA' || code === 'KeyD') {
      this.pointerActive = false;
    }
    if (e.repeat) return;

    if (code === 'Space' || code === 'ArrowDown' || code === 'KeyS') {
      this.callbacks.onPrimaryAction();
    } else if (code === 'Enter') {
      this.callbacks.onConfirm();
    } else if (code === 'KeyR') {
      this.callbacks.onRestart();
    } else if (code === 'KeyP' || code === 'Escape') {
      this.callbacks.onPauseToggle();
    } else if (code === 'KeyM') {
      this.callbacks.onMuteToggle();
    }
  }

  handleKeyUp(e) {
    this.keys.delete(e.code);
  }

  handleBlur() {
    this.keys.clear();
  }

  handleVisibility() {
    if (document.hidden) {
      this.keys.clear();
      this.callbacks.onAutoPause();
    }
  }

  handlePointerMove(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerScreenX = e.clientX - rect.left;
    this.pointerActive = true;
  }

  handlePointerDown(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerScreenX = e.clientX - rect.left;
    this.pointerActive = true;
    this.callbacks.onPrimaryAction();
  }
}
