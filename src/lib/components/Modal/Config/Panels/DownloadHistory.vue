<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import { getHistorySite, historyDb, type HistoryItem } from '@/lib/db';
import { useHistoryBackup } from '@/lib/useHistoryBackup';
import { logger } from '@/lib/logger';
import { env } from '@/lib/env';
import { t } from '@/lib/i18n';

const currentSite = env.isPixiv() ? 'pixiv' : env.isTwitter() ? 'twitter' : getHistorySite({});

const { importJSON, exportAsJSON } = useHistoryBackup();

const fileInput = ref<HTMLInputElement>();
const pendingAction = ref<string | null>(null);
const siteItems = ref<HistoryItem[]>([]);

async function refreshHistory() {
  try {
    const items = await historyDb.getAll();
    siteItems.value = items.filter((item) => getHistorySite(item) === currentSite);
  } catch (error) {
    logger.error(error);
  }
}

function siteLabel(site: string): string {
  if (site === 'pixiv') return t('setting.history.site.pixiv');
  if (site === 'twitter') return t('setting.history.site.twitter');
  return site;
}

const unsubscribe = historyDb.subscribe(() => {
  void refreshHistory();
});

onUnmounted(unsubscribe);

async function runWithPending(key: string, fn: () => Promise<unknown>) {
  pendingAction.value = key;
  try {
    await fn();
    await refreshHistory();
  } catch (error) {
    logger.error(error);
    alert(error);
  } finally {
    pendingAction.value = null;
  }
}

async function exportHistory() {
  await runWithPending(`${currentSite}:export`, () => exportAsJSON(currentSite));
}

function triggerImport() {
  const input = fileInput.value;
  if (!input) return;
  input.value = '';
  input.click();
}

async function onImportFile(event: Event) {
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  await runWithPending(`${currentSite}:import`, () => importJSON(file, currentSite));
  input.value = '';
}

async function clearHistory() {
  const message = t('setting.history.text.confirm_clear_site_history').replace(
    '{site}',
    siteLabel(currentSite)
  );
  if (!confirm(message)) return;
  await runWithPending(`${currentSite}:clear`, () => historyDb.clearSite(currentSite));
}
</script>

<template>
  <div class="pdl-stack">
    <input
      ref="fileInput"
      type="file"
      accept=".json,application/json"
      hidden
      @change="onImportFile"
    />

    <section>
      <h3 class="pdl-history-heading">
        <span>{{ siteLabel(currentSite) }}</span>
        <small>{{
          t('setting.history.count').replace('{count}', String(siteItems.length))
        }}</small>
      </h3>
      <div class="pdl-card">
        <div class="pdl-history-actions">
          <button
            type="button"
            class="pdl-button"
            :disabled="!!pendingAction || !siteItems.length"
            @click="exportHistory"
          >
            📤 {{ t('setting.history.button.export') }}
          </button>
          <button
            type="button"
            class="pdl-button"
            :disabled="!!pendingAction"
            @click="triggerImport"
          >
            📥 {{ t('setting.history.button.import') }}
          </button>
          <button
            type="button"
            class="pdl-button pdl-button--danger"
            :disabled="!!pendingAction || !siteItems.length"
            @click="clearHistory"
          >
            🗑️ {{ t('setting.history.button.clear') }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>
