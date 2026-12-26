<script setup lang="ts">
import { dismissToast, toasts, triggerToastAction } from '@/lib/toast';
</script>

<template>
  <div class="pdl-toast-host">
    <div
      v-for="item in toasts"
      :key="item.id"
      class="pdl-toast"
      :class="`pdl-toast--${item.type ?? 'success'}`"
    >
      <span class="pdl-toast__message">{{ item.message }}</span>
      <button
        v-if="item.action"
        type="button"
        class="pdl-toast__action"
        @click="triggerToastAction(item.id)"
      >
        {{ item.action.label }}
      </button>
      <button type="button" class="pdl-toast__close" @click="dismissToast(item.id)">✖️</button>
    </div>
  </div>
</template>
