import { GM_registerMenuCommand } from '$';
import { PdlApp } from '@/lib/components/App';
import type { BatchDownloadDefinition } from '@/lib/components/Downloader/useBatchDownload';
import type { MediaMeta } from './parser';
import type { TemplateData } from './downloadConfig';
import { t } from '@/lib/i18n';

export abstract class SiteInject {
  protected app: InstanceType<typeof PdlApp>;

  protected useBatchDownload?: BatchDownloadDefinition<MediaMeta<string | string[]>>;

  constructor() {
    this.app = this.createApp();
  }

  static get hostname(): string | string[] {
    throw new Error('`hostname` should be overwritten by a subclass.');
  }

  private createApp() {
    return new PdlApp({
      supportedTemplate: this.getSupportedTemplate()
    });
  }

  protected toast(settings: Parameters<typeof this.app.toast>[0]) {
    return this.app.toast(settings);
  }

  public inject(): void {
    GM_registerMenuCommand(
      t('button.setting'),
      () => {
        if (this.app.hasModalOpen()) {
          return;
        }
        this.app.showSetting();
      },
      's'
    );

    document.body.append(this.app);
  }

  protected abstract getSupportedTemplate(): Partial<TemplateData>;
}
