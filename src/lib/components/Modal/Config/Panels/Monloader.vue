<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { t } from '@/lib/i18n';
import { env } from '@/lib/env';
import { testMonloaderConnection, type MonloaderGallery } from '@/lib/monloader/client';
import {
  testMonbooruConnection,
  type MonbooruGallery
} from '@/lib/monbooru/client';
import {
  DEFAULT_FOLDER_TEMPLATE,
  monloaderSetting,
  normalizeMonbooruBaseUrl,
  normalizeMonloaderBaseUrl
} from '@/lib/store/monloaderSetting';

const testing = ref(false);
const statusMessage = ref('');
const statusIsError = ref(false);
const monloaderGalleries = ref<MonloaderGallery[]>([]);
let controller: AbortController | undefined;

const monbooruTesting = ref(false);
const monbooruStatusMessage = ref('');
const monbooruStatusIsError = ref(false);
const monbooruGalleries = ref<MonbooruGallery[]>([]);
let monbooruController: AbortController | undefined;

const monloaderGalleryOptions = computed(() => {
  const names = new Set(monloaderGalleries.value.map((gallery) => gallery.name));
  const selected = monloaderSetting.monloaderGallery.trim();
  if (selected) names.add(selected);
  return Array.from(names);
});

const monbooruEnableLocked = computed(
  () =>
    monloaderSetting.monbooruEnabled &&
    !(env.isPixiv() && monloaderSetting.monloaderEnabled)
);

const monloaderEnableLocked = computed(
  () =>
    env.isPixiv() &&
    monloaderSetting.monloaderEnabled &&
    !monloaderSetting.monbooruEnabled
);

const monbooruGalleryOptions = computed(() => {
  const names = new Set(monbooruGalleries.value.map((gallery) => gallery.name));
  const selected = monloaderSetting.monbooruGallery.trim();
  if (selected) names.add(selected);
  return Array.from(names);
});

async function loadMonbooruGalleriesSilently() {
  if (
    !monloaderSetting.monbooruEnabled ||
    !monloaderSetting.monbooruBaseUrl.trim() ||
    !monloaderSetting.monbooruToken.trim()
  ) {
    return;
  }

  try {
    const { galleries: list } = await testMonbooruConnection({
      baseUrl: monloaderSetting.monbooruBaseUrl,
      token: monloaderSetting.monbooruToken
    });
    monbooruGalleries.value = list;
  } catch {
    // 静默失败，用户可点击“测试连接”查看错误
  }
}

async function loadMonloaderGalleriesSilently() {
  if (
    !monloaderSetting.monloaderEnabled ||
    !monloaderSetting.baseUrl.trim() ||
    !monloaderSetting.token.trim()
  ) {
    return;
  }

  try {
    const { galleries: list } = await testMonloaderConnection({
      baseUrl: monloaderSetting.baseUrl,
      token: monloaderSetting.token
    });
    monloaderGalleries.value = list;
  } catch {
    // 静默失败，用户可点击“测试连接”查看错误
  }
}

async function testMonbooru() {
  monbooruController?.abort();
  monbooruController = new AbortController();

  monbooruTesting.value = true;
  monbooruStatusIsError.value = false;
  monbooruStatusMessage.value = t('monloader.message.testing');

  try {
    const { health, galleries: list } = await testMonbooruConnection(
      {
        baseUrl: monloaderSetting.monbooruBaseUrl,
        token: monloaderSetting.monbooruToken
      },
      monbooruController.signal
    );

    monloaderSetting.monbooruBaseUrl = normalizeMonbooruBaseUrl(
      monloaderSetting.monbooruBaseUrl
    );
    monbooruGalleries.value = list;

    const version = health.version || '未知版本';
    monbooruStatusMessage.value = list.length
      ? t('monloader.message.test_success')
          .replace('{version}', version)
          .replace('{count}', String(list.length))
      : t('monloader.message.test_success_no_gallery').replace('{version}', version);
  } catch (error) {
    monbooruStatusIsError.value = true;
    monbooruStatusMessage.value = error instanceof Error ? error.message : String(error);
  } finally {
    monbooruTesting.value = false;
  }
}

function resetMonbooruFolderTemplate() {
  monloaderSetting.monbooruFolderTemplate = DEFAULT_FOLDER_TEMPLATE;
}

function resetMonloaderFolderTemplate() {
  monloaderSetting.monloaderFolderTemplate = DEFAULT_FOLDER_TEMPLATE;
}

async function testConnection() {
  controller?.abort();
  controller = new AbortController();

  testing.value = true;
  statusIsError.value = false;
  statusMessage.value = t('monloader.message.testing');

  try {
    const { health, galleries: list } = await testMonloaderConnection(
      {
        baseUrl: monloaderSetting.baseUrl,
        token: monloaderSetting.token
      },
      controller.signal
    );

    monloaderSetting.baseUrl = normalizeMonloaderBaseUrl(monloaderSetting.baseUrl);
    monloaderGalleries.value = list;

    const version = health.version || '未知版本';
    statusMessage.value = list.length
      ? t('monloader.message.test_success')
          .replace('{version}', version)
          .replace('{count}', String(list.length))
      : t('monloader.message.test_success_no_gallery').replace('{version}', version);
  } catch (error) {
    statusIsError.value = true;
    statusMessage.value = error instanceof Error ? error.message : String(error);
  } finally {
    testing.value = false;
  }
}

onMounted(() => {
  void loadMonbooruGalleriesSilently();
  void loadMonloaderGalleriesSilently();
});

watch(
  () => monloaderSetting.monbooruEnabled,
  (enabled) => {
    if (enabled) void loadMonbooruGalleriesSilently();
  }
);

watch(
  () => monloaderSetting.monloaderEnabled,
  (enabled) => {
    if (enabled) void loadMonloaderGalleriesSilently();
  }
);

onUnmounted(() => {
  controller?.abort();
  monbooruController?.abort();
});
</script>

<template>
  <div class="pdl-stack">
    <section>
      <h3 class="pdl-section-header">
        {{ t('monloader.monbooru.title') }}
        <a
          class="pdl-link"
          href="https://github.com/monbooru/monbooru"
          target="_blank"
          rel="noopener noreferrer"
        >🔗 {{ t('monloader.monbooru.project') }}</a>
      </h3>
      <div class="pdl-card">
        <label class="pdl-row">
          <span class="pdl-row__text">
            <span>{{ t('monloader.monbooru.enable') }}</span>
            <small>{{ t('monloader.monbooru.enable_tips') }}</small>
          </span>
          <input
            v-model="monloaderSetting.monbooruEnabled"
            type="checkbox"
            :disabled="monbooruEnableLocked"
          />
        </label>

        <template v-if="monloaderSetting.monbooruEnabled">
          <small>{{ t('monloader.monbooru.tips') }}</small>

          <label class="pdl-field">
            <span>{{ t('monloader.monbooru.base_url') }}</span>
            <input
              v-model="monloaderSetting.monbooruBaseUrl"
              class="pdl-input"
              type="text"
              inputmode="url"
              placeholder="http://127.0.0.1:8455"
              spellcheck="false"
            />
            <small>{{ t('monloader.monbooru.base_url_tips') }}</small>
          </label>

          <label class="pdl-field">
            <span>{{ t('monloader.monbooru.token') }}</span>
            <div class="pdl-input-group">
              <input
                v-model="monloaderSetting.monbooruToken"
                type="password"
                autocomplete="off"
                spellcheck="false"
              />
              <button
                type="button"
                class="pdl-button"
                :disabled="monbooruTesting"
                @click="testMonbooru"
              >
                🔌 {{ monbooruTesting ? t('monloader.button.testing') : t('monloader.button.test') }}
              </button>
            </div>
            <small>{{ t('monloader.monbooru.token_tips') }}</small>
          </label>

          <small
            v-if="monbooruStatusMessage"
            :class="{ 'pdl-error': monbooruStatusIsError, 'pdl-success': !monbooruStatusIsError }"
          >
            {{ monbooruStatusMessage }}
          </small>

          <label class="pdl-field">
            <span>{{ t('monloader.monbooru.gallery') }}</span>
            <select v-model="monloaderSetting.monbooruGallery" class="pdl-input pdl-select">
              <option value="">{{ t('monloader.monbooru.gallery_default') }}</option>
              <option v-for="name in monbooruGalleryOptions" :key="name" :value="name">
                {{ name }}
              </option>
            </select>
            <small>{{ t('monloader.monbooru.gallery_tips') }}</small>
          </label>

          <label class="pdl-field">
            <span>{{ t('monloader.monbooru.folder_template') }}</span>
            <div class="pdl-input-group">
              <input
                v-model="monloaderSetting.monbooruFolderTemplate"
                class="pdl-input"
                type="text"
                placeholder="{platform}/{artist}"
                spellcheck="false"
              />
              <button
                type="button"
                class="pdl-button"
                :disabled="monloaderSetting.monbooruFolderTemplate === DEFAULT_FOLDER_TEMPLATE"
                @click="resetMonbooruFolderTemplate"
              >
                ↩️ {{ t('setting.save_to.button.reset') }}
              </button>
            </div>
            <small>{{ t('monloader.monbooru.folder_template_tips') }}</small>
          </label>
        </template>
      </div>
    </section>

    <section v-if="env.isPixiv()">
      <h3 class="pdl-section-header">
        {{ t('monloader.title') }}
        <a
          class="pdl-link"
          href="https://github.com/monbooru/monloader"
          target="_blank"
          rel="noopener noreferrer"
        >🔗 {{ t('monloader.project') }}</a>
      </h3>
      <div class="pdl-card">
        <label class="pdl-row">
          <span class="pdl-row__text">
            <span>{{ t('monloader.options.enable') }}</span>
            <small>{{ t('monloader.options.enable_tips') }}</small>
          </span>
          <input
            v-model="monloaderSetting.monloaderEnabled"
            type="checkbox"
            :disabled="monloaderEnableLocked"
          />
        </label>

        <template v-if="monloaderSetting.monloaderEnabled">
          <label class="pdl-field">
            <span>{{ t('monloader.options.base_url') }}</span>
            <input
              v-model="monloaderSetting.baseUrl"
              class="pdl-input"
              type="text"
              inputmode="url"
              placeholder="http://127.0.0.1:8456"
              spellcheck="false"
            />
            <small>{{ t('monloader.options.base_url_tips') }}</small>
          </label>

          <label class="pdl-field">
            <span>{{ t('monloader.options.token') }}</span>
            <div class="pdl-input-group">
              <input
                v-model="monloaderSetting.token"
                type="password"
                autocomplete="off"
                spellcheck="false"
              />
              <button
                type="button"
                class="pdl-button"
                :disabled="testing"
                @click="testConnection"
              >
                🔌 {{ testing ? t('monloader.button.testing') : t('monloader.button.test') }}
              </button>
            </div>
            <small>{{ t('monloader.options.token_tips') }}</small>
          </label>

          <small
            v-if="statusMessage"
            :class="{ 'pdl-error': statusIsError, 'pdl-success': !statusIsError }"
          >
            {{ statusMessage }}
          </small>

          <label class="pdl-field">
            <span>{{ t('monloader.options.gallery') }}</span>
            <select v-model="monloaderSetting.monloaderGallery" class="pdl-input pdl-select">
              <option value="">{{ t('monloader.options.gallery_default') }}</option>
              <option v-for="name in monloaderGalleryOptions" :key="name" :value="name">
                {{ name }}
              </option>
            </select>
            <small>{{ t('monloader.options.gallery_tips') }}</small>
          </label>

          <label class="pdl-field">
            <span>{{ t('monloader.options.folder_template') }}</span>
            <div class="pdl-input-group">
              <input
                v-model="monloaderSetting.monloaderFolderTemplate"
                class="pdl-input"
                type="text"
                placeholder="{platform}/{artist}"
                spellcheck="false"
              />
              <button
                type="button"
                class="pdl-button"
                :disabled="monloaderSetting.monloaderFolderTemplate === DEFAULT_FOLDER_TEMPLATE"
                @click="resetMonloaderFolderTemplate"
              >
                ↩️ {{ t('setting.save_to.button.reset') }}
              </button>
            </div>
            <small>{{ t('monloader.options.folder_template_tips') }}</small>
          </label>
        </template>
      </div>
    </section>

  </div>
</template>
