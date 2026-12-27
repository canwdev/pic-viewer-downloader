<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import { getHistorySite, historyDb, type HistoryItem } from '@/lib/db';
import { useHistoryBackup } from '@/lib/useHistoryBackup';
import { logger } from '@/lib/logger';
import { t } from '@/lib/i18n';

const { importJSON, exportAsJSON } = useHistoryBackup();

const fileInput = ref<HTMLInputElement>();
const exportJsonPending = ref(false);
const importPending = ref(false);
const clearPending = ref(false);
const siteHistories = ref<{ site: string; items: HistoryItem[] }[]>([]);

async function refreshHistory() {
  try {
    const items = await historyDb.getAll();
    const groups = new Map<string, HistoryItem[]>();
    for (const item of items) {
      const site = getHistorySite(item);
      const group = groups.get(site);
      if (group) {
        group.push(item);
      } else {
        groups.set(site, [item]);
      }
    }
    siteHistories.value = Array.from(groups, ([site, siteItems]) => ({
      site,
      items: siteItems
    })).sort((a, b) => a.site.localeCompare(b.site));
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

async function runWithPending(pending: { value: boolean }, fn: () => Promise<unknown>) {
  pending.value = true;
  try {
    await fn();
    await refreshHistory();
  } catch (error) {
    logger.error(error);
    alert(error);
  } finally {
    pending.value = false;
  }
}

async function onImportFile(event: Event) {
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  await runWithPending(importPending, () => importJSON(file));
  input.value = '';
}

async function clearHistory() {
  if (!confirm(t('setting.history.text.confirm_clear_history'))) return;
  await runWithPending(clearPending, () => historyDb.clear());
}
</script>

<template>
  <div class="pdl-stack">
    <section>
      <h3>{{ t('setting.history.label.sites') }}</h3>
      <div class="pdl-card">
        <template v-if="siteHistories.length">
          <details v-for="group in siteHistories" :key="group.site">
            <summary class="pdl-history-site">
              <span>{{ siteLabel(group.site) }}</span>
              <small>{{
                t('setting.history.count').replace('{count}', String(group.items.length))
              }}</small>
            </summary>
            <ul class="pdl-history-list">
              <li v-for="item in group.items" :key="`${group.site}:${item.pid}`">
                <span>{{ item.title || item.user || String(item.pid) }}</span>
                <small>{{ item.user ? `@${item.user}` : '' }} #{{ item.pid }}</small>
              </li>
            </ul>
          </details>
        </template>
        <small v-else>{{ t('setting.history.empty') }}</small>
      </div>
    </section>

    <section>
      <h3>{{ t('setting.history.label.export') }}</h3>
      <div class="pdl-card">
        <div class="pdl-row">
          <span>{{ t('setting.history.options.export_as_json') }}</span>
          <button
            type="button"
            class="pdl-button"
            :disabled="exportJsonPending"
            @click="runWithPending(exportJsonPending, exportAsJSON)"
          >
            📤 {{ t('setting.history.button.export') }}
          </button>
        </div>
      </div>
    </section>

    <section>
      <h3>{{ t('setting.history.label.import') }}</h3>
      <div class="pdl-card">
        <div class="pdl-row">
          <span>{{ t('setting.history.options.import_json') }}</span>
          <input
            ref="fileInput"
            type="file"
            accept=".json,application/json"
            hidden
            @change="onImportFile"
          />
          <button
            type="button"
            class="pdl-button"
            :disabled="importPending"
            @click="fileInput?.click()"
          >
            📥 {{ t('setting.history.button.import') }}
          </button>
        </div>
      </div>
    </section>

    <section>
      <h3>{{ t('setting.history.label.clear') }}</h3>
      <div class="pdl-card">
        <div class="pdl-row">
          <span>{{ t('setting.history.options.clear_history') }}</span>
          <button
            type="button"
            class="pdl-button pdl-button--danger"
            :disabled="clearPending"
            @click="clearHistory"
          >
            🗑️ {{ t('setting.history.button.clear') }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>
