/// <reference types="astro/client" />

declare global {
  namespace App {
    interface Locals {
      adminAuth?: {
        actor: string;
        mode: 'preview-mock' | 'access';
        showMockBanner: boolean;
        turnstileKeysAreTest: boolean;
      };
      csrfToken?: string;
    }
  }
}

export {};
