<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { t } from '@/lib/i18n';
import type { TemplateData } from '@/sites/base/downloadConfig';
import SaveTo from './Panels/SaveTo.vue';
import PixivPreview from './Panels/PixivPreview.vue';
import DownloadHistory from './Panels/DownloadHistory.vue';

const props = defineProps<{
  open: boolean;
  supportedTemplate: Partial<TemplateData>;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
}>();

const dialogEl = ref<HTMLDialogElement>();
const selected = ref<'save' | 'preview' | 'history'>('save');
const buildTime = __BUILD_TIME__;

const tabs = computed(() => {
  return [
    { id: 'save' as const, label: t('setting.save_to.title') },
    { id: 'preview' as const, label: t('setting.preview.title') },
    { id: 'history' as const, label: t('setting.history.title') }
  ];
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

function onBackdropClick(event: MouseEvent) {
  if (event.target === dialogEl.value) close();
}

watch(() => props.open, syncDialog);
onMounted(syncDialog);
</script>

<template>
  <dialog
    ref="dialogEl"
    class="pdl-modal"
    @close="onDialogClose"
    @click="onBackdropClick"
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
          <DownloadHistory v-else-if="selected === 'history'" />
        </section>
      </div>
    </div>
  </dialog>
</template>
