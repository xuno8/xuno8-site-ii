import { onUnmounted, ref, watch } from 'vue';
import { useStore } from '@nanostores/vue';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { currentMode } from '@/stores/mode';
import type { Mode } from '@/types';
import { createModeEffects, getCover } from '@/utils/modeEffects';
import { useGsapContext } from './useGsapContext';
import { useReducedMotion } from './useReducedMotion';

interface Transition {
  from: Mode;
  to: Mode;
  held: number;
  forward: boolean;
}

export function useModeTransition() {
  const mode = useStore(currentMode);
  const { prefersReducedMotion } = useReducedMotion();
  const positions: Record<Mode, number> = { developer: 0, photographer: 0 };
  const isTransitioning = ref(false);
  const cover = ref(0);
  const press = ref(0);
  const progress = { value: 0 };
  let active: Transition | null = null;
  let overlay: HTMLCanvasElement | null;
  let effects: ReturnType<typeof createModeEffects> | undefined;
  let layers: HTMLElement[] = [];
  let refocus: HTMLElement[] = [];
  let playback: gsap.core.Tween;
  let halfPress: gsap.core.Tween;

  function clearScene() {
    for (const layer of layers) {
      layer.style.removeProperty('--mode-origin');
      layer.style.removeProperty('--mode-scale');
      layer.style.removeProperty('--mode-blur');
    }
    for (const el of refocus) el.classList.remove('mode-refocus');
    refocus = [];
  }

  function prepareScene() {
    clearScene();
    // Anchor to the middle of the viewport, even halfway down the gallery.
    const origins = layers.map(
      (layer) => window.innerHeight / 2 - layer.getBoundingClientRect().top,
    );
    if (mode.value === 'photographer' && active?.to === 'photographer') {
      const items = document.querySelectorAll<HTMLElement>('.gallery-img-wrapper, .photo-hero');
      refocus = [...items].filter((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return bottom > 0 && top < window.innerHeight;
      });
    }
    layers.forEach((layer, i) => layer.style.setProperty('--mode-origin', origins[i] + 'px'));
    for (const el of refocus) el.classList.add('mode-refocus');
  }

  function restore(next: Mode) {
    currentMode.set(next);
    window.scrollTo({ top: positions[next], behavior: 'instant' });
  }

  function render() {
    if (!active || !effects) return;
    const t = progress.value;
    // The store follows the visible side, including when dragging back across the midpoint.
    const visible = t < 0.5 ? active.from : active.to;
    if (visible !== mode.value) {
      restore(visible);
      prepareScene();
    }
    const iris = active.to === 'photographer';
    const amount = getCover(t, iris);
    cover.value = amount;
    const zoom = iris ? 1 + (t < 0.5 ? -0.016 : 0.026) * amount : 1 - 0.035 * amount;
    const scale = `scale(${zoom}, ${iris ? zoom : 1 - 0.65 * amount})`;
    for (const layer of layers) {
      layer.style.setProperty('--mode-scale', scale);
      if (refocus.length) layer.style.setProperty('--mode-blur', 4.3 * amount ** 2 + 'px');
    }
    effects.render(t, iris, amount, active.held);
  }

  function hideOverlay() {
    if (overlay) overlay.hidden = true;
  }

  function reset() {
    active = null;
    isTransitioning.value = false;
    cover.value = 0;
    hideOverlay();
    clearScene();
    document.documentElement.classList.remove('mode-changing');
    document.getElementById('toggle-wrapper')?.classList.remove('vapor-hidden');
  }

  function finish() {
    if (!active) return;
    const destination = active.forward ? active.to : active.from;
    playback.pause();
    reset();
    restore(destination);
    ScrollTrigger.update();
  }

  function preview() {
    if (!active) effects?.preview(mode.value === 'developer', press.value);
  }

  function hold(down: boolean) {
    if (active || prefersReducedMotion.value || !effects || !overlay) return;
    if (down) {
      effects.resize();
      overlay.hidden = false;
      halfPress.play();
    } else if (halfPress.progress() > 0) {
      halfPress.reverse();
    } else {
      halfPress.pause(0);
      hideOverlay();
    }
  }

  function start() {
    const from = mode.value;
    const to = from === 'developer' ? 'photographer' : 'developer';
    positions[from] = window.scrollY;
    if (prefersReducedMotion.value || !effects || !overlay) {
      restore(to);
      ScrollTrigger.update();
      return;
    }
    active = { from, to, held: press.value, forward: true };
    isTransitioning.value = true;
    halfPress.pause(0);
    playback.pause(0);
    if (overlay.hidden) effects.resize();
    overlay.hidden = false;
    document.documentElement.classList.add('mode-changing');
    prepareScene();
  }

  function play(forward: boolean) {
    if (!active) return;
    active.forward = forward;
    if (progress.value === (forward ? 1 : 0)) {
      finish();
    } else {
      playback.reversed(!forward).paused(false);
    }
  }

  function toggle(slow: boolean) {
    if (active) {
      play(!active.forward);
      return;
    }
    start();
    if (!active) return;
    const seconds = mode.value === 'developer' ? 0.928 : 0.806;
    playback.duration(seconds * (slow ? 3.75 : 1));
    play(true);
  }

  function scrub(t: number) {
    if (!effects || prefersReducedMotion.value) return;
    if (!active) start();
    if (!active) return;
    // Seek without firing endpoint callbacks until the pointer is released.
    playback.progress(Math.min(1, Math.max(0, t)), true);
    render();
  }

  function release(cancel: boolean) {
    if (!active) return;
    playback.duration(active.to === 'photographer' ? 0.76 : 0.68);
    play(!cancel && progress.value >= 0.5);
  }

  function resize() {
    if (!overlay || overlay.hidden) return;
    effects?.resize();
    if (active) {
      prepareScene();
      render();
    } else preview();
  }

  useGsapContext(() => {
    overlay = document.querySelector<HTMLCanvasElement>('#mode-overlay');
    const context = overlay?.getContext('2d');
    if (!context) return;
    effects = createModeEffects(context);
    layers = Array.from(document.querySelectorAll<HTMLElement>('main, footer'));
    halfPress = gsap.to(press, {
      value: 1,
      duration: 0.22,
      paused: true,
      ease: 'power3.out',
      onUpdate: preview,
      onReverseComplete: hideOverlay,
    });
    playback = gsap.to(progress, {
      value: 1,
      paused: true,
      ease: 'none',
      onUpdate: render,
      onComplete: finish,
      onReverseComplete: finish,
    });
    window.addEventListener('resize', resize);
  });

  watch(prefersReducedMotion, (reduced) => {
    if (!reduced || !effects) return;
    halfPress.pause(0);
    hideOverlay();
    finish();
  });

  onUnmounted(() => {
    window.removeEventListener('resize', resize);
    reset();
  });

  return {
    mode,
    cover,
    press,
    isTransitioning,
    prefersReducedMotion,
    hold,
    toggle,
    scrub,
    release,
  };
}
