import { UmamiEventData, UmamiEventDataValue } from './umami.types';

/**
 * Limits enforced by the Umami collect API (v3.5). Umami truncates or rejects
 * values beyond them, so these checks only produce development warnings.
 */
export const UMAMI_LIMITS = {
  eventNameLength: 50,
  stringLength: 500,
  properties: 50,
  depth: 32,
  absNumber: 1e15,
} as const;

/** Umami v3.5 rejects names and tags with these prefixes (CSV injection guard) */
const FORBIDDEN_PREFIX = /^[=+\-@\t\r]/;

/**
 * Internal: returns a warning for each Umami limit the event exceeds
 */
export function validateEvent(eventName: string, eventData?: UmamiEventData): string[] {
  const warnings: string[] = [];

  if (eventName.length > UMAMI_LIMITS.eventNameLength) {
    warnings.push(
      `Event name "${eventName}" is longer than ${UMAMI_LIMITS.eventNameLength} characters and will be truncated.`
    );
  }
  if (FORBIDDEN_PREFIX.test(eventName)) {
    warnings.push(
      `Event name "${eventName}" starts with =, +, -, @, tab or CR and will be rejected by Umami.`
    );
  }

  if (eventData) {
    let properties = 0;
    const walk = (value: UmamiEventDataValue, path: string, depth: number): void => {
      if (depth > UMAMI_LIMITS.depth) {
        warnings.push(`"${path}" is nested deeper than ${UMAMI_LIMITS.depth} levels.`);
        return;
      }
      if (Array.isArray(value)) {
        // Umami stores arrays as one stringified property
        properties++;
        if (JSON.stringify(value).length > UMAMI_LIMITS.stringLength) {
          warnings.push(
            `"${path}" is longer than ${UMAMI_LIMITS.stringLength} characters once stringified and will be truncated.`
          );
        }
      } else if (value !== null && typeof value === 'object') {
        for (const [key, child] of Object.entries(value)) {
          walk(child, path ? `${path}.${key}` : key, depth + 1);
        }
      } else {
        properties++;
        if (typeof value === 'string' && value.length > UMAMI_LIMITS.stringLength) {
          warnings.push(
            `"${path}" is longer than ${UMAMI_LIMITS.stringLength} characters and will be truncated.`
          );
        }
        if (typeof value === 'number' && Math.abs(value) >= UMAMI_LIMITS.absNumber) {
          warnings.push(
            `"${path}" must be lower than ${UMAMI_LIMITS.absNumber} in absolute value.`
          );
        }
      }
    };
    walk(eventData, '', 0);

    if (properties > UMAMI_LIMITS.properties) {
      warnings.push(
        `Event data has ${properties} properties (nested ones included); Umami keeps at most ${UMAMI_LIMITS.properties}.`
      );
    }
  }

  return warnings.map((warning) => `[ngx-umami] Event "${eventName}": ${warning}`);
}

/**
 * Internal: returns a warning if the configured tag would be rejected
 */
export function validateTag(tag: string | undefined): string | null {
  return tag && FORBIDDEN_PREFIX.test(tag)
    ? `[ngx-umami] Tag "${tag}" starts with =, +, -, @, tab or CR and will be rejected by Umami.`
    : null;
}
