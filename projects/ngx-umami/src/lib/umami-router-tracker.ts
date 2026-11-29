import {
  EnvironmentProviders,
  Injectable,
  inject,
  makeEnvironmentProviders,
  DestroyRef,
  isDevMode,
  provideAppInitializer,
} from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { UmamiService } from './umami.service';
import { UMAMI_CONFIG, UMAMI_CONFIG_SOURCE, isPromiseLike } from './umami.token';
import { UmamiConfig } from './umami.types';

/**
 * Service that automatically tracks route changes
 * This is an internal service used by withRouterTracking()
 */
@Injectable()
export class UmamiRouterTracker {
  private readonly router = inject(Router);
  private readonly umami = inject(UmamiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly configSource =
    inject(UMAMI_CONFIG_SOURCE, { optional: true }) ?? inject(UMAMI_CONFIG, { optional: true });

  /**
   * Initialize route tracking
   */
  init(): void {
    if (isDevMode()) {
      const source = this.configSource;
      if (isPromiseLike<UmamiConfig>(source)) {
        source.then(
          (config) => this.warnDoubleCounting(config),
          () => undefined
        );
      } else {
        this.warnDoubleCounting(source);
      }
    }

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((event) => this.trackNavigation(event.urlAfterRedirects));
  }

  private trackNavigation(url: string): void {
    const source = this.configSource;
    if (isPromiseLike<UmamiConfig>(source)) {
      // Async config: wait for it so excludeSearch/excludeHash are applied.
      // Navigations stay in order since they all chain on the same Promise.
      source.then(
        (config) => this.umami.trackPageView({ url: this.normalizeUrl(url, config) }),
        () => undefined // UmamiService already reports the failure
      );
      return;
    }
    this.umami.trackPageView({ url: this.normalizeUrl(url, source) });
  }

  /**
   * Umami tracks `history.pushState` navigations on its own unless automatic
   * page views are off, so each route change would be counted twice
   */
  private warnDoubleCounting(config: UmamiConfig | null): void {
    if (
      config &&
      config.enabled !== false &&
      config.autoPageview !== false &&
      config.autoTrack !== false
    ) {
      console.warn(
        '[ngx-umami] withRouterTracking() is enabled while Umami also tracks page views ' +
          'automatically, so each navigation is counted twice. Set `autoPageview: false` ' +
          '(Umami v3.2+) in your Umami config.'
      );
    }
  }

  /**
   * Apply `excludeSearch` / `excludeHash`. The tracker only normalizes URLs it
   * reads from `history`, not the ones passed explicitly to `track()`.
   */
  private normalizeUrl(url: string, config: UmamiConfig | null): string {
    let result = url;
    if (config?.excludeHash) {
      const hashIndex = result.indexOf('#');
      if (hashIndex !== -1) result = result.slice(0, hashIndex);
    }
    if (config?.excludeSearch) {
      const searchIndex = result.indexOf('?');
      if (searchIndex !== -1) {
        const hashIndex = result.indexOf('#', searchIndex);
        result = result.slice(0, searchIndex) + (hashIndex !== -1 ? result.slice(hashIndex) : '');
      }
    }
    return result;
  }
}

/**
 * Enable automatic page view tracking on route changes
 *
 * Use this with provideUmami() when you want to track SPA navigation.
 *
 * Umami already tracks `history.pushState` navigations on its own, so set
 * `autoPageview: false` (Umami v3.2+) to avoid counting each navigation twice.
 * Avoid `autoTrack: false` here: in Umami v3 it disables the whole tracker,
 * including `data-umami-event` and referrer updates between routes.
 *
 * @returns Environment providers for router tracking
 *
 * @example
 * ```typescript
 * // app.config.ts
 * import { ApplicationConfig } from '@angular/core';
 * import { provideRouter } from '@angular/router';
 * import { provideUmami, withRouterTracking } from 'ngx-umami';
 *
 * export const appConfig: ApplicationConfig = {
 *   providers: [
 *     provideRouter(routes),
 *     provideUmami({
 *       websiteId: 'your-website-id',
 *       src: 'https://analytics.example.com/script.js',
 *       autoPageview: false // The router sends the page views (Umami v3.2+)
 *     }),
 *     withRouterTracking()
 *   ]
 * };
 * ```
 */
export function withRouterTracking(): EnvironmentProviders {
  return makeEnvironmentProviders([
    UmamiRouterTracker,
    provideAppInitializer(() => inject(UmamiRouterTracker).init()),
  ]);
}
