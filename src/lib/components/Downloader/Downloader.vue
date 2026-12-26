<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
import { logger } from '@/lib/logger';
import type {
  BatchDownloadConfig,
  BatchDownloadDefinition,
  PageOption
} from './useBatchDownload';
import type { MediaMeta } from '@/sites/base/parser';
import { t } from '@/lib/i18n';
import { batchDownloaderStore } from '@/lib/store/batchDownloader';
import {
  EVENT_FILE_HANDLE_NOT_FOUND,
  type FileHandleNotFoundEventDetail
} from '@/lib/globalEvents';
import { InvalidPostError } from '@/lib/error';

type Meta = MediaMeta<string | string[]>;

const props = defineProps<{
  downloaderConfig: BatchDownloadConfig<Meta, PageOption<Meta>>;
  useBatchDownload: BatchDownloadDefinition<Meta, PageOption<Meta>>;
}>();

const {
  artworkCount,
  successd,
  failed,
  excluded,
  downloading,
  log,
  hasTask,
  batchDownload,
  abort,
  getConcurrency,
  setConcurrency
} = props.useBatchDownload();

if (batchDownloaderStore.selectedFilters === null) {
  batchDownloaderStore.selectedFilters = props.downloaderConfig.filterOption.filters
    .filter((filter) => filter.checked)
    .map((filter) => filter.id);
}

const currentUrl = ref(location.href);
const showMenu = ref(false);
const menuTabSet = ref(0);
const avatarSrc = ref('');
const fileHandleNotFoundTasks = ref<FileHandleNotFoundEventDetail[]>([]);

let removeNavigationListeners: (() => void) | undefined;
let avatarToken = 0;

function updateUrl() {
  if (currentUrl.value !== location.href) currentUrl.value = location.href;
}

function setupNavigationListener() {
  const navigation = (window as any).navigation;
  if (navigation) {
    navigation.addEventListener('navigatesuccess', updateUrl);
    removeNavigationListeners = () => navigation.removeEventListener('navigatesuccess', updateUrl);
    return;
  }

  const originalPush = history.pushState;
  const originalReplace = history.replaceState;
  history.pushState = function (this: History, ...args: any[]) {
    const result = (originalPush as any).apply(this, args);
    updateUrl();
    return result;
  };
  history.replaceState = function (this: History, ...args: any[]) {
    const result = (originalReplace as any).apply(this, args);
    updateUrl();
    return result;
  };
  window.addEventListener('popstate', updateUrl);
  removeNavigationListeners = () => {
    history.pushState = originalPush;
    history.replaceState = originalReplace;
    window.removeEventListener('popstate', updateUrl);
  };
}

setupNavigationListener();

const batchDownloadEntries = computed(() => {
  if (!props.downloaderConfig) return null;

  const url = currentUrl.value;
  const entries: [string, PageOption<Meta>[string]][] = [];

  for (const key in props.downloaderConfig.pageOption) {
    const item = props.downloaderConfig.pageOption[key];
    const { match } = item;
    let matched = false;

    if (typeof match === 'string') {
      matched = !!url.match(match);
    } else if (typeof match === 'function') {
      matched = match(url);
    } else {
      matched = match.test(url);
    }

    if (matched) entries.push([key, item]);
  }

  return entries.length ? entries : null;
});

const showDownloader = computed(() => downloading.current || !!batchDownloadEntries.value);
const processed = computed(
  () => successd.current.length + failed.current.length + excluded.current.length
);
const downloadProgress = computed(() =>
  artworkCount.current ? (processed.value / artworkCount.current) * 100 : undefined
);
const logMessage = computed(() => log.current?.message ?? '');
const logIsError = computed(() => log.current?.type === 'Error');
const downloadResult = computed(() =>
  !downloading.current && artworkCount.current
    ? `已完成：${successd.current.length}，失败：${failed.current.length}，已排除：${excluded.current.length}`
    : ''
);
const downloadActions = computed(() =>
  (batchDownloadEntries.value ?? []).filter(([, item]) => 'fn' in item)
);
const sortedFailed = computed(() =>
  failed.current
    .slice()
    .sort(
      (a, b) =>
        Number(b.reason instanceof InvalidPostError) - Number(a.reason instanceof InvalidPostError)
    )
);

const blacklistText = computed({
  get: () => batchDownloaderStore.blacklistTag.join(' '),
  set: (value: string) => {
    batchDownloaderStore.blacklistTag = value.split(/[\s,]+/).filter(Boolean);
  }
});

const whitelistText = computed({
  get: () => batchDownloaderStore.whitelistTag.join(' '),
  set: (value: string) => {
    batchDownloaderStore.whitelistTag = value.split(/[\s,]+/).filter(Boolean);
  }
});

async function updateAvatar(url: string) {
  const avatar = props.downloaderConfig.avatar;
  if (!avatar) return;

  if (typeof avatar === 'string') {
    avatarSrc.value = avatar;
    return;
  }

  const token = ++avatarToken;
  try {
    const src = await avatar(url);
    if (token !== avatarToken) return;
    avatarSrc.value = src;
  } catch (error) {
    logger.error(error);
  }
}

watch(
  [currentUrl, () => downloading.current],
  ([url, isDownloading]) => {
    if (isDownloading) return;
    updateAvatar(url);
  },
  { immediate: true }
);

watch(showDownloader, (visible) => {
  if (!visible) showMenu.value = false;
});

function beforeUnloadHandler(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

function onFileHandleNotFound(event: Event) {
  if (!downloading.current) return;

  const detail = (event as CustomEvent<FileHandleNotFoundEventDetail>).detail;
  if (!detail.signal || !hasTask(detail.signal)) return;

  fileHandleNotFoundTasks.value.push(detail);
  setConcurrency(getConcurrency() + 1);
}

watch(
  () => downloading.current,
  (isDownloading) => {
    if (isDownloading) {
      globalThis.addEventListener('beforeunload', beforeUnloadHandler);
      globalThis.addEventListener(EVENT_FILE_HANDLE_NOT_FOUND, onFileHandleNotFound);
    } else {
      globalThis.removeEventListener('beforeunload', beforeUnloadHandler);
      globalThis.removeEventListener(EVENT_FILE_HANDLE_NOT_FOUND, onFileHandleNotFound);

      if (fileHandleNotFoundTasks.value.length) {
        fileHandleNotFoundTasks.value.forEach((task) => task.abort());
        fileHandleNotFoundTasks.value = [];
        setConcurrency();
      }
    }
  },
  { immediate: true }
);

function startDownload(id: string) {
  batchDownload(id as any).catch(logger.error);
}

function cancelTask(index: number) {
  fileHandleNotFoundTasks.value[index].abort();
  fileHandleNotFoundTasks.value.splice(index, 1);
  setConcurrency(getConcurrency() - 1);
}

async function saveTask(index: number) {
  await fileHandleNotFoundTasks.value[index].getFileHandle();
  fileHandleNotFoundTasks.value.splice(index, 1);
  setConcurrency(getConcurrency() - 1);
}

function splitPath(path: string) {
  const index = path.lastIndexOf('/');
  return index === -1
    ? { name: path, dir: '' }
    : { name: path.slice(index + 1), dir: path.slice(0, index) };
}

onUnmounted(() => {
  removeNavigationListeners?.();
  globalThis.removeEventListener('beforeunload', beforeUnloadHandler);
  globalThis.removeEventListener(EVENT_FILE_HANDLE_NOT_FOUND, onFileHandleNotFound);
});
</script>

<template>
  <div v-if="showMenu && showDownloader" class="pdl-downloader-menu">
    <template v-if="!downloading.current">
      <div class="pdl-downloader-tabs">
        <button
          type="button"
          class="pdl-tab"
          :class="{ 'is-active': menuTabSet === 0 }"
          @click="menuTabSet = 0"
        >
          {{ t('downloader.category.tab_name') }}
        </button>
        <button
          v-if="downloaderConfig.filterOption.enableTagFilter"
          type="button"
          class="pdl-tab"
          :class="{ 'is-active': menuTabSet === 1 }"
          @click="menuTabSet = 1"
        >
          {{ t('downloader.tag_filter.tab_name') }}
        </button>
        <button
          type="button"
          class="pdl-tab"
          :class="{ 'is-active': menuTabSet === 2 }"
          @click="menuTabSet = 2"
        >
          {{ t('downloader.others.tab_name') }}
        </button>
      </div>

      <div v-if="menuTabSet === 0" class="pdl-stack">
        <div v-if="downloaderConfig.filterOption.filters.length" class="pdl-chips">
          <label
            v-for="filter in downloaderConfig.filterOption.filters"
            :key="filter.id"
            class="pdl-chip pdl-chip--check"
          >
            <input
              v-model="batchDownloaderStore.selectedFilters"
              type="checkbox"
              :value="filter.id"
            />
            {{ typeof filter.name === 'function' ? filter.name() : filter.name }}
          </label>
        </div>

        <div class="pdl-downloader-options">
          <div class="pdl-radio-group">
            <label>
              <input
                v-model="batchDownloaderStore.downloadAllPages"
                type="radio"
                :value="true"
              />
              {{ t('downloader.category.filter.download_all_pages') }}
            </label>
            <label>
              <input
                v-model="batchDownloaderStore.downloadAllPages"
                type="radio"
                :value="false"
              />
              {{ t('downloader.category.filter.download_selected_pages') }}
            </label>
          </div>

          <div class="pdl-downloader-pages">
            <label>
              {{ t('downloader.category.filter.start_page') }}
              <input
                v-model.number="batchDownloaderStore.pageStart"
                type="number"
                min="1"
                step="1"
                :disabled="batchDownloaderStore.downloadAllPages"
              />
            </label>
            <label>
              {{ t('downloader.category.filter.end_page') }}
              <input
                v-model.number="batchDownloaderStore.pageEnd"
                type="number"
                min="1"
                step="1"
                :disabled="batchDownloaderStore.downloadAllPages"
              />
            </label>
          </div>
        </div>
      </div>

      <div v-else-if="menuTabSet === 1" class="pdl-stack">
        <input
          v-model="blacklistText"
          class="pdl-input"
          type="text"
          :placeholder="t('downloader.tag_filter.placeholder.blacklist_tag')"
        />
        <input
          v-model="whitelistText"
          class="pdl-input"
          type="text"
          :placeholder="t('downloader.tag_filter.placeholder.whitelist_tag')"
        />
      </div>

      <label v-else class="pdl-row">
        <span>{{ t('downloader.others.options.retry_failed') }}</span>
        <input v-model="batchDownloaderStore.retryFailed" type="checkbox" />
      </label>
    </template>

    <div class="pdl-downloader-status">
      <template v-if="!downloading.current">
        <div class="pdl-downloader-actions">
          <div class="pdl-downloader-message">
            <p>{{ downloadResult }}</p>
            <p v-if="logMessage" :class="{ 'pdl-error': logIsError }">{{ logMessage }}</p>
          </div>

          <div v-if="downloadActions.length" class="pdl-download-buttons">
            <button
              v-for="[id, item] in downloadActions"
              :key="id"
              type="button"
              class="pdl-button pdl-button--primary"
              @click="startDownload(id)"
            >
              ⬇️ {{ typeof item.name === 'function' ? item.name() : item.name }}
            </button>
          </div>
        </div>
      </template>

      <template v-else>
        <div class="pdl-downloader-progress">
          <progress :value="downloadProgress ?? 0" max="100" />
          <div class="pdl-row">
            <span :class="{ 'pdl-error': logIsError }">{{ logMessage }}</span>
            <span v-if="artworkCount.current">{{ processed }} / {{ artworkCount.current }}</span>
          </div>
        </div>
        <button type="button" class="pdl-button pdl-button--danger" @click="abort">
          ⏹️ {{ t('downloader.download_type.stop') }}
        </button>
      </template>
    </div>

    <div v-if="fileHandleNotFoundTasks.length" class="pdl-downloader-tasks">
      <h3>{{ t('downloader.file_handle_not_found.title') }}</h3>
      <ul>
        <li v-for="(task, index) in fileHandleNotFoundTasks" :key="index">
          <div class="pdl-downloader-task-name">
            <span>{{ splitPath(task.path).name }}</span>
            <small>{{ splitPath(task.path).dir }}</small>
          </div>
          <div class="pdl-download-buttons">
            <button type="button" class="pdl-button" @click="cancelTask(index)">
              ✖️ {{ t('downloader.file_handle_not_found.button.cancel') }}
            </button>
            <button
              type="button"
              class="pdl-button pdl-button--primary"
              @click="saveTask(index)"
            >
              💾 {{ t('downloader.file_handle_not_found.button.save') }}
            </button>
          </div>
        </li>
      </ul>
    </div>

    <details v-if="!downloading.current && failed.current.length" class="pdl-failed">
      <summary>
        ❗ {{ t('downloader.failed_downloads') }} ({{ failed.current.length }})
      </summary>
      <ul>
        <li v-for="item in sortedFailed" :key="item.id">
          <span>{{ item.id }}</span>
          <span class="pdl-error">{{ String(item.reason) }}</span>
        </li>
      </ul>
    </details>
  </div>

  <button
    v-if="showDownloader"
    type="button"
    class="pdl-downloader-fab"
    :title="t('downloader.category.tab_name')"
    @click="showMenu = !showMenu"
  >
    <img v-if="avatarSrc" :src="avatarSrc" alt="" class="pdl-downloader-avatar" />
    <span v-else class="pdl-downloader-fab-text">📥</span>
    <span v-if="downloading.current && !showMenu" class="pdl-downloader-fab-count">
      {{ Math.round(downloadProgress ?? 0) }}%
    </span>
  </button>
</template>
