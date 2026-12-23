<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useStore } from '@nanostores/vue';
import { lightboxOpen } from '@/stores/lightbox';
import { useModeTransition } from '@/composables/useModeTransition';

const lightbox = useStore(lightboxOpen);
const { mode, cover, press, isTransitioning, prefersReducedMotion, hold, toggle, scrub, release } =
  useModeTransition();

const camera = computed(() => mode.value === 'developer');
const quiet = ref(false);
const dragging = ref(false);
const fold = computed(() => {
  const t = Math.max(0, (cover.value - 0.45) / 0.55);
  return t * t * (3 - 2 * t);
});

let pointer: { id: number; x: number; y: number; span: number; canDrag: boolean } | null = null;
let suppressClick = false;

function onPointerDown(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || pointer) return;
  const button = event.currentTarget as HTMLButtonElement;
  button.setPointerCapture(event.pointerId);
  pointer = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    span: Math.min(328, window.innerWidth * 0.59),
    canDrag: !isTransitioning.value && !prefersReducedMotion.value,
  };
  suppressClick = false;
  quiet.value = true;
  hold(true);
}

function onPointerMove(event: PointerEvent) {
  if (!pointer?.canDrag || pointer.id !== event.pointerId || prefersReducedMotion.value) return;
  const distance = pointer.x - event.clientX;
  const vertical = Math.abs(event.clientY - pointer.y);
  if (!dragging.value && vertical > 26 && vertical > Math.abs(distance)) {
    cancel();
    return;
  }
  const threshold = 8;
  if (!dragging.value && distance <= threshold) return;
  dragging.value = true;
  scrub((distance - threshold) / pointer.span);
}

function endPointer(cancelled: boolean, event?: PointerEvent) {
  if (!pointer || (event && event.pointerId !== pointer.id)) return;
  pointer = null;
  suppressClick = cancelled || dragging.value;
  if (dragging.value) release(cancelled);
  else hold(false);
  dragging.value = false;
}

function cancel() {
  if (pointer) endPointer(true);
  else if (isTransitioning.value) release(true);
  else hold(false);
}

function onClick(event: MouseEvent) {
  // Pointer capture can deliver a synthesized click even after a drag.
  if (suppressClick && event.detail !== 0) return;
  quiet.value = true;
  toggle(event.shiftKey);
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') cancel();
  if (event.key !== ' ' && event.key !== 'Enter') return;
  if (event.repeat) event.preventDefault();
  else if (event.key === ' ') hold(true);
}

function onBlur() {
  quiet.value = false;
  if (pointer) endPointer(true);
  else hold(false);
}

onMounted(() => window.addEventListener('blur', onBlur));
onUnmounted(() => window.removeEventListener('blur', onBlur));
</script>

<template>
  <button
    type="button"
    class="mode-toggle"
    :class="{ quiet, dragging }"
    :disabled="lightbox"
    :aria-label="camera ? 'Switch to photographer mode' : 'Switch to developer mode'"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="endPointer(false, $event)"
    @pointercancel="endPointer(true, $event)"
    @lostpointercapture="endPointer(true, $event)"
    @pointerleave="quiet = false"
    @contextmenu.prevent
    @click="onClick"
    @keydown="onKeyDown"
    @keyup.space="hold(false)"
    @blur="onBlur"
  >
    <span
      class="mode-disc"
      aria-hidden="true"
      :style="{ transform: `scale(${1 - 0.08 * press - 0.045 * cover})` }"
    >
      <svg
        class="mode-mark"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.05"
        stroke-linecap="round"
        stroke-linejoin="round"
        :style="{ opacity: 1 - fold }"
      >
        <g
          v-if="camera"
          :transform="`translate(12 12) scale(${1 - 0.2 * fold}) translate(-12 -12)`"
        >
          <path
            d="M4.5 6.75H7l1.45-2.34A1.35 1.35 0 0 1 9.6 3.8h4.8a1.35 1.35 0 0 1 1.15.61L17 6.75h2.5A2.5 2.5 0 0 1 22 9.25v8.5a2.5 2.5 0 0 1-2.5 2.5h-15a2.5 2.5 0 0 1-2.5-2.5v-8.5a2.5 2.5 0 0 1 2.5-2.5Z"
          />
          <circle class="lens" cx="12" cy="13.25" :r="3.85 - 1.45 * press - 1.28 * cover" />
        </g>
        <g
          v-else
          stroke-width="2.35"
          :transform="`translate(12 12) scale(1 ${1 - 0.86 * fold}) translate(-12 -12)`"
        >
          <path d="m4 5.5 6.75 6.5L4 18.5" />
          <path class="prompt-cursor" :d="`M13 18.5h${7 - press * 2.5}`" />
        </g>
      </svg>
    </span>
    <span class="mode-hint" aria-hidden="true">{{ camera ? 'Photography' : 'Code' }}</span>
  </button>
</template>

<style scoped>
.mode-toggle {
  position: relative;
  display: grid;
  place-items: center;
  width: 50px;
  height: 50px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: none;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  -webkit-tap-highlight-color: transparent;
  -webkit-touch-callout: none;
}

.mode-toggle:focus-visible {
  outline: 1.5px solid var(--mode-button-active);
  outline-offset: 1px;
}

.mode-disc {
  display: grid;
  place-items: center;
  pointer-events: none;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  color: var(--mode-button-icon);
  border: 1px solid var(--mode-button-border);
  background: var(--mode-button-bg);
  transition:
    background 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.mode-mark {
  width: 22px;
  height: 22px;
  overflow: visible;
}

.mode-hint {
  position: absolute;
  right: calc(100% + 7px);
  top: 50%;
  transform: translate(4px, -50%);
  opacity: 0;
  transition:
    opacity 0.13s,
    transform 0.14s;
  pointer-events: none;
  padding: 7px 10px 7px 11px;
  border-radius: 7px;
  white-space: nowrap;
  font: 500 11px/1.25 var(--font-sans);
  letter-spacing: 0.02em;
  color: var(--mode-button-active);
  border: 1px solid #ffffff19;
  background: color-mix(in srgb, var(--color-bg) 95%, #000);
  box-shadow: 0 2px 12px #0002;
}

.mode-toggle.dragging {
  cursor: grabbing;
}
.mode-toggle:active .mode-disc {
  border-color: var(--mode-button-active);
  color: var(--mode-button-active);
}

.mode-toggle:focus-visible:not(.quiet) .mode-hint {
  opacity: 1;
  transform: translate(0, -50%);
}

@media (hover: hover) and (pointer: fine) {
  .mode-toggle:hover .mode-disc {
    border-color: var(--mode-button-active);
    color: var(--mode-button-active);
    background: color-mix(in srgb, var(--color-bg) 81%, var(--mode-button-active));
  }
  .mode-toggle:hover:not(.quiet) .mode-hint {
    opacity: 1;
    transform: translate(0, -50%);
    transition-delay: 0.65s;
  }
  .lens,
  .prompt-cursor {
    transform-box: fill-box;
    transform-origin: center;
    transition: transform 0.18s ease-out;
  }
  .mode-toggle:hover .lens {
    transform: scale(0.88);
  }
  .mode-toggle:hover .prompt-cursor {
    transform: scaleX(1.18);
    transform-origin: left;
  }
}

@media (max-width: 767px) {
  .mode-toggle {
    width: 48px;
    height: 48px;
  }
  .mode-disc {
    width: 34px;
    height: 34px;
  }
  .mode-mark {
    width: 20px;
    height: 20px;
  }
  .mode-hint {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mode-toggle * {
    transition: none;
  }
  .mode-toggle:hover :is(.lens, .prompt-cursor) {
    transform: none;
  }
}
</style>
