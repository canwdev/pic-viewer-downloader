<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { env } from '@/lib/env';
import { downloader } from '@/lib/downloader';
import type { TemplateData } from '@/sites/base/downloadConfig';
import { t } from '@/lib/i18n';
import { downloadSetting } from '@/lib/store/downloadSetting';
import { PixivTagLocale, siteFeature } from '@/lib/store/siteFeature';
import { FilenameConflictAction } from '@/lib/downloader/fileSaveAdapters/fileSystemAccess';
import { historyDb } from '@/lib/db';
import { logger } from '@/lib/logger';
import Monloader from './Monloader.vue';

const props = defineProps<{
  supportedTemplate: Partial<TemplateData>;
}>();

const directoryRef = ref<HTMLInputElement>();
const filenameRef = ref<HTMLInputElement>();
const directory = ref(downloadSetting.directoryTemplate);
const filename = ref(downloadSetting.filenameTemplate);
const directoryHandleName = ref('');

const templateEntries = computed(() => Object.entries(props.supportedTemplate));

const directoryPlaceholder = computed(() =>
  downloadSetting.isSubpathSupported
    ? t('setting.save_to.placeholder.sub_directory_unused')
    : env.isViolentmonkey()
      ? t('setting.save_to.placeholder.vm_not_supported')
      : t('setting.save_to.placeholder.need_browser_api')
);

const folderBtnDisabled = computed(() => directory.value === downloadSetting.directoryTemplate);
const filenameBtnDisabled = computed(() => filename.value === downloadSetting.filenameTemplate);

async function refreshDirectoryHandleName() {
  try {
    directoryHandleName.value = (await historyDb.getDirectoryHandle())?.name ?? '';
  } catch (error) {
    logger.error(error);
  }
}

async function updatefsaDir() {
  try {
    directoryHandleName.value = await downloader.updateDirHandle();
  } catch (error) {
    logger.error(error);
  }
}

async function resetFolder() {
  directory.value = downloadSetting.directoryTemplate;
  await nextTick();
  const pos = directory.value.length;
  directoryRef.value?.focus();
  directoryRef.value?.setSelectionRange(pos, pos);
}

async function resetFilename() {
  filename.value = downloadSetting.filenameTemplate;
  await nextTick();
  const pos = filename.value.length;
  filenameRef.value?.focus();
  filenameRef.value?.setSelectionRange(pos, pos);
}

function insertAtCursor(
  inputRef: typeof directoryRef,
  model: typeof directory,
  template: string
) {
  const input = inputRef.value;
  const start = input?.selectionStart ?? model.value.length;
  const end = input?.selectionEnd ?? model.value.length;
  model.value = model.value.slice(0, start) + template + model.value.slice(end);

  nextTick(() => {
    input?.focus();
    const pos = start + template.length;
    input?.setSelectionRange(pos, pos);
  });
}

function applyDirectory() {
  directory.value = downloadSetting.setDirectoryTemplate(directory.value);
}

function applyFilename() {
  filename.value = downloadSetting.setFilenameTemplate(filename.value);
}

onMounted(refreshDirectoryHandleName);
watch(
  () => downloadSetting.useFileSystemAccessApi,
  (enabled) => {
    if (enabled) refreshDirectoryHandleName();
  }
);
</script>

<template>
  <div class="pdl-stack">
    <section>
      <h3>{{ t('setting.save_to.label.destination') }}</h3>
      <div class="pdl-card">
        <div class="pdl-radio-group">
          <label>
            <input v-model="downloadSetting.saveDestination" type="radio" value="local" />
            {{ t('setting.save_to.options.destination_local') }}
          </label>
          <label>
            <input v-model="downloadSetting.saveDestination" type="radio" value="monbooru" />
            {{ t('setting.save_to.options.destination_monbooru') }}
          </label>
        </div>
      </div>
    </section>

    <section v-if="env.isTwitter()">
      <h3>{{ t('setting.twitter.title') }}</h3>
      <div class="pdl-card">
        <label class="pdl-row">
          <span class="pdl-row__text">
            <span>{{ t('setting.twitter.auto_show_sensitive') }}</span>
            <small>{{ t('setting.twitter.auto_show_sensitive_tips') }}</small>
          </span>
          <input v-model="siteFeature.twitterAutoShowSensitive" type="checkbox" />
        </label>
      </div>
    </section>

    <template v-if="downloadSetting.saveDestination === 'local'">
      <section>
        <h3>{{ t('setting.save_to.label.directory') }}</h3>

        <div class="pdl-card">
          <label class="pdl-row">
            <span>{{ t('setting.save_to.options.use_fsa') }}</span>
            <input
              v-model="downloadSetting.useFileSystemAccessApi"
              type="checkbox"
              :disabled="!env.isFileSystemAccessAvaliable()"
            />
          </label>

          <template v-if="downloadSetting.useFileSystemAccessApi">
            <div class="pdl-input-group">
              <input
                ref="directoryRef"
                v-model="directory"
                type="text"
                :placeholder="directoryPlaceholder"
                :disabled="!downloadSetting.isSubpathSupported"
              />
              <button type="button" :disabled="folderBtnDisabled" @click="resetFolder">
                ↩️ {{ t('setting.save_to.button.reset') }}
              </button>
              <button
                type="button"
                class="pdl-button"
                :disabled="folderBtnDisabled"
                @click="applyDirectory"
              >
                ✅ {{ t('setting.save_to.button.apply') }}
              </button>
            </div>

            <div class="pdl-chips">
              <button
                v-for="[template, description] in templateEntries"
                :key="template"
                type="button"
                class="pdl-chip"
                :disabled="!downloadSetting.isSubpathSupported"
                @click="insertAtCursor(directoryRef, directory, `{${template}}`)"
              >
                {{ description }}
              </button>
            </div>

            <div class="pdl-row">
              <span class="pdl-row__text">
                <span>{{ t('setting.save_to.options.fsa_directory') }}</span>
                <small>{{ directoryHandleName }}</small>
              </span>
              <button type="button" class="pdl-button" @click="updatefsaDir">
                📂 {{ t('setting.save_to.button.choose_fsa_directory') }}
              </button>
            </div>

            <div class="pdl-row">
              <span>{{ t('setting.save_to.options.fsa_filename_conflict') }}</span>
              <select v-model="downloadSetting.filenameConflictAction" class="pdl-select">
                <option :value="FilenameConflictAction.SKIP">
                  {{ t('setting.save_to.radio.filename_conflict_option_skip') }}
                </option>
                <option :value="FilenameConflictAction.UNIQUIFY">
                  {{ t('setting.save_to.radio.filename_conflict_option_uniquify') }}
                </option>
                <option :value="FilenameConflictAction.OVERWRITE">
                  {{ t('setting.save_to.radio.filename_conflict_option_overwrite') }}
                </option>
                <option :value="FilenameConflictAction.PROMPT">
                  {{ t('setting.save_to.radio.filename_conflict_option_prompt') }}
                </option>
              </select>
            </div>
          </template>
        </div>
      </section>

      <section>
        <h3>{{ t('setting.save_to.label.filename') }}</h3>
        <div class="pdl-card">
          <div class="pdl-input-group">
            <input
              ref="filenameRef"
              v-model="filename"
              type="text"
              required
              :placeholder="t('setting.save_to.placeholder.filename_requried')"
            />
            <button type="button" :disabled="filenameBtnDisabled" @click="resetFilename">
              {{ t('setting.save_to.button.reset') }}
            </button>
            <button
              type="button"
              class="pdl-button"
              :disabled="filenameBtnDisabled"
              @click="applyFilename"
            >
              {{ t('setting.save_to.button.apply') }}
            </button>
          </div>

          <div class="pdl-chips">
            <button
              v-for="[template, description] in templateEntries"
              :key="template"
              type="button"
              class="pdl-chip"
              @click="insertAtCursor(filenameRef, filename, `{${template}}`)"
            >
              {{ description }}
            </button>
          </div>

          <div v-if="env.isPixiv()" class="pdl-option">
            <p>{{ t('setting.save_to.options.tag_language') }}</p>
            <small>{{ t('setting.save_to.options.tag_language_tips') }}</small>
            <div class="pdl-radio-group">
              <label>
                <input
                  v-model="siteFeature.tagLocale"
                  type="radio"
                  :value="PixivTagLocale.JAPANESE"
                />
                日本語
              </label>
              <label>
                <input
                  v-model="siteFeature.tagLocale"
                  type="radio"
                  :value="PixivTagLocale.CHINESE"
                />
                简中
              </label>
              <label>
                <input
                  v-model="siteFeature.tagLocale"
                  type="radio"
                  :value="PixivTagLocale.TRADITIONAL_CHINESE"
                />
                繁中
              </label>
              <label>
                <input
                  v-model="siteFeature.tagLocale"
                  type="radio"
                  :value="PixivTagLocale.ENGLISH"
                />
                En
              </label>
            </div>
          </div>
        </div>
      </section>

      <section v-if="env.isPixiv()">
        <h3>{{ t('setting.quality.title') }}</h3>
        <div class="pdl-card">
          <p>{{ t('setting.quality.options.quality_tips') }}</p>
          <div class="pdl-radio-group">
            <label>
              <input v-model="siteFeature.downloadQuality" type="radio" value="original" />
              {{ t('setting.quality.options.original') }}
            </label>
            <label>
              <input v-model="siteFeature.downloadQuality" type="radio" value="regular" />
              {{ t('setting.quality.options.regular') }}
            </label>
            <label>
              <input v-model="siteFeature.downloadQuality" type="radio" value="small" />
              {{ t('setting.quality.options.small') }}
            </label>
            <label>
              <input v-model="siteFeature.downloadQuality" type="radio" value="thumb" />
              {{ t('setting.quality.options.thumb') }}
            </label>
          </div>
        </div>
      </section>
    </template>

    <Monloader v-else />
  </div>
</template>
