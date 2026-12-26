/// <reference types="vitest/config" />

import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import monkey from 'vite-plugin-monkey';
import { version } from './package.json';
import path from 'path';

const __dirname = import.meta.dirname;

export default defineConfig({
  define: {
    __VERSION__: JSON.stringify(version)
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
        name: 'Pixiv Downloader',
        author: 'ruaruarua',
        namespace: 'https://greasyfork.org/zh-CN/scripts/432150',
        icon: 'https://www.pixiv.net/favicon.ico',
        license: 'MIT',
        version,
        description: '一键下载 Pixiv 各页面原图。批量下载画师作品，按作品标签下载。自定义图片文件名，保存路径。保留 / 导出下载历史。',
        match: ['https://www.pixiv.net/*'],
        noframes: true,
        connect: ['i.pximg.net'],
        require: [
          'https://unpkg.com/dexie@3.2.7/dist/dexie.min.js',
          'https://unpkg.com/jszip@3.9.1/dist/jszip.min.js',
          'https://unpkg.com/dayjs@1.11.13/dayjs.min.js'
        ]
      },
      build: {
        externalGlobals: {
          dexie: 'Dexie',
          jszip: 'JSZip',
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
