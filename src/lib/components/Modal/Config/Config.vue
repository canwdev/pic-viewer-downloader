<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { t } from '@/lib/i18n';
import { env } from '@/lib/env';
import type { TemplateData } from '@/sites/base/downloadConfig';
import SaveTo from './Panels/SaveTo.vue';
import PixivPreview from './Panels/PixivPreview.vue';
import Twitter from './Panels/Twitter.vue';
import DownloadHistory from './Panels/DownloadHistory.vue';

const props = defineProps<{
  open: boolean;
  supportedTemplate: Partial<TemplateData>;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
}>();

type TabId = 'save' | 'preview' | 'twitter' | 'history';

const dialogEl = ref<HTMLDialogElement>();
const selected = ref<TabId>('save');
const buildTime = __BUILD_TIME__;
let backdropPointerDown = false;

const tabs = computed<{ id: TabId; label: string }[]>(() => {
  const list: { id: TabId; label: string }[] = [
    { id: 'save', label: t('setting.save_to.title') }
  ];
  if (env.isPixiv()) {
    list.push({ id: 'preview', label: t('setting.preview.title') });
  }
  if (env.isTwitter()) {
    list.push({ id: 'twitter', label: t('setting.twitter.title') });
  }
  list.push({ id: 'history', label: t('setting.history.title') });
  return list;
});

function close() {
  emit('update:open', false);
}

function syncDialog() {
  const dialog = dialogEl.value;
  if (!dialog) return;

  if (props.open) {
    if (!dialog.open) dialog.showModal();
  } else if (dialog.open) {
    dialog.close();
  }
}

function onDialogClose() {
  if (props.open) emit('update:open', false);
}

function onDialogPointerDown(event: PointerEvent) {
  backdropPointerDown = event.target === event.currentTarget;
}

function onDialogPointerCancel() {
  backdropPointerDown = false;
}

function onDialogClick(event: MouseEvent) {
  const clickedBackdrop = backdropPointerDown && event.target === event.currentTarget;
  backdropPointerDown = false;
  if (clickedBackdrop) close();
}

watch(() => props.open, syncDialog);
onMounted(syncDialog);
</script>

<template>
  <dialog
    ref="dialogEl"
    class="pdl-modal"
    @close="onDialogClose"
    @pointerdown="onDialogPointerDown"
    @pointercancel="onDialogPointerCancel"
    @click="onDialogClick"
  >
    <div class="pdl-modal__panel">
      <header class="pdl-modal__header">
        <h2>Pic Viewer Downloader <span class="pdl-build-time">build: {{ buildTime }}</span></h2>
        <button type="button" class="pdl-icon-button" aria-label="关闭" @click="close">✖️</button>
      </header>

      <div class="pdl-modal__body">
        <nav class="pdl-tabs">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            class="pdl-tab"
            :class="{ 'is-active': selected === tab.id }"
            @click="selected = tab.id"
          >
            {{ tab.label }}
          </button>
        </nav>

        <section class="pdl-panel">
          <SaveTo v-if="selected === 'save'" :supported-template="supportedTemplate" />
          <PixivPreview v-else-if="selected === 'preview'" />
          <Twitter v-else-if="selected === 'twitter'" />
          <DownloadHistory v-else-if="selected === 'history'" />
        </section>
      </div>
    </div>
  </dialog>
</template>
