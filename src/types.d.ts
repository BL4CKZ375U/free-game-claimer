// Types for `npm run typecheck` only. Not part of the built extension.

/** A claim task, as the background sends it to a page script in a claim tab. */
interface FgcTask {
  id: string;
  store: string;
  mode: 'claim' | 'scan' | 'redeem' | 'unsubscribe' | 'verify' | 'wheel';
  url: string;
  title?: string;
  data?: any;
  /** The game being claimed (claim mode). */
  item?: { store: string; id: string; title: string; url: string; [key: string]: any };
}

/** What a page script reports back. */
interface FgcResult {
  status: 'claimed' | 'owned' | 'notLoggedIn' | 'linkRequired' | 'unavailable' | 'external' | 'notFree' | 'error' | 'cancelled' | string;
  message?: string;
  [key: string]: any;
}

/** The helper that content/common.js puts on every claim tab (see that file). */
declare const FGC: {
  api: any;
  sleep(ms: number): Promise<void>;
  visible(el: Element | null | undefined): boolean;
  text(el: Element | null | undefined): string;
  waitFor<T>(fn: () => T | Promise<T>, opts?: { timeout?: number; interval?: number }): Promise<T | null>;
  byText(selector: string, re: RegExp, root?: ParentNode): HTMLElement[];
  click(el: Element): void;
  setValue(input: Element, value: string): void;
  isDisabled(el: Element): boolean;
  detectCaptcha(): boolean;
  pageFetch(url: string, init?: RequestInit): Promise<Response>;
  readonly task: FgcTask | null;
  log(msg: string): Promise<any>;
  attention(reason?: string): Promise<any> | undefined;
  attentionDone(): Promise<any>;
  paused(): number;
  result(result: FgcResult): Promise<any>;
  handleCaptcha(timeout?: number): Promise<boolean>;
  run(handler: (task: FgcTask) => Promise<FgcResult | null | undefined>): Promise<void>;
};

/** browser.storage.local / chrome.storage.local, with the values the extension stores. */
interface FgcStorageArea {
  get(keys?: string | string[] | null): Promise<Record<string, any>>;
  set(items: Record<string, any>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

/** An Error from a store request, with the HTTP status. */
interface FgcRequestError extends Error {
  status?: number;
  challenged?: boolean;
}
