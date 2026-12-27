<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import Downloader from './Downloader/Downloader.vue';
import Config from './Modal/Config/Config.vue';
import ToastHost from './ToastHost.vue';
import type { PdlAppState } from './appState';
import { t } from '@/lib/i18n';
import { pushToast } from '@/lib/toast';
import { clientSetting } from '@/lib/store/clientSetting';
import {
  EVENT_DIR_HANDLE_NOT_FOUND,
  EVENT_FILE_HANDLE_NOT_FOUND,
  EVENT_REQUEST_USER_ACTIVATION,
  type DirHandleNotFoundEventDetail,
  type FileHandleNotFoundEventDetail,
  type RequestUserActivationEventDetail
} from '@/lib/globalEvents';

const props = defineProps<{
  state: PdlAppState;
}>();

const settingsButtonRef = ref<HTMLButtonElement>();
const MARGIN = 12;
const savedPosition = clientSetting.settingsButtonPos;
const settingsButtonX = ref(
  savedPosition && typeof savedPosition.x === 'number'
    ? savedPosition.x
    : Math.max(MARGIN, Math.round(window.innerWidth - 40 - MARGIN))
);
const settingsButtonY = ref(
  savedPosition && typeof savedPosition.y === 'number'
    ? savedPosition.y
    : Math.round(window.innerHeight * 0.8 - 20)
);
const buttonDragging = ref(false);
const buttonSnapping = ref(false);

let snapTimer: number | undefined;
let resizeTimer: number | undefined;
let dragState:
  | {
      pointerId: number;
      startX: number;
      startY: number;
      originX: number;
      originY: number;
    }
  | null = null;
let moved = false;

function getButtonSize() {
  const el = settingsButtonRef.value;
  return {
    width: el?.offsetWidth || 40,
    height: el?.offsetHeight || 40
  };
}

function maxX() {
  const { width } = getButtonSize();
  return Math.max(MARGIN, Math.round(window.innerWidth - width - MARGIN));
}

function maxY() {
  const { height } = getButtonSize();
  return Math.max(MARGIN, Math.round(window.innerHeight - height - MARGIN));
}

function clampX() {
  settingsButtonX.value = Math.min(Math.max(MARGIN, settingsButtonX.value), maxX());
}

function clampY() {
  settingsButtonY.value = Math.min(Math.max(MARGIN, settingsButtonY.value), maxY());
}

function persistPosition() {
  clientSetting.settingsButtonPos = {
    x: Math.round(settingsButtonX.value),
    y: Math.round(settingsButtonY.value)
  };
}

function anchorToRight() {
  const { width, height } = getButtonSize();
  settingsButtonX.value = Math.round(window.innerWidth - width - MARGIN);
  settingsButtonY.value = Math.round(window.innerHeight * 0.8 - height / 2);
  persistPosition();
}

function snapToEdge() {
  const mx = maxX();
  const my = maxY();
  const left = settingsButtonX.value - MARGIN;
  const right = mx - settingsButtonX.value;
  const top = settingsButtonY.value - MARGIN;
  const bottom = my - settingsButtonY.value;
  const min = Math.min(left, right, top, bottom);

  if (min === top || min === bottom) {
    settingsButtonY.value = min === top ? MARGIN : my;
    clampX();
  } else {
    settingsButtonX.value = min === left ? MARGIN : mx;
    clampY();
  }
  persistPosition();
}

function onPointerDown(event: PointerEvent) {
  if (event.pointerType === 'mouse' && event.button !== 0) return;
  const el = settingsButtonRef.value;
  if (!el || dragState) return;

  window.clearTimeout(snapTimer);
  buttonSnapping.value = false;
  dragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    originX: settingsButtonX.value,
    originY: settingsButtonY.value
  };
  moved = false;
  buttonDragging.value = true;
  el.setPointerCapture?.(event.pointerId);
}

function onPointerMove(event: PointerEvent) {
  const state = dragState;
  if (!state || event.pointerId !== state.pointerId) return;

  const dx = event.clientX - state.startX;
  const dy = event.clientY - state.startY;
  if (!moved && Math.hypot(dx, dy) <= 4) return;

  moved = true;
  event.preventDefault();
  settingsButtonX.value = Math.min(Math.max(MARGIN, state.originX + dx), maxX());
  settingsButtonY.value = Math.min(Math.max(MARGIN, state.originY + dy), maxY());
}

function finishDrag(event: PointerEvent, snap: boolean) {
  const state = dragState;
  if (!state || event.pointerId !== state.pointerId) return;

  dragState = null;
  buttonDragging.value = false;
  settingsButtonRef.value?.releasePointerCapture?.(event.pointerId);

  if (!snap || !moved) return;
  buttonSnapping.value = true;
  snapToEdge();
  window.clearTimeout(snapTimer);
  snapTimer = window.setTimeout(() => {
    buttonSnapping.value = false;
  }, 320);
}

function onPointerUp(event: PointerEvent) {
  finishDrag(event, true);
}

function onPointerCancel(event: PointerEvent) {
  moved = false;
  finishDrag(event, false);
}

function onSettingsClick(event: MouseEvent) {
  if (moved) {
    moved = false;
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  props.state.settingsOpen = true;
}

function handleResize() {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    snapToEdge();
  }, 120);
}

function showActionToast(
  message: string,
  label: string,
  onAction: () => void,
  onClosed: () => void
) {
  let actionIsActive = false;

  pushToast({
    message,
    type: 'warning',
    autohide: false,
    action: {
      label,
      response() {
        actionIsActive = true;
        onAction();
      }
    },
    callback({ status }) {
      if (status === 'closed' && !actionIsActive) onClosed();
    }
  });
}

function onDirHandleNotFound(evt: Event) {
  const { getFileHandle, abort } = (evt as CustomEvent<DirHandleNotFoundEventDetail>).detail;
  showActionToast(
    t('toast.message.pick_directory_handle'),
    t('toast.actionLabel.browse'),
    getFileHandle,
    abort
  );
}

function onFileHandleNotFound(evt: Event) {
  const detail = (evt as CustomEvent<FileHandleNotFoundEventDetail>).detail;

  if (props.state.useBatchDownload) {
    const { downloading, hasTask } = props.state.useBatchDownload();
    if (detail.signal && downloading.current && hasTask(detail.signal)) return;
  }

  showActionToast(
    t('toast.message.file_handle_not_found'),
    t('toast.actionLabel.save'),
    detail.getFileHandle,
    detail.abort
  );
}

function onRequestUserActivation(evt: Event) {
  const { onAction, onClosed } = (evt as CustomEvent<RequestUserActivationEventDetail>).detail;
  showActionToast(
    t('toast.message.request_directory_handle_permission'),
    t('toast.actionLabel.allow_permission'),
    onAction,
    onClosed
  );
}

onMounted(() => {
  globalThis.addEventListener(EVENT_DIR_HANDLE_NOT_FOUND, onDirHandleNotFound);
  globalThis.addEventListener(EVENT_FILE_HANDLE_NOT_FOUND, onFileHandleNotFound);
  globalThis.addEventListener(EVENT_REQUEST_USER_ACTIVATION, onRequestUserActivation);

  const saved = clientSetting.settingsButtonPos;
  if (saved && typeof saved.x === 'number' && typeof saved.y === 'number') {
    settingsButtonX.value = saved.x;
    settingsButtonY.value = saved.y;
    clampX();
    clampY();
  } else {
    anchorToRight();
  }
  window.addEventListener('resize', handleResize);
});

onUnmounted(() => {
  globalThis.removeEventListener(EVENT_DIR_HANDLE_NOT_FOUND, onDirHandleNotFound);
  globalThis.removeEventListener(EVENT_FILE_HANDLE_NOT_FOUND, onFileHandleNotFound);
  globalThis.removeEventListener(EVENT_REQUEST_USER_ACTIVATION, onRequestUserActivation);
  window.removeEventListener('resize', handleResize);
  window.clearTimeout(snapTimer);
  window.clearTimeout(resizeTimer);
});
</script>

<template>
  <Downloader
    v-if="state.downloaderConfig && state.useBatchDownload"
    :downloader-config="state.downloaderConfig"
    :use-batch-download="state.useBatchDownload"
  />

  <button
    ref="settingsButtonRef"
    type="button"
    class="pdl-settings-button"
    :class="{ dragging: buttonDragging, snapping: buttonSnapping }"
    :style="{ left: `${settingsButtonX}px`, top: `${settingsButtonY}px` }"
    :title="t('button.setting')"
    :aria-label="t('button.setting')"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @click="onSettingsClick"
  >
    ⚙️
  </button>

  <Config v-model:open="state.settingsOpen" :supported-template="state.supportedTemplate" />
  <ToastHost />
</template>
