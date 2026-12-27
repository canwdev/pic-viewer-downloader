import type { TemplateData } from '@/sites/base/downloadConfig';

export type PdlAppState = {
  supportedTemplate: Partial<TemplateData>;
  settingsOpen: boolean;
};
