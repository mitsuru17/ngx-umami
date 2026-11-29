import { InjectionToken } from '@angular/core';
import { UmamiConfig } from './umami.types';

/**
 * Injection token for Umami configuration
 *
 * When `provideUmamiWithFactory()` is given a factory that returns a Promise,
 * the configuration is not available synchronously and injecting this token
 * throws. Inject `UmamiService` instead.
 */
export const UMAMI_CONFIG = new InjectionToken<UmamiConfig>('UMAMI_CONFIG');

/**
 * Internal: the raw configuration source, either the config itself or a
 * Promise of it (async factories). Falls back to `UMAMI_CONFIG` when absent.
 */
export const UMAMI_CONFIG_SOURCE = new InjectionToken<UmamiConfig | Promise<UmamiConfig>>(
  'UMAMI_CONFIG_SOURCE'
);

/**
 * Internal: true when `value` is a thenable
 */
export function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return typeof (value as PromiseLike<T> | null)?.then === 'function';
}
