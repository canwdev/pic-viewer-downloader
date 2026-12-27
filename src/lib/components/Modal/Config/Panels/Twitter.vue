<script setup lang="ts">
import { t } from '@/lib/i18n';
import { twitterSetting } from '@/lib/store/twitterSetting';
</script>

<template>
  <div class="pdl-stack">
    <label class="pdl-row">
      <span class="pdl-row__text">
        <span>{{ t('setting.twitter.options.auto_expand_sensitive') }}</span>
        <small>{{ t('setting.twitter.options.auto_expand_sensitive_tips') }}</small>
      </span>
      <input v-model="twitterSetting.autoExpandSensitive" type="checkbox" />
    </label>

    <label class="pdl-row">
      <span class="pdl-row__text">
        <span>{{ t('setting.twitter.options.like_on_download') }}</span>
        <small>{{ t('setting.twitter.options.like_on_download_tips') }}</small>
      </span>
      <input v-model="twitterSetting.likeOnDownload" type="checkbox" />
    </label>
  </div>
</template>
