/// <reference types="vitest/config" />

import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import monkey from 'vite-plugin-monkey';
import { version } from './package.json';
import path from 'path';

const __dirname = import.meta.dirname;
const buildTime = new Date().toISOString().slice(0, 16).replace('T', ' ');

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
        description: '一键下载 Pixiv 各页面原图。批量下载画师作品，按作品标签下载。自定义图片文件名，保存路径。保留 / 导出下载历史。',
        match: ['https://www.pixiv.net/*'],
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
