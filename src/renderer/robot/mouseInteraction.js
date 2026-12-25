/**
 * Mouse Interaction: manages dynamic click-through hit testing, drag-to-move,
 * click reaction, double-click chat bubble, petting over the head (love emotion),
 * and right-click context menu.
 */

export class MouseInteraction {
  constructor({ canvas, robotEngine, animationEngine, emotionEngine, api, onDoubleClick, onClickCount, onPet, onBrotherClick }) {
    this.canvas = canvas;
    this.robot = robotEngine;
    this.animation = animationEngine;
    this.emotion = emotionEngine;
    this.api = api;
    this.onDoubleClick = onDoubleClick;
    this.onClickCount = onClickCount;
    this.onPet = onPet;
    this.onBrotherClick = onBrotherClick;

    this.isOverRobot = false;
    this.isDragging = false;
    this.dragMoved = false;
    this.dragStartScreenX = 0;
    this.dragStartScreenY = 0;
    this.dragStartWinX = 0;
    this.dragStartWinY = 0;
    this.petScore = 0;
    this.lastMoveX = 0;
    this.lastMoveY = 0;
    this.lastMoveTime = 0;
    this.clickCount = 0;
    this.chatOpen = false;

    this._onMouseMove = this._handleMouseMove.bind(this);
    this._onMouseDown = this._handleMouseDown.bind(this);
    this._onMouseUp = this._handleMouseUp.bind(this);
    this._onDblClick = this._handleDoubleClick.bind(this);
    this._onContextMenu = this._handleContextMenu.bind(this);
    this._onMouseLeave = this._handleMouseLeave.bind(this);

    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    this.canvas.addEventListener('dblclick', this._onDblClick);
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
    window.addEventListener('mouseleave', this._onMouseLeave);
  }

  setChatOpen(open) {
    this.chatOpen = Boolean(open);
    if (this.chatOpen) {
      this.api.setIgnoreMouse(false);
    }
  }

  _updateIgnoreState(overRobot) {
    this.isOverRobot = overRobot;
    if (this.chatOpen || this.isDragging) {
      this.api.setIgnoreMouse(false);
    } else {
      this.api.setIgnoreMouse(!overRobot);
    }
  }

  _handleMouseLeave() {
    if (!this.isDragging) {
      this._updateIgnoreState(false);
    }
  }

  _handleMouseMove(e) {
    if (this.isDragging) {
      const dx = e.screenX - this.dragStartScreenX;
      const dy = e.screenY - this.dragStartScreenY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        this.dragMoved = true;
      }
      if (this.dragReady && this.dragMoved) {
        this.api.moveRobotTo(this.dragStartWinX + dx, this.dragStartWinY + dy);
      }
      return;
    }

    // If hovering chat, Blue chat, wardrobe, or snowball UI elements, keep mouse captured
    const overUI =
      e.target &&
      e.target !== this.canvas &&
      e.target.closest?.('#chat-container, #blue-chat-container, #blue-chat-toggle-btn, #wardrobe-btn, #wardrobe-popover, #snowball-btn');
    if (overUI) {
      this._updateIgnoreState(true);
      return;
    }

    const hit = this.robot.hitTest(e.clientX, e.clientY);
    this._updateIgnoreState(hit.hit);

    // Petting detection: rubbing cursor back and forth on Mooz's head
    const now = performance.now();
    if (hit.hit && hit.isHead) {
      const delta = Math.abs(e.clientX - this.lastMoveX) + Math.abs(e.clientY - this.lastMoveY);
      if (delta > 3 && delta < 90 && now - this.lastMoveTime < 180) {
        this.petScore += delta;
        if (this.petScore > 260) {
          this.petScore = 0;
          this.animation.markActivity();
          this.emotion.setEmotion('love', 4500);
          if (typeof this.onPet === 'function') this.onPet();
        }
      }
    } else {
      this.petScore = Math.max(0, this.petScore - 15);
    }

    this.lastMoveX = e.clientX;
    this.lastMoveY = e.clientY;
    this.lastMoveTime = now;
  }

  async _handleMouseDown(e) {
    if (e.button !== 0) return;
    if (e.target && e.target.closest?.('#chat-container, #blue-chat-container, #blue-chat-toggle-btn, #wardrobe-btn, #wardrobe-popover, #snowball-btn')) return;

    const hit = this.robot.hitTest(e.clientX, e.clientY);
    if (!hit.hit) return;

    this.api.focusRobot();
    this.dragStartScreenX = e.screenX;
    this.dragStartScreenY = e.screenY;
    this.dragMoved = false;
    this.isDragging = true;
    this.dragReady = false;
    this.api.setIgnoreMouse(false);

    const bounds = await this.api.getRobotBounds();
    if (bounds) {
      this.dragStartWinX = bounds.x;
      this.dragStartWinY = bounds.y;
      this.dragReady = true;
    }
  }

  _handleMouseUp(e) {
    if (e.button !== 0) return;
    const wasDragging = this.isDragging;
    const didMove = this.dragMoved;
    this.isDragging = false;
    this.dragMoved = false;

    if (wasDragging) {
      this.animation.setDragging(false);
      const hit = this.robot.hitTest(e.clientX, e.clientY);
      if (!didMove) {
        this.clickCount++;
        if (hit.isBrother && typeof this.onBrotherClick === 'function') {
          this.onBrotherClick();
        } else {
          // Quick click on Mooz
          this.animation.triggerClickReaction();
          if (typeof this.onClickCount === 'function') this.onClickCount(this.clickCount);
        }
      }
      this._updateIgnoreState(hit.hit);
    }
  }

  _handleDoubleClick(e) {
    const hit = this.robot.hitTest(e.clientX, e.clientY);
    if (!hit.hit) return;
    this.animation.markActivity();
    if (typeof this.onDoubleClick === 'function') this.onDoubleClick(Boolean(hit.isBrother));
  }

  _handleContextMenu(e) {
    e.preventDefault();
    const hit = this.robot.hitTest(e.clientX, e.clientY);
    if (hit.hit) {
      this.api.showRobotContextMenu();
    }
  }

  tickDragVisual() {
    if (this.isDragging && this.dragMoved && this.animation.state !== 'drag') {
      this.animation.setDragging(true);
    }
  }

  dispose() {
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    this.canvas.removeEventListener('dblclick', this._onDblClick);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
    window.removeEventListener('mouseleave', this._onMouseLeave);
  }
}
