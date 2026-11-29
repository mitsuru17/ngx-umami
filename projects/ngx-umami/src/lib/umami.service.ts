import {
  Injectable,
  inject,
  isDevMode,
  PLATFORM_ID,
  OnDestroy,
  Signal,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { UMAMI_CONFIG, UMAMI_CONFIG_SOURCE, isPromiseLike } from './umami.token';
import { validateEvent, validateTag } from './umami-validation';
import {
  UmamiConfig,
  UmamiEventData,
  UmamiPageViewPayload,
  UmamiIdentifyData,
  UmamiTracker,
  UmamiTrackModifier,
} from './umami.types';

/**
 * Service for interacting with Umami Analytics
 *
 * @example
 * ```typescript
 * // In a component
 * export class MyComponent {
 *   private umami = inject(UmamiService);
 *
 *   onButtonClick() {
 *     this.umami.trackEvent('button_click', { button: 'signup' });
 *   }
 * }
 * ```
 */
@Injectable({
  providedIn: 'root',
})
export class UmamiService implements OnDestroy {
  private config!: UmamiConfig;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private scriptElement: HTMLScriptElement | null = null;
  private initialized = false;
  private scriptLoaded = false;
  private readonly loadedState = signal(false);

  /**
   * Whether the Umami tracker script has loaded and is ready to send data.
   * Stays `false` while an async config is pending, when tracking is disabled
   * or when the script fails to load.
   *
   * @example
   * ```html
   * @if (umami.loaded()) {
   *   <p>Analytics active</p>
   * }
   * ```
   */
  readonly loaded: Signal<boolean> = this.loadedState.asReadonly();
  private scriptFailed = false;
  private eventQueue: (() => void)[] = [];
  /** True while an async config factory has not resolved yet; calls are queued meanwhile */
  private configPending = false;
  /** Set by disable() / ngOnDestroy() so a late-resolving config does not load the script */
  private stopped = false;

  constructor() {
    const source = inject(UMAMI_CONFIG_SOURCE, { optional: true }) ?? inject(UMAMI_CONFIG);

    if (isPromiseLike<UmamiConfig>(source)) {
      this.configPending = true;
      Promise.resolve(source).then(
        (config) => {
          this.configPending = false;
          if (this.stopped) {
            this.eventQueue = [];
            return;
          }
          this.config = config;
          this.init();
          if (!this.initialized) {
            // Tracking ended up disabled (enabled: false, DNT, domains, SSR)
            this.eventQueue = [];
          }
        },
        (error: unknown) => {
          this.configPending = false;
          this.eventQueue = [];
          console.error('[ngx-umami] Failed to resolve config, tracking disabled:', error);
        }
      );
    } else {
      this.config = source;
      this.init();
    }
  }

  /**
   * Initialize Umami tracker script
   */
  private init(): void {
    if (!this.isBrowser || this.initialized) {
      return;
    }

    if (this.config.enabled === false) {
      console.debug('[ngx-umami] Tracking is disabled');
      return;
    }

    const tagWarning = isDevMode() ? validateTag(this.config.tag) : null;
    if (tagWarning) {
      console.warn(tagWarning);
    }

    // Check Do Not Track setting
    if (this.config.doNotTrack && this.isDoNotTrackEnabled()) {
      console.debug('[ngx-umami] Do Not Track is enabled, tracking disabled');
      return;
    }

    // Check domain restrictions
    if (this.config.domains?.length) {
      const currentDomain = window.location.hostname;
      if (!this.config.domains.includes(currentDomain)) {
        console.debug(`[ngx-umami] Current domain "${currentDomain}" not in allowed domains`);
        return;
      }
    }

    this.loadScript();
    this.initialized = true;
  }

  /**
   * Check the browser's Do Not Track setting
   * Browsers report it as '1' or 'yes', on navigator or window
   */
  private isDoNotTrackEnabled(): boolean {
    const dnt = navigator.doNotTrack ?? (window as Window & { doNotTrack?: string }).doNotTrack;
    return dnt === '1' || dnt === 'yes';
  }

  /**
   * Validate the script URL
   * @param src The script URL to validate
   * @returns true if valid, false otherwise
   */
  private isValidScriptUrl(src: string): boolean {
    try {
      const url = new URL(src);

      // Allow HTTPS always
      if (url.protocol === 'https:') {
        return true;
      }

      // Allow HTTP only for localhost/127.0.0.1 (development)
      if (url.protocol === 'http:') {
        const isLocalhost =
          url.hostname === 'localhost' ||
          url.hostname === '127.0.0.1' ||
          url.hostname.endsWith('.localhost');
        if (isLocalhost) {
          return true;
        }
        console.warn(
          '[ngx-umami] HTTP URLs are only allowed for localhost. Use HTTPS for production.'
        );
        return false;
      }

      console.warn(`[ngx-umami] Invalid protocol "${url.protocol}". Only HTTPS is allowed.`);
      return false;
    } catch {
      console.error(`[ngx-umami] Invalid script URL: "${src}"`);
      return false;
    }
  }

  /**
   * Load the Umami tracker script
   */
  private loadScript(): void {
    if (!this.isValidScriptUrl(this.config.src)) {
      console.error('[ngx-umami] Script loading aborted due to invalid URL');
      this.scriptFailed = true;
      return;
    }

    // Reuse an already injected script (double bootstrap, HMR) instead of adding a duplicate
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-website-id="${CSS.escape(this.config.websiteId)}"]`
    );
    if (existing) {
      this.scriptElement = existing;
      if (window.umami) {
        this.handleScriptLoad();
      } else {
        existing.addEventListener('load', () => this.handleScriptLoad());
        existing.addEventListener('error', () => this.handleScriptError());
      }
      return;
    }

    this.scriptElement = document.createElement('script');
    this.scriptElement.async = true;
    this.scriptElement.defer = true;
    this.scriptElement.src = this.config.src;
    this.scriptElement.dataset['websiteId'] = this.config.websiteId;

    // Apply configuration options as data attributes
    if (this.config.autoTrack === false) {
      this.scriptElement.dataset['autoTrack'] = 'false';
    }

    if (this.config.doNotTrack) {
      this.scriptElement.dataset['doNotTrack'] = 'true';
    }

    if (this.config.domains?.length) {
      this.scriptElement.dataset['domains'] = this.config.domains.join(',');
    }

    if (this.config.tag) {
      this.scriptElement.dataset['tag'] = this.config.tag;
    }

    if (this.config.excludeSearch) {
      this.scriptElement.dataset['excludeSearch'] = 'true';
    }

    if (this.config.excludeHash) {
      this.scriptElement.dataset['excludeHash'] = 'true';
    }

    if (this.config.hostUrl) {
      this.scriptElement.dataset['hostUrl'] = this.config.hostUrl;
    }

    if (this.config.autoPageview === false) {
      this.scriptElement.dataset['autoPageview'] = 'false';
    }

    if (this.config.distinctId) {
      this.scriptElement.dataset['distinctId'] = this.config.distinctId;
    }

    if (this.config.performance) {
      this.scriptElement.dataset['performance'] = 'true';
    }

    if (this.config.beforeSend) {
      this.scriptElement.dataset['beforeSend'] = this.config.beforeSend;
    }

    if (this.config.fetchCredentials) {
      this.scriptElement.dataset['fetchCredentials'] = this.config.fetchCredentials;
    }

    this.scriptElement.onload = () => this.handleScriptLoad();

    this.scriptElement.onerror = () => this.handleScriptError();

    document.head.appendChild(this.scriptElement);
  }

  private handleScriptLoad(): void {
    this.scriptLoaded = true;
    this.loadedState.set(true);
    this.flushQueue();
  }

  private handleScriptError(): void {
    console.error('[ngx-umami] Failed to load script from:', this.config.src);
    this.scriptFailed = true;
    this.eventQueue = [];
    this.config.onScriptError?.(this.config.src);
  }

  private flushQueue(): void {
    const queue = this.eventQueue.splice(0);
    for (const fn of queue) {
      fn();
    }
  }

  private enqueueOrRun(fn: () => void): void {
    if (this.scriptFailed || this.stopped) {
      return;
    }
    if (this.scriptLoaded) {
      fn();
    } else {
      this.eventQueue.push(fn);
    }
  }

  /**
   * Get the Umami tracker instance
   */
  private getTracker(): UmamiTracker | undefined {
    if (!this.isBrowser) {
      return undefined;
    }
    return window.umami;
  }

  /**
   * Check if tracking is available
   */
  isAvailable(): boolean {
    return this.initialized && this.scriptLoaded && !!this.getTracker();
  }

  /**
   * Track a page view
   *
   * @param payload Optional page view data, or a callback that receives the
   * default properties and returns the payload to send. A payload object is
   * merged over the default properties (`website`, `hostname`, `url`,
   * `referrer`, `title`, ...), so you only need to pass what you override.
   *
   * @example
   * ```typescript
   * // Track current page
   * umami.trackPageView();
   *
   * // Track with custom URL
   * umami.trackPageView({ url: '/custom-page', title: 'Custom Page' });
   *
   * // Modify the default properties
   * umami.trackPageView(props => ({ ...props, url: '/custom-page' }));
   * ```
   */
  trackPageView(payload?: UmamiPageViewPayload): void;
  trackPageView(modifier: UmamiTrackModifier): void;
  trackPageView(payload?: UmamiPageViewPayload | UmamiTrackModifier): void {
    if (!this.initialized && !this.configPending) {
      return;
    }

    this.enqueueOrRun(() => {
      const tracker = this.getTracker();
      if (!tracker) return;
      if (typeof payload === 'function') {
        tracker.track(payload);
      } else if (payload) {
        // umami.track(object) sends the object as-is, without the defaults
        // (website, hostname, ...), and Umami rejects payloads missing
        // `website`. Merge over the defaults through the callback form.
        tracker.track((props) => ({ ...props, ...payload }));
      } else {
        tracker.track();
      }
    });
  }

  /**
   * Track a custom event
   *
   * @param eventName Name of the event
   * @param eventData Optional event data (max 50 properties)
   *
   * @example
   * ```typescript
   * // Simple event
   * umami.trackEvent('signup_click');
   *
   * // Event with data
   * umami.trackEvent('purchase', {
   *   product: 'Premium Plan',
   *   price: 99.99,
   *   currency: 'USD'
   * });
   * ```
   */
  trackEvent(eventName: string, eventData?: UmamiEventData): void {
    if (isDevMode()) {
      validateEvent(eventName, eventData).forEach((warning) => console.warn(warning));
    }

    if (!this.initialized && !this.configPending) {
      return;
    }

    this.enqueueOrRun(() => {
      const tracker = this.getTracker();
      if (!tracker) return;
      if (eventData) {
        tracker.track(eventName, eventData);
      } else {
        tracker.track(eventName);
      }
    });
  }

  /**
   * Identify a user session
   *
   * @param sessionIdOrData Session ID string or session data object
   * @param sessionData Optional session data when first param is ID
   *
   * @example
   * ```typescript
   * // Identify with ID only
   * umami.identify('user-123');
   *
   * // Identify with ID and data
   * umami.identify('user-123', { plan: 'premium', role: 'admin' });
   *
   * // Identify with data only
   * umami.identify({ plan: 'premium', role: 'admin' });
   * ```
   */
  identify(sessionIdOrData: string | UmamiIdentifyData, sessionData?: UmamiIdentifyData): void {
    if (!this.initialized && !this.configPending) {
      return;
    }

    this.enqueueOrRun(() => {
      const tracker = this.getTracker();
      if (!tracker) return;
      if (typeof sessionIdOrData === 'string') {
        if (sessionData) {
          tracker.identify(sessionIdOrData, sessionData);
        } else {
          tracker.identify(sessionIdOrData);
        }
      } else {
        tracker.identify(sessionIdOrData);
      }
    });
  }

  /**
   * Disable tracking programmatically
   * Useful for development or when user opts out
   *
   * Sets the `umami.disabled` flag in localStorage (the mechanism Umami itself
   * honors), since removing the script tag alone does not stop an already
   * loaded tracker.
   */
  disable(): void {
    if (!this.isBrowser) {
      return;
    }
    try {
      localStorage.setItem('umami.disabled', '1');
    } catch {
      // localStorage may be unavailable (e.g. blocked by browser settings)
    }
    this.cleanup();
  }

  private cleanup(): void {
    this.stopped = true;
    this.scriptElement?.remove();
    this.scriptElement = null;
    this.initialized = false;
    this.loadedState.set(false);
    this.eventQueue = [];
  }

  ngOnDestroy(): void {
    if (this.isBrowser) {
      this.cleanup();
    }
  }
}
