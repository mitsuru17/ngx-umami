import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { Router, provideRouter, Routes } from '@angular/router';
import { ApplicationRef, Component } from '@angular/core';
import { provideLocationMocks } from '@angular/common/testing';
import { bootstrapApplication } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import { UmamiRouterTracker, withRouterTracking } from './umami-router-tracker';
import { UmamiService } from './umami.service';
import { UMAMI_CONFIG, UMAMI_CONFIG_SOURCE } from './umami.token';

@Component({ template: '<div>Home</div>', standalone: true })
class HomeComponent {}

@Component({ template: '<div>About</div>', standalone: true })
class AboutComponent {}

@Component({ template: '<div>Contact</div>', standalone: true })
class ContactComponent {}

const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'about', component: AboutComponent },
  { path: 'contact', component: ContactComponent },
  { path: 'redirect', redirectTo: 'about' },
];

describe('UmamiRouterTracker', () => {
  let router: Router;
  let mockUmamiService: jasmine.SpyObj<UmamiService>;

  beforeEach(async () => {
    mockUmamiService = jasmine.createSpyObj('UmamiService', ['trackPageView']);

    await TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        UmamiRouterTracker,
        { provide: UmamiService, useValue: mockUmamiService },
        {
          provide: UMAMI_CONFIG,
          useValue: {
            websiteId: 'test',
            src: 'https://test.example.com/script.js',
          },
        },
      ],
    }).compileComponents();

    router = TestBed.inject(Router);
  });

  it('should be created', () => {
    const tracker = TestBed.inject(UmamiRouterTracker);
    expect(tracker).toBeTruthy();
  });

  it('should track page view on navigation', fakeAsync(() => {
    const tracker = TestBed.inject(UmamiRouterTracker);
    tracker.init();

    router.navigate(['/about']);
    tick();

    expect(mockUmamiService.trackPageView).toHaveBeenCalledWith({ url: '/about' });
  }));

  it('should track multiple navigations', fakeAsync(() => {
    const tracker = TestBed.inject(UmamiRouterTracker);
    tracker.init();

    router.navigate(['/about']);
    tick();

    router.navigate(['/contact']);
    tick();

    expect(mockUmamiService.trackPageView).toHaveBeenCalledTimes(2);
    expect(mockUmamiService.trackPageView).toHaveBeenCalledWith({ url: '/about' });
    expect(mockUmamiService.trackPageView).toHaveBeenCalledWith({ url: '/contact' });
  }));

  it('should track urlAfterRedirects for redirected routes', fakeAsync(() => {
    const tracker = TestBed.inject(UmamiRouterTracker);
    tracker.init();

    router.navigate(['/redirect']);
    tick();

    expect(mockUmamiService.trackPageView).toHaveBeenCalledWith({ url: '/about' });
  }));
});

describe('withRouterTracking', () => {
  let mockUmamiService: jasmine.SpyObj<UmamiService>;

  beforeEach(async () => {
    mockUmamiService = jasmine.createSpyObj('UmamiService', ['trackPageView']);

    await TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        withRouterTracking(),
        { provide: UmamiService, useValue: mockUmamiService },
        {
          provide: UMAMI_CONFIG,
          useValue: {
            websiteId: 'test',
            src: 'https://test.example.com/script.js',
          },
        },
      ],
    }).compileComponents();
  });

  it('should provide UmamiRouterTracker', () => {
    const tracker = TestBed.inject(UmamiRouterTracker);
    expect(tracker).toBeTruthy();
  });

  it('should initialize router tracking via app initializer', fakeAsync(() => {
    const router = TestBed.inject(Router);

    router.navigate(['/about']);
    tick();

    expect(mockUmamiService.trackPageView).toHaveBeenCalledWith({ url: '/about' });
  }));
});

describe('UmamiRouterTracker URL normalization', () => {
  let mockUmamiService: jasmine.SpyObj<UmamiService>;

  function setup(config: { excludeSearch?: boolean; excludeHash?: boolean }) {
    mockUmamiService = jasmine.createSpyObj('UmamiService', ['trackPageView']);
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        UmamiRouterTracker,
        { provide: UmamiService, useValue: mockUmamiService },
        {
          provide: UMAMI_CONFIG,
          useValue: { websiteId: 'test', src: 'https://test.example.com/script.js', ...config },
        },
      ],
    });
    TestBed.inject(UmamiRouterTracker).init();
    return TestBed.inject(Router);
  }

  it('should keep search and hash by default', fakeAsync(() => {
    const router = setup({});
    router.navigateByUrl('/about?ref=x#top');
    tick();

    expect(mockUmamiService.trackPageView).toHaveBeenCalledWith({ url: '/about?ref=x#top' });
  }));

  it('should strip the query string when excludeSearch is set', fakeAsync(() => {
    const router = setup({ excludeSearch: true });
    router.navigateByUrl('/about?ref=x#top');
    tick();

    expect(mockUmamiService.trackPageView).toHaveBeenCalledWith({ url: '/about#top' });
  }));

  it('should strip the hash when excludeHash is set', fakeAsync(() => {
    const router = setup({ excludeHash: true });
    router.navigateByUrl('/about?ref=x#top');
    tick();

    expect(mockUmamiService.trackPageView).toHaveBeenCalledWith({ url: '/about?ref=x' });
  }));

  it('should strip both when excludeSearch and excludeHash are set', fakeAsync(() => {
    const router = setup({ excludeSearch: true, excludeHash: true });
    router.navigateByUrl('/about?ref=x#top');
    tick();

    expect(mockUmamiService.trackPageView).toHaveBeenCalledWith({ url: '/about' });
  }));
});

describe('UmamiRouterTracker with an async config', () => {
  it('should wait for the config and apply excludeSearch to early navigations', async () => {
    const mockUmamiService = jasmine.createSpyObj<UmamiService>('UmamiService', ['trackPageView']);
    let resolveConfig!: (config: {
      websiteId: string;
      src: string;
      excludeSearch: boolean;
    }) => void;
    const configPromise = new Promise<{ websiteId: string; src: string; excludeSearch: boolean }>(
      (resolve) => (resolveConfig = resolve)
    );

    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        UmamiRouterTracker,
        { provide: UmamiService, useValue: mockUmamiService },
        { provide: UMAMI_CONFIG_SOURCE, useValue: configPromise },
      ],
    });
    TestBed.inject(UmamiRouterTracker).init();
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/about?ref=x');
    await router.navigateByUrl('/contact?ref=y');
    expect(mockUmamiService.trackPageView).not.toHaveBeenCalled();

    resolveConfig({
      websiteId: 'test',
      src: 'https://test.example.com/script.js',
      excludeSearch: true,
    });
    await new Promise((resolve) => setTimeout(resolve));

    expect(mockUmamiService.trackPageView.calls.allArgs()).toEqual([
      [{ url: '/about' }],
      [{ url: '/contact' }],
    ]);
  });
});

describe('UmamiRouterTracker double counting warning', () => {
  function setup(config: object | Promise<object>) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        UmamiRouterTracker,
        {
          provide: UmamiService,
          useValue: jasmine.createSpyObj('UmamiService', ['trackPageView']),
        },
        {
          provide: UMAMI_CONFIG_SOURCE,
          useValue:
            config instanceof Promise
              ? config
              : { websiteId: 'test', src: 'https://test.example.com/script.js', ...config },
        },
      ],
    });
    TestBed.inject(UmamiRouterTracker).init();
  }

  it('should warn when Umami also sends automatic page views', () => {
    const warn = spyOn(console, 'warn');
    setup({});

    expect(warn).toHaveBeenCalledWith(jasmine.stringContaining('counted twice'));
  });

  [{ autoPageview: false }, { autoTrack: false }, { enabled: false }].forEach((config) => {
    it(`should not warn with ${JSON.stringify(config)}`, () => {
      const warn = spyOn(console, 'warn');
      setup(config);

      expect(warn).not.toHaveBeenCalled();
    });
  });

  it('should warn once an async config resolves', async () => {
    const warn = spyOn(console, 'warn');
    setup(Promise.resolve({ websiteId: 'test', src: 'https://test.example.com/script.js' }));
    expect(warn).not.toHaveBeenCalled();

    await new Promise((resolve) => setTimeout(resolve));

    expect(warn).toHaveBeenCalledWith(jasmine.stringContaining('counted twice'));
  });
});

@Component({
  selector: 'umami-test-root',
  template: '<router-outlet />',
  imports: [RouterOutlet],
})
class RootComponent {}

describe('withRouterTracking() initial navigation', () => {
  let host: HTMLElement;
  let appRef: ApplicationRef | undefined;

  beforeEach(() => {
    host = document.createElement('umami-test-root');
    document.body.appendChild(host);
  });

  afterEach(() => {
    appRef?.destroy();
    host.remove();
  });

  it('should track the initial route of a bootstrapped app', async () => {
    const umami = jasmine.createSpyObj<UmamiService>('UmamiService', ['trackPageView']);

    appRef = await bootstrapApplication(RootComponent, {
      providers: [
        provideRouter(routes),
        provideLocationMocks(),
        { provide: UmamiService, useValue: umami },
        {
          provide: UMAMI_CONFIG,
          useValue: {
            websiteId: 'test',
            src: 'https://test.example.com/script.js',
            autoPageview: false,
          },
        },
        withRouterTracking(),
      ],
    });
    await appRef.whenStable();

    expect(umami.trackPageView).toHaveBeenCalledWith({ url: '/' });
  });
});
