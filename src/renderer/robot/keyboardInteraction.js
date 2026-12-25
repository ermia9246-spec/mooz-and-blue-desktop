/**
 * Keyboard Interaction: responds when the robot window is focused.
 * ArrowLeft / ArrowRight: walk in that direction
 * D: dance
 * J: jump
 * S: sleep
 * Space / Enter: open chat bubble
 * Escape: close chat bubble
 */

export class KeyboardInteraction {
  constructor({ animationEngine, onToggleChat, onCloseChat, onOpenPanel, onThrowSnowball, onGameKey }) {
    this.animation = animationEngine;
    this.onToggleChat = onToggleChat;
    this.onCloseChat = onCloseChat;
    this.onOpenPanel = onOpenPanel;
    this.onThrowSnowball = onThrowSnowball;
    this.onGameKey = onGameKey;

    this._onKeyDown = this._handleKeyDown.bind(this);
    window.addEventListener('keydown', this._onKeyDown);
  }

  _handleKeyDown(e) {
    const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
    const isTyping = tag === 'input' || tag === 'textarea';

    if (e.key === 'Escape') {
      if (typeof this.onGameKey === 'function' && this.onGameKey('Escape')) return;
      if (typeof this.onCloseChat === 'function') this.onCloseChat();
      return;
    }

    // Do not hijack letter shortcuts while user is typing in the chat input
    if (isTyping) return;

    if (typeof this.onGameKey === 'function' && this.onGameKey(e.key)) {
      e.preventDefault();
      return;
    }

    const k = e.key.toLowerCase();
    if (k === 'arrowleft') {
      e.preventDefault();
      this.animation.triggerWalk(3.0, -1);
    } else if (k === 'arrowright') {
      e.preventDefault();
      this.animation.triggerWalk(3.0, 1);
    } else if (k === 'd') {
      this.animation.triggerDance(5.5);
    } else if (k === 'j') {
      this.animation.triggerJump();
    } else if (k === 's') {
      this.animation.triggerSleep();
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (typeof this.onToggleChat === 'function') this.onToggleChat();
    } else if (k === 'p') {
      if (typeof this.onOpenPanel === 'function') this.onOpenPanel();
    } else if (k === 'b') {
      if (typeof this.onThrowSnowball === 'function') this.onThrowSnowball();
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
  }
}
