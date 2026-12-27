import { createPersistedStore } from './storage';

type ClientSettingState = {
  version: string | null;
};

export const clientSetting = createPersistedStore<ClientSettingState>('pvd-client-state', {
  version: null
});
