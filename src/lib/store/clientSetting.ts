import { createPersistedStore } from './storage';

type ClientSettingState = {
  version: string | null;
};

export const clientSetting = createPersistedStore<ClientSettingState>('pdl-client-state', {
  version: null
});
