<script setup lang="ts">
import { ref } from 'vue';
import { historyDb } from '@/lib/db';
import { useHistoryBackup } from '@/lib/useHistoryBackup';
import { logger } from '@/lib/logger';
import { t } from '@/lib/i18n';
import { BackupInterval, backupSetting } from '@/lib/store/backupSetting';

const { importJSON, exportAsJSON, exportAsCSV } = useHistoryBackup();

const fileInput = ref<HTMLInputElement>();
const exportJsonPending = ref(false);
const exportCsvPending = ref(false);
const importPending = ref(false);
const clearPending = ref(false);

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
      <h3>{{ t('setting.history.label.scheduled_backups') }}</h3>
      <div class="pdl-card">
        <label class="pdl-row">
          <span>{{ t('setting.history.options.scheduled_backups') }}</span>
          <select v-model.number="backupSetting.interval" class="pdl-select">
            <option :value="BackupInterval.NEVER">
              {{ t('setting.history.select.backup_interval_never') }}
            </option>
            <option :value="BackupInterval.EVERY_DAY">
              {{ t('setting.history.select.backup_interval_every_day') }}
            </option>
            <option :value="BackupInterval.EVERY_7_DAY">
              {{ t('setting.history.select.backup_interval_every_7_day') }}
            </option>
            <option :value="BackupInterval.EVERY_30_DAY">
              {{ t('setting.history.select.backup_interval_every_30_day') }}
            </option>
          </select>
        </label>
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
            @click="
              runWithPending(exportJsonPending, async () => {
                await exportAsJSON();
                backupSetting.lastTimestamp = Date.now();
              })
            "
          >
            📤 {{ t('setting.history.button.export') }}
          </button>
        </div>
        <div class="pdl-row">
          <span>{{ t('setting.history.options.export_as_csv') }}</span>
          <button
            type="button"
            class="pdl-button"
            :disabled="exportCsvPending"
            @click="runWithPending(exportCsvPending, exportAsCSV)"
          >
            {{ t('setting.history.button.export') }}
          </button>
        </div>
      </div>
    </section>

    <section>
      <h3>{{ t('setting.history.label.import') }}</h3>
      <div class="pdl-card">
        <div class="pdl-row">
          <span>{{ t('setting.history.options.import_json') }}</span>
          <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onImportFile" />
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
