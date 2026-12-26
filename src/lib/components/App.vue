<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import Downloader from './Downloader/Downloader.vue';
import Config from './Modal/Config/Config.vue';
import ToastHost from './ToastHost.vue';
import type { PdlAppState } from './appState';
import { t } from '@/lib/i18n';
import { pushToast } from '@/lib/toast';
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
});

onUnmounted(() => {
  globalThis.removeEventListener(EVENT_DIR_HANDLE_NOT_FOUND, onDirHandleNotFound);
  globalThis.removeEventListener(EVENT_FILE_HANDLE_NOT_FOUND, onFileHandleNotFound);
  globalThis.removeEventListener(EVENT_REQUEST_USER_ACTIVATION, onRequestUserActivation);
});
</script>

<template>
  <Downloader
    v-if="state.downloaderConfig && state.useBatchDownload"
    :downloader-config="state.downloaderConfig"
    :use-batch-download="state.useBatchDownload"
  />

  <button
    type="button"
    class="pdl-settings-button"
    :title="t('button.setting')"
    :aria-label="t('button.setting')"
    @click="state.settingsOpen = true"
  >
    ⚙️
  </button>

  <Config v-model:open="state.settingsOpen" :supported-template="state.supportedTemplate" />
  <ToastHost />
</template>
