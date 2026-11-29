import { validateEvent, validateTag } from './umami-validation';

describe('validateEvent', () => {
  it('should accept a valid event', () => {
    expect(validateEvent('signup', { plan: 'pro', price: 9.99, tags: ['a'], meta: null })).toEqual(
      []
    );
  });

  it('should warn when the event name is longer than 50 characters', () => {
    const warnings = validateEvent('x'.repeat(51));
    expect(warnings.length).toBe(1);
    expect(warnings[0]).toContain('longer than 50 characters');
  });

  ['=cmd', '+1', '-x', '@a', '\tx', '\rx'].forEach((name) => {
    it(`should warn when the event name starts with ${JSON.stringify(name[0])}`, () => {
      expect(validateEvent(name)[0]).toContain('will be rejected by Umami');
    });
  });

  it('should warn about strings longer than 500 characters, with their path', () => {
    const warnings = validateEvent('e', { user: { bio: 'x'.repeat(501) } });
    expect(warnings).toEqual([jasmine.stringContaining('"user.bio" is longer than 500')]);
  });

  it('should warn about arrays longer than 500 characters once stringified', () => {
    const warnings = validateEvent('e', { list: Array(200).fill('abc') });
    expect(warnings[0]).toContain('"list" is longer than 500 characters once stringified');
  });

  it('should count nested properties and arrays as one each', () => {
    const data: Record<string, unknown> = { list: [1, 2, 3] };
    for (let i = 0; i < 49; i++) data[`k${i}`] = i;
    expect(validateEvent('e', data as never)).toEqual([]);

    const nested = { ...data, extra: { a: 1 } };
    expect(validateEvent('e', nested as never)[0]).toContain('51 properties');
  });

  it('should warn about numbers too large in absolute value', () => {
    expect(validateEvent('e', { big: -1e15 })[0]).toContain('"big" must be lower than');
  });

  it('should warn about data nested deeper than 32 levels', () => {
    let data: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < 33; i++) data = { n: data };
    expect(validateEvent('e', data as never)[0]).toContain('nested deeper than 32 levels');
  });

  it('should prefix warnings with the library and event name', () => {
    expect(validateEvent('-bad')[0]).toMatch(/^\[ngx-umami\] Event "-bad": /);
  });
});

describe('validateTag', () => {
  it('should accept a missing or valid tag', () => {
    expect(validateTag(undefined)).toBeNull();
    expect(validateTag('production')).toBeNull();
  });

  it('should warn about a tag with a forbidden prefix', () => {
    expect(validateTag('=prod')).toContain('will be rejected by Umami');
  });
});
