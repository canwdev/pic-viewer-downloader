import { createApp, reactive, type App as VueApp } from 'vue';
import App from './App.vue';
import type { MediaMeta } from '@/sites/base/parser';
import type {
  BatchDownloadConfig,
  BatchDownloadDefinition,
  PageOption
} from './Downloader/useBatchDownload';
import { defineBatchDownload } from './Downloader/useBatchDownload';
import type { TemplateData } from '@/sites/base/downloadConfig';
import type { PdlAppState } from './appState';
import type { ToastSettings } from '@/lib/toast';
import { pushToast } from '@/lib/toast';
import { clientSetting } from '@/lib/store/clientSetting';
import appCss from './app.css?inline';

type PdlAppProps = {
  supportedTemplate: Partial<TemplateData>;
};

export class PdlApp extends HTMLElement {
  readonly #state = reactive<PdlAppState>({
    supportedTemplate: {},
    settingsOpen: false
  });
  #vueApp?: VueApp;

  constructor(props: PdlAppProps) {
    super();
    this.#state.supportedTemplate = props.supportedTemplate;

    if (clientSetting.version !== __VERSION__) {
      clientSetting.version = __VERSION__;
    }
  }

  initBatchDownloader<
    T extends MediaMeta<string | string[]>,
    P extends PageOption<T> = PageOption<T>
  >(config: BatchDownloadConfig<T, P>): BatchDownloadDefinition<T, P> {
    const definition = defineBatchDownload(config);
    this.#state.downloaderConfig = config as PdlAppState['downloaderConfig'];
    this.#state.useBatchDownload = definition as PdlAppState['useBatchDownload'];
    return definition;
  }

  showSetting() {
    this.#state.settingsOpen = true;
  }

  hasModalOpen() {
    return this.#state.settingsOpen;
  }

  toast(settings: ToastSettings) {
    return pushToast(settings);
  }

  connectedCallback() {
    if (this.#vueApp) return;

    const shadow = this.shadowRoot ?? this.attachShadow({ mode: 'open' });
    shadow.innerHTML = '';
    const style = document.createElement('style');
    style.textContent = appCss;
    const root = document.createElement('div');
    root.className = 'pdl-root';
    shadow.append(style, root);

    this.setAttribute('style', 'position: fixed; z-index: 99999');
    this.#vueApp = createApp(App, { state: this.#state });
    this.#vueApp.mount(root);
  }

  disconnectedCallback() {
    this.#vueApp?.unmount();
    this.#vueApp = undefined;
  }
}

customElements.define('pdl-app', PdlApp);
