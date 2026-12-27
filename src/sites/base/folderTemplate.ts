import dayjs from 'dayjs';
import { replaceInvalidChar } from '@/lib/util';

export type FolderTemplateData = {
  id: string;
  platform: string;
  artist: string;
  artistID: string;
  title: string;
  tags: string[];
  date: string;
};

export function renderFolderTemplate(template: string, data: FolderTemplateData): string {
  const value = template.trim();
  if (!value) return '';

  const fields: Record<string, string> = {
    id: data.id,
    platform: data.platform,
    artist: data.artist,
    artistID: data.artistID,
    title: data.title,
    tags: data.tags.join('_'),
    date: data.date
  };

  const rendered = value.replace(
    /\{(id|platform|artist|artistID|title|tags|date)(?:\(([^)]+)\))?\}/g,
    (match, key: string, format?: string) => {
      if (!(key in fields)) return match;
      if (key === 'date' && format) {
        return dayjs(data.date).format(format);
      }
      return fields[key] || '';
    }
  );

  return rendered
    .split('/')
    .map((segment) => replaceInvalidChar(segment))
    .filter((segment) => segment && segment !== '.' && segment !== '..')
    .join('/');
}
