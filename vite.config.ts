/// <reference types="vitest/config" />

import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import monkey from 'vite-plugin-monkey';
import { version } from './package.json';
import path from 'path';

const __dirname = import.meta.dirname;

function formatBuildTime(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const hours = pad(Math.floor(Math.abs(offset) / 60));
  const minutes = pad(Math.abs(offset) % 60);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())} UTC${sign}${hours}:${minutes}`;
}

const buildTime = formatBuildTime(new Date());

export default defineConfig({
  build: {
    minify: 'esbuild'
  },
  define: {
    __VERSION__: JSON.stringify(version),
    __BUILD_TIME__: JSON.stringify(buildTime)
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src')
    }
  },
  plugins: [
    vue(),
    monkey({
      entry: 'src/main.ts',
      userscript: {
        name: 'Pic Viewer Downloader',
        author: 'deepseek_human',
        namespace: 'https://github.com/canwdev/pic-viewer-downloader',
        icon: 'https://www.pixiv.net/favicon.ico',
        license: 'MIT',
        version,
        description: '下载 Pixiv 与 Twitter/X 的图片和视频媒体，支持保存至本地或 Monbooru。',
        match: [
          'https://www.pixiv.net/*',
          'https://twitter.com/*',
          'https://x.com/*',
          'https://mobile.x.com/*',
          'https://mobile.twitter.com/*'
        ],
        'run-at': 'document-start',
        noframes: true,
        connect: ['i.pximg.net', '*'],
        require: ['https://unpkg.com/dayjs@1.11.13/dayjs.min.js']
      },
      build: {
        externalGlobals: {
          dayjs: 'dayjs'
        }
      }
    })
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/tests/setup.ts']
  }
});
