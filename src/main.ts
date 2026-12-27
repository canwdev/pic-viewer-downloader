import { Pixiv } from './sites/pixiv';
import { Twitter, isTwitterHost } from './sites/twitter';
import { installTwitterNetworkHook } from './sites/twitter/network';

const hostname = location.hostname;
if (isTwitterHost(hostname)) {
  installTwitterNetworkHook();
}

function injectSite() {
  if (hostname === Pixiv.hostname) {
    new Pixiv().inject();
  } else if (isTwitterHost(hostname)) {
    new Twitter().inject();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', injectSite, { once: true });
} else {
  injectSite();
}
