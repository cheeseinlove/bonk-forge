(function (global) {
  'use strict';
  const BF = (global.BonkForge = global.BonkForge || {});

  function bootstrap() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas) return;

    const engine = new BF.GameEngine();
    const renderer = new BF.GameRenderer(canvas, engine);
    const ui = new BF.UIController(engine);

    BF.instance = { engine, renderer, ui };

    const handleResize = () => renderer.resize();
    handleResize();
    global.addEventListener('resize', handleResize);

    // Canvas pointer controls (zero-latency pointerdown!)
    const getCanvasPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointermove', (e) => {
      const p = getCanvasPos(e);
      engine.setPointer(p.x, p.y, true);
    });

    canvas.addEventListener('pointerleave', () => {
      engine.setPointer(engine.pointer.x, engine.pointer.y, false);
    });

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const p = getCanvasPos(e);
      engine.setPointer(p.x, p.y, true);
      const holeIdx = engine.hitTestHole(p.x, p.y);
      const isHeavy = e.button === 2 || e.shiftKey;
      engine.handleAction(holeIdx, isHeavy, p.x, p.y);
    });

    // Unlock Web Audio + ambient lounge BGM on first user gesture anywhere
    const unlockAudio = () => {
      BF.sound.ensure();
    };
    global.addEventListener('pointerdown', unlockAudio, { once: true });

    // Keyboard arcade support: QWE/ASD/ZXC + Space Heavy Slam + Esc/G/M/B
    global.addEventListener('keydown', (e) => {
      if (e.repeat) return;

      if (e.code === 'Escape') {
        if (!ui.els.modalGuide.classList.contains('hidden')) {
          ui.closeGuide();
        } else if (engine.state === 'playing') {
          engine.pause();
        } else if (engine.state === 'paused') {
          engine.resume();
        }
        return;
      }

      if (e.code === 'KeyM') {
        const on = BF.sound.toggle();
        ui.els.soundIcon.textContent = on ? '音效' : '静音';
        ui.els.btnSound.classList.toggle('muted', !on);
        return;
      }

      if (e.code === 'KeyB') {
        const on = BF.sound.toggleMusic();
        ui.els.btnMusic.classList.toggle('muted', !on);
        return;
      }

      if (e.code === 'KeyG') {
        if (ui.els.modalGuide.classList.contains('hidden')) {
          ui.openGuide();
        } else {
          ui.closeGuide();
        }
        return;
      }

      if (engine.state !== 'playing') return;

      if (e.code === 'Space') {
        e.preventDefault();
        engine.handleAction(engine.hoverHole, true);
        return;
      }

      const holeIdx = BF.KEY_TO_HOLE[e.code];
      if (holeIdx !== undefined) {
        e.preventDefault();
        engine.handleAction(holeIdx, e.shiftKey);
      }
    });

    // Main RAF Loop
    let lastTime = performance.now();
    function frame(now) {
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      engine.update(dt);
      renderer.render();
      global.requestAnimationFrame(frame);
    }
    global.requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
