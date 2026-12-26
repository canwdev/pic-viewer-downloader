<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import { historyDb } from '@/lib/db';
import { useHistoryBackup } from '@/lib/useHistoryBackup';
import { logger } from '@/lib/logger';
import { t } from '@/lib/i18n';

const { importJSON, exportAsJSON } = useHistoryBackup();

const fileInput = ref<HTMLInputElement>();
const exportJsonPending = ref(false);
const importPending = ref(false);
const clearPending = ref(false);
const historyCount = ref(0);

const unsubscribe = historyDb.subscribe((cache) => {
  historyCount.value = cache.size;
});

onUnmounted(unsubscribe);

async function runWithPending(pending: { value: boolean }, fn: () => Promise<unknown>) {
  pending.value = true;
  try {
    await fn();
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
            📤 {{ t('setting.history.button.export') }}（{{ historyCount }} 条）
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
