import { getHistorySite, historyDb, type HistoryImportObject } from '@/lib/db';
import { aDownload } from '@/lib/util';

async function importJSON(file: File, site?: string) {
  if (!file.type.includes('json') && !file.name.toLowerCase().endsWith('.json')) {
    throw new Error('Invalid file');
  }

  const text = await file.text();
  const history = JSON.parse(text) as unknown;
  if (!Array.isArray(history)) throw new Error('Invalid file');

  return historyDb.import(history as HistoryImportObject[], site);
}

function exportFileName(ext: string, site: string) {
  const now = new Intl.DateTimeFormat('sv-SE', {
    dateStyle: 'short',
    timeStyle: 'medium'
  })
    .format(new Date())
    .replaceAll(' ', '_')
    .replaceAll(':', '-');

  return `Pic Viewer Downloader_history_${site}_${now}.${ext}`;
}

function exportAsJSON(site: string) {
  return historyDb.getAll().then((datas) => {
    const siteDatas = datas.filter((item) => getHistorySite(item) === site);
    const blob = new Blob([JSON.stringify(siteDatas)], { type: 'application/json' });
    aDownload(blob, exportFileName('json', site));
  });
}

export function useHistoryBackup() {
  return {
    importJSON,
    exportAsJSON
  };
}
