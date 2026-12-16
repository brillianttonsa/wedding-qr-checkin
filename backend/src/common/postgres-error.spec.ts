import {
  getPostgresErrorCode,
  isPostgresUniqueViolation,
} from './postgres-error';

describe('PostgreSQL error helpers', () => {
  it('finds a driver error code wrapped by Drizzle', () => {
    const error = new Error('Failed query', {
      cause: new Error('driver error', { cause: { code: '23505' } }),
    });

    expect(getPostgresErrorCode(error)).toBe('23505');
    expect(isPostgresUniqueViolation(error)).toBe(true);
    expect(isPostgresUniqueViolation(new Error('unrelated'))).toBe(false);
  });
});
