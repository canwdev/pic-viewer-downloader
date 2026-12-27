import { createPersistedStore } from './storage';

export type SettingsButtonPosition = {
  x: number;
  y: number;
};

type ClientSettingState = {
  version: string | null;
  settingsButtonPos: SettingsButtonPosition | null;
};

export const clientSetting = createPersistedStore<ClientSettingState>('pvd-client-state', {
  version: null,
  settingsButtonPos: null
});
