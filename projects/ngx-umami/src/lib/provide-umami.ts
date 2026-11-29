import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
  ProviderToken,
} from '@angular/core';
import { UMAMI_CONFIG, UMAMI_CONFIG_SOURCE, isPromiseLike } from './umami.token';
import { UmamiConfig } from './umami.types';
import { UmamiService } from './umami.service';

/**
 * Provide Umami Analytics configuration for standalone Angular applications
 *
 * @param config Umami configuration options
 * @returns Environment providers for Umami
 *
 * @example
 * ```typescript
 * // app.config.ts
 * import { ApplicationConfig } from '@angular/core';
 * import { provideUmami } from 'ngx-umami';
 *
 * export const appConfig: ApplicationConfig = {
 *   providers: [
 *     provideUmami({
 *       websiteId: 'your-website-id',
 *       src: 'https://analytics.example.com/script.js'
 *     })
 *   ]
 * };
 * ```
 *
 * @example
 * ```typescript
 * // With all options
 * provideUmami({
 *   websiteId: 'your-website-id',
 *   src: 'https://analytics.example.com/script.js',
 *   enabled: environment.production,
 *   autoTrack: true,
 *   doNotTrack: true,
 *   domains: ['example.com', 'www.example.com'],
 *   tag: 'production'
 * })
 * ```
 */
export function provideUmami(config: UmamiConfig): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: UMAMI_CONFIG,
      useValue: config,
    },
    UmamiService,
    // Instantiate eagerly so the script loads even if nothing injects the service
    provideEnvironmentInitializer(() => inject(UmamiService)),
  ]);
}

/**
 * Configure Umami with a factory function
 * Useful when configuration depends on other services
 *
 * The factory may return the config or a Promise of it (e.g. when the config
 * is loaded from a backend). With a Promise, app bootstrap is not blocked:
 * tracking calls made before it resolves are queued and sent once the script
 * loads, or dropped if tracking ends up disabled or the Promise rejects.
 * Note that `UMAMI_CONFIG` cannot be injected when the factory is async.
 *
 * @param configFactory Factory function that returns UmamiConfig or a Promise of it
 * @param deps Dependencies to inject into the factory
 * @returns Environment providers for Umami
 *
 * @example
 * ```typescript
 * // app.config.ts
 * import { provideUmamiWithFactory } from 'ngx-umami';
 * import { ConfigService } from './config.service';
 *
 * export const appConfig: ApplicationConfig = {
 *   providers: [
 *     provideUmamiWithFactory(
 *       (configService) => ({
 *         websiteId: configService.umamiWebsiteId,
 *         src: configService.umamiSrc,
 *         enabled: configService.isProduction
 *       }),
 *       [ConfigService]
 *     )
 *   ]
 * };
 * ```
 *
 * The factory parameters are inferred from `deps`, so they don't need type
 * annotations.
 *
 * @example
 * ```typescript
 * // Async factory
 * provideUmamiWithFactory(
 *   async (envService) => {
 *     const env = await envService.whenFullEnv();
 *     return {
 *       websiteId: env.umami.id,
 *       src: env.umami.src,
 *       enabled: typeof navigator !== 'undefined' && !navigator.webdriver
 *     };
 *   },
 *   [EnvironmentService]
 * )
 * ```
 */
export function provideUmamiWithFactory<T extends unknown[] = []>(
  configFactory: (...deps: T) => UmamiConfig | Promise<UmamiConfig>,
  deps?: [...{ [K in keyof T]: ProviderToken<T[K]> }]
): EnvironmentProviders;
/**
 * Untyped fallback, e.g. for `deps` that use DI flags such as
 * `[new Optional(), SomeService]`
 */
export function provideUmamiWithFactory(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  configFactory: (...deps: any[]) => UmamiConfig | Promise<UmamiConfig>,
  deps?: unknown[]
): EnvironmentProviders;
export function provideUmamiWithFactory(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  configFactory: (...deps: any[]) => UmamiConfig | Promise<UmamiConfig>,
  deps: unknown[] = []
): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: UMAMI_CONFIG_SOURCE,
      useFactory: configFactory,
      deps,
    },
    {
      provide: UMAMI_CONFIG,
      useFactory: () => {
        const source = inject(UMAMI_CONFIG_SOURCE);
        if (isPromiseLike(source)) {
          throw new Error(
            '[ngx-umami] UMAMI_CONFIG is not available when provideUmamiWithFactory() ' +
              'returns a Promise. Inject UmamiService instead.'
          );
        }
        return source;
      },
    },
    UmamiService,
    // Instantiate eagerly so the script loads even if nothing injects the service
    provideEnvironmentInitializer(() => inject(UmamiService)),
  ]);
}
