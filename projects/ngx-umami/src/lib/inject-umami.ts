import { assertInInjectionContext, inject } from '@angular/core';
import { UmamiService } from './umami.service';

/**
 * Convenience function to inject UmamiService
 *
 * Must be called in an injection context: a constructor, a field
 * initializer, or inside `runInInjectionContext()`.
 *
 * @returns UmamiService instance
 *
 * @example
 * ```typescript
 * import { injectUmami } from 'ngx-umami';
 *
 * @Component({...})
 * export class MyComponent {
 *   private umami = injectUmami();
 *
 *   trackPurchase() {
 *     this.umami.trackEvent('purchase', { amount: 99.99 });
 *   }
 * }
 * ```
 */
export function injectUmami(): UmamiService {
  assertInInjectionContext(injectUmami);
  return inject(UmamiService);
}
