import { Pixiv } from './sites/pixiv';

if (location.hostname === Pixiv.hostname) {
  new Pixiv().inject();
}
