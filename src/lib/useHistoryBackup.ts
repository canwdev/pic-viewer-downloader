import { historyDb, type HistoryImportObject } from '@/lib/db';
import { aDownload } from '@/lib/util';

async function importJSON(file: File) {
  if (!file.type.includes('json') && !file.name.toLowerCase().endsWith('.json')) {
    throw new Error('Invalid file');
  }

  const text = await file.text();
  const history = JSON.parse(text) as unknown;
  if (!Array.isArray(history)) throw new Error('Invalid file');

  return historyDb.import(history as HistoryImportObject[]);
}

function exportFileName(ext: string) {
  const now = new Intl.DateTimeFormat('sv-SE', {
    dateStyle: 'short',
    timeStyle: 'medium'
  })
    .format(new Date())
    .replaceAll(' ', '_')
    .replaceAll(':', '-');

  return `Pixiv Downloader_${location.hostname}_${now}.${ext}`;
}

function exportAsJSON() {
  return historyDb.getAll().then((datas) => {
    const blob = new Blob([JSON.stringify(datas)], { type: 'application/json' });
    aDownload(blob, exportFileName('json'));
  });
}

function exportAsCSV() {
  return historyDb.generateCsv().then((csv) => {
    aDownload(csv, exportFileName('csv'));
  });
}

export function useHistoryBackup() {
  return {
    importJSON,
    exportAsJSON,
    exportAsCSV
  };
}
