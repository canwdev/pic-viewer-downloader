<script setup lang="ts">
import { t } from '@/lib/i18n';
import { previewSetting } from '@/lib/store/previewSetting';
</script>

<template>
  <div class="pdl-stack">
    <label class="pdl-row">
      <span class="pdl-row__text">
        <span>{{ t('setting.preview.options.enable_preview') }}</span>
        <small>{{ t('setting.preview.options.preview_tips') }}</small>
      </span>
      <input v-model="previewSetting.enablePreview" type="checkbox" />
    </label>

    <template v-if="previewSetting.enablePreview">
      <label class="pdl-row">
        <span>{{ t('setting.preview.options.enable_anime_preview') }}</span>
        <input v-model="previewSetting.enableAnimePreview" type="checkbox" />
      </label>

      <label class="pdl-row">
        <span>{{ t('setting.preview.options.preview_original') }}</span>
        <input v-model="previewSetting.previewOriginal" type="checkbox" />
      </label>

      <label class="pdl-row">
        <span class="pdl-row__text">
          <span>{{ t('setting.preview.options.preview_delay') }}</span>
          <small>{{ t('setting.preview.options.preview_delay_tips') }}</small>
        </span>
        <input
          v-model.number="previewSetting.previewDelay"
          class="pdl-number"
          type="number"
          min="0"
          max="10000"
          step="50"
        />
      </label>

      <label class="pdl-row">
        <span class="pdl-row__text">
          <span>{{ t('setting.preview.options.preview_by_key') }}</span>
          <small>{{ t('setting.preview.options.preview_by_key_tips') }}</small>
        </span>
        <input v-model="previewSetting.previewByKey" type="checkbox" />
      </label>

      <label class="pdl-row">
        <span>{{ t('setting.preview.options.preview_full_screen') }}</span>
        <input v-model="previewSetting.previewFullScreen" type="checkbox" />
      </label>

      <label class="pdl-row">
        <span>{{ t('setting.preview.options.scroll_lock_when_preview') }}</span>
        <input v-model="previewSetting.scrollLockWhenPreview" type="checkbox" />
      </label>
    </template>
  </div>
</template>
