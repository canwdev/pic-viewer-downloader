<script lang="ts">
  import { SlideToggle } from '@skeletonlabs/skeleton';
  import { t } from '@/lib/i18n.svelte';
  import { previewSetting } from '@/lib/store/previewSetting.svelte';
  import { inputValidation } from '@/lib/components/Actions/inputValidation.svelte';

  let {
    bg = 'bg-white/30 dark:bg-black/15',
    border = 'divide-y-[1px] *:border-surface-300-600-token',
    padding = 'px-4 *:py-4',
    margin = 'mt-2 *:!m-0',
    rounded = 'rounded-container-token *:!rounded-none',
    sectionSpace = `space-y-4`,
    sectionTitle = 'font-bold',
    class: UlClass = '',
    descriptionText = 'text-sm text-surface-400',
    inputRounded = 'rounded-full',
    inputWidth = 'w-32'
  } = $props();

  const ulClasses = $derived(
    `list *:items-center ${padding} ${margin} ${border} ${bg} ${rounded} ${UlClass}`
  );

  const inputClasses = $derived(`${inputWidth} ${inputRounded} shrink-0`);
</script>

<div class={sectionSpace}>
  <section>
    <ul class={ulClasses}>
      <li>
        <div class="flex-auto">
          <p>{t('setting.preview.options.enable_preview')}</p>
          <p class={descriptionText}>{t('setting.preview.options.preview_tips')}</p>
        </div>
        <SlideToggle
          name="enable-preview"
          bind:checked={previewSetting.enablePreview}
          size="sm"
        ></SlideToggle>
      </li>
    </ul>
  </section>

  {#if previewSetting.enablePreview}
    <section>
      <p class={sectionTitle}>{t('setting.preview.label.preview')}</p>
      <ul class={ulClasses}>
        <li>
          <div class="flex-auto">
            <p>{t('setting.preview.options.enable_anime_preview')}</p>
          </div>
          <SlideToggle
            name="enable-anime-preview"
            bind:checked={previewSetting.enableAnimePreview}
            size="sm"
          ></SlideToggle>
        </li>

        <li>
          <div class="flex-auto">
            <p>{t('setting.preview.options.preview_original')}</p>
          </div>
          <SlideToggle
            name="preview-original"
            bind:checked={previewSetting.previewOriginal}
            size="sm"
          ></SlideToggle>
        </li>

        <li>
          <div class="flex-auto">
            <p>{t('setting.preview.options.preview_delay')}</p>
            <p class={descriptionText}>{t('setting.preview.options.preview_delay_tips')}</p>
          </div>
          <input
            type="number"
            class="input {inputClasses}"
            required
            min="0"
            max="10000"
            step="50"
            use:inputValidation={{
              get() {
                return previewSetting.previewDelay;
              },
              set(value) {
                previewSetting.previewDelay = value;
              }
            }}
          />
        </li>

        <li>
          <div class="flex-auto">
            <p>{t('setting.preview.options.preview_by_key')}</p>
            <p class={descriptionText}>{t('setting.preview.options.preview_by_key_tips')}</p>
          </div>
          <SlideToggle
            name="preview-by-key"
            bind:checked={previewSetting.previewByKey}
            size="sm"
          ></SlideToggle>
        </li>

        <li>
          <div class="flex-auto">
            <p>{t('setting.preview.options.preview_full_screen')}</p>
          </div>
          <SlideToggle
            name="preview-full-screen"
            bind:checked={previewSetting.previewFullScreen}
            size="sm"
          ></SlideToggle>
        </li>

        <li>
          <div class="flex-auto">
            <p>{t('setting.preview.options.scroll_lock_when_preview')}</p>
          </div>
          <SlideToggle
            name="preview-scroll-lock"
            bind:checked={previewSetting.scrollLockWhenPreview}
            size="sm"
          ></SlideToggle>
        </li>
      </ul>
    </section>
  {/if}
</div>
