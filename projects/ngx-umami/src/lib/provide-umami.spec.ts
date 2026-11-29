import { TestBed } from '@angular/core/testing';
import { provideUmami, provideUmamiWithFactory } from './provide-umami';
import { UMAMI_CONFIG } from './umami.token';
import { UmamiService } from './umami.service';
import { UmamiConfig } from './umami.types';
import { Injectable } from '@angular/core';

@Injectable()
class MockConfigService {
  websiteId = 'factory-website-id';
  src = 'https://factory.example.com/script.js';
  isProduction = true;
}

describe('provideUmami', () => {
  beforeEach(() => {
    document.querySelectorAll('script[data-website-id]').forEach((el) => el.remove());
  });

  afterEach(() => {
    document.querySelectorAll('script[data-website-id]').forEach((el) => el.remove());
  });

  it('should provide UMAMI_CONFIG token with the given config', () => {
    const config: UmamiConfig = {
      websiteId: 'test-id',
      src: 'https://analytics.example.com/script.js',
    };

    TestBed.configureTestingModule({
      providers: [provideUmami(config)],
    });

    const providedConfig = TestBed.inject(UMAMI_CONFIG);
    expect(providedConfig).toEqual(config);
  });

  it('should provide UmamiService', () => {
    const config: UmamiConfig = {
      websiteId: 'test-id',
      src: 'https://analytics.example.com/script.js',
    };

    TestBed.configureTestingModule({
      providers: [provideUmami(config)],
    });

    const service = TestBed.inject(UmamiService);
    expect(service).toBeTruthy();
    expect(service instanceof UmamiService).toBeTrue();
  });

  it('should instantiate UmamiService eagerly without anyone injecting it', () => {
    TestBed.configureTestingModule({
      providers: [
        provideUmami({
          websiteId: 'eager-id',
          src: 'https://analytics.example.com/script.js',
        }),
      ],
    });

    // Trigger environment injector creation without touching UmamiService directly
    TestBed.inject(UMAMI_CONFIG);

    const script = document.querySelector('script[data-website-id="eager-id"]');
    expect(script).toBeTruthy();
  });

  it('should provide config with all optional properties', () => {
    const config: UmamiConfig = {
      websiteId: 'test-id',
      src: 'https://analytics.example.com/script.js',
      enabled: false,
      autoTrack: false,
      doNotTrack: true,
      domains: ['example.com', 'www.example.com'],
      tag: 'production',
      excludeSearch: true,
      excludeHash: true,
      hostUrl: 'https://proxy.example.com',
    };

    TestBed.configureTestingModule({
      providers: [provideUmami(config)],
    });

    const providedConfig = TestBed.inject(UMAMI_CONFIG);
    expect(providedConfig).toEqual(config);
  });
});

describe('provideUmamiWithFactory', () => {
  beforeEach(() => {
    document.querySelectorAll('script[data-website-id]').forEach((el) => el.remove());
  });

  afterEach(() => {
    document.querySelectorAll('script[data-website-id]').forEach((el) => el.remove());
  });

  it('should use factory function to create config', () => {
    TestBed.configureTestingModule({
      providers: [
        MockConfigService,
        provideUmamiWithFactory(
          (configService) => {
            const cfg = configService as MockConfigService;
            return {
              websiteId: cfg.websiteId,
              src: cfg.src,
              enabled: cfg.isProduction,
            };
          },
          [MockConfigService]
        ),
      ],
    });

    const providedConfig = TestBed.inject(UMAMI_CONFIG);
    expect(providedConfig.websiteId).toBe('factory-website-id');
    expect(providedConfig.src).toBe('https://factory.example.com/script.js');
    expect(providedConfig.enabled).toBeTrue();
  });

  it('should work with factory function without dependencies', () => {
    TestBed.configureTestingModule({
      providers: [
        provideUmamiWithFactory(() => ({
          websiteId: 'no-deps-id',
          src: 'https://no-deps.example.com/script.js',
        })),
      ],
    });

    const providedConfig = TestBed.inject(UMAMI_CONFIG);
    expect(providedConfig.websiteId).toBe('no-deps-id');
  });

  it('should provide UmamiService when using factory', () => {
    TestBed.configureTestingModule({
      providers: [
        provideUmamiWithFactory(() => ({
          websiteId: 'factory-id',
          src: 'https://factory.example.com/script.js',
        })),
      ],
    });

    const service = TestBed.inject(UmamiService);
    expect(service).toBeTruthy();
  });

  describe('async factory', () => {
    const asyncConfig: UmamiConfig = {
      websiteId: 'async-id',
      src: 'https://async.example.com/script.js',
    };

    afterEach(() => {
      delete (window as { umami?: unknown }).umami;
    });

    function deferred<T>() {
      let resolve!: (value: T) => void;
      let reject!: (reason: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    const flush = () => new Promise((resolve) => setTimeout(resolve));

    it('should load the script once the factory Promise resolves', async () => {
      const config = deferred<UmamiConfig>();
      TestBed.configureTestingModule({
        providers: [provideUmamiWithFactory(() => config.promise)],
      });
      TestBed.inject(UmamiService);

      expect(document.querySelector('script[data-website-id="async-id"]')).toBeNull();

      config.resolve(asyncConfig);
      await flush();

      const script = document.querySelector<HTMLScriptElement>(
        'script[data-website-id="async-id"]'
      );
      expect(script?.src).toBe('https://async.example.com/script.js');
    });

    it('should pass deps to an async factory', async () => {
      TestBed.configureTestingModule({
        providers: [
          MockConfigService,
          provideUmamiWithFactory(
            async (configService) => {
              const cfg = configService as MockConfigService;
              return { websiteId: cfg.websiteId, src: cfg.src };
            },
            [MockConfigService]
          ),
        ],
      });
      TestBed.inject(UmamiService);
      await flush();

      expect(document.querySelector('script[data-website-id="factory-website-id"]')).toBeTruthy();
    });

    it('should queue calls made before the config resolves and flush them on load', async () => {
      const config = deferred<UmamiConfig>();
      const mockTracker = {
        track: jasmine.createSpy('track'),
        identify: jasmine.createSpy('identify'),
      };
      TestBed.configureTestingModule({
        providers: [provideUmamiWithFactory(() => config.promise)],
      });
      const service = TestBed.inject(UmamiService);

      service.trackEvent('early_event', { a: 1 });
      service.identify('user-1');

      config.resolve(asyncConfig);
      await flush();

      const script = document.querySelector<HTMLScriptElement>(
        'script[data-website-id="async-id"]'
      )!;
      (window as { umami?: unknown }).umami = mockTracker;
      script.onload!(new Event('load'));

      expect(mockTracker.track).toHaveBeenCalledWith('early_event', { a: 1 });
      expect(mockTracker.identify).toHaveBeenCalledWith('user-1');
    });

    it('should not load the script when the resolved config is disabled', async () => {
      TestBed.configureTestingModule({
        providers: [provideUmamiWithFactory(async () => ({ ...asyncConfig, enabled: false }))],
      });
      const service = TestBed.inject(UmamiService);
      service.trackEvent('dropped');
      await flush();

      expect(document.querySelector('script[data-website-id="async-id"]')).toBeNull();
      expect(service.isAvailable()).toBeFalse();
    });

    it('should log and disable tracking when the factory Promise rejects', async () => {
      spyOn(console, 'error');
      TestBed.configureTestingModule({
        providers: [provideUmamiWithFactory(() => Promise.reject(new Error('backend down')))],
      });
      const service = TestBed.inject(UmamiService);
      await flush();

      expect(console.error).toHaveBeenCalledWith(
        '[ngx-umami] Failed to resolve config, tracking disabled:',
        jasmine.any(Error)
      );
      expect(service.isAvailable()).toBeFalse();
    });

    it('should not load the script if disabled before the config resolves', async () => {
      const config = deferred<UmamiConfig>();
      TestBed.configureTestingModule({
        providers: [provideUmamiWithFactory(() => config.promise)],
      });
      const service = TestBed.inject(UmamiService);
      service.disable();
      localStorage.removeItem('umami.disabled');

      config.resolve(asyncConfig);
      await flush();

      expect(document.querySelector('script[data-website-id="async-id"]')).toBeNull();
    });

    it('should throw a clear error when injecting UMAMI_CONFIG with an async factory', () => {
      TestBed.configureTestingModule({
        providers: [provideUmamiWithFactory(async () => asyncConfig)],
      });

      expect(() => TestBed.inject(UMAMI_CONFIG)).toThrowError(/Inject UmamiService instead/);
    });
  });
});
