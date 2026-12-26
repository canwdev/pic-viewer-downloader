/// <reference types="vite/client" />
/// <reference types="vite-plugin-monkey/client" />

declare const __VERSION__: string;
declare const __BUILD_TIME__: string;

declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent<object, object, any>;
  export default component;
}


declare module '*.css?inline' {
  const content: string;
  export default content;
}
