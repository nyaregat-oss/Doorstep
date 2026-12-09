import { describe, expect, it } from 'vitest';
import { unwrapRelation } from './relations';

describe('unwrapRelation', () => {
  it('returns the first element when PostgREST returns an array', () => {
    expect(unwrapRelation([{ id: 'q1', amount: 2500 }])).toEqual({ id: 'q1', amount: 2500 });
    expect(unwrapRelation([])).toBeNull();
  });

  it('returns the object directly when PostgREST returns a one-to-one object', () => {
    expect(unwrapRelation({ id: 'q1', amount: 2500 })).toEqual({ id: 'q1', amount: 2500 });
    expect(unwrapRelation(null)).toBeNull();
    expect(unwrapRelation(undefined)).toBeNull();
  });
});
