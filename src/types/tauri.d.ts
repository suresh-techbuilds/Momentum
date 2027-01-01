export {};
declare global {
  interface Window {
    __TAURI__?: {
      opener?: { openUrl: (url: string) => Promise<void> };
      deepLink?: {
        getCurrent: () => Promise<string[] | null>;
        onOpenUrl: (callback: (urls: string[]) => void) => Promise<() => void>;
      };
    };
  }
  interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL?: string;
    readonly VITE_SUPABASE_ANON_KEY?: string;
  }
}
