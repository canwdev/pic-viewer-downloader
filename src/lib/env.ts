import { GM_info, unsafeWindow } from '$';

export const env = {
  isFirefox() {
    return navigator.userAgent.includes('Firefox');
  },

  isViolentmonkey() {
    return GM_info.scriptHandler === 'Violentmonkey';
  },

  isTampermonkey() {
    return GM_info.scriptHandler === 'Tampermonkey';
  },

  isBlobDlAvaliable() {
    return (
      !this.isFirefox() ||
      (this.isFirefox() && this.isTampermonkey() && parseFloat(GM_info.version ?? '') < 4.18)
    );
  },

  isSupportSubpath() {
    return this.isBrowserDownloadMode();
  },

  isBrowserDownloadMode() {
    return GM_info.downloadMode === 'browser';
  },

  isFileSystemAccessAvaliable() {
    return (
      typeof unsafeWindow.showDirectoryPicker === 'function' &&
      typeof unsafeWindow.showSaveFilePicker === 'function'
    );
  },

  isPixiv() {
    return location.hostname === 'www.pixiv.net';
  },

  isTwitter() {
    return ['twitter.com', 'x.com', 'mobile.x.com', 'mobile.twitter.com'].includes(location.hostname);
  }
};
