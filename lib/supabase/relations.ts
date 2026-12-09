/**
 * PostgREST returns embedded to-many relations as arrays and unique/to-one relations
 * as single objects or null. Normalizes either shape safely to a single record.
 */
export type EmbeddedRelation<T> = T[] | T | null | undefined;

export function unwrapRelation<T>(value: EmbeddedRelation<T>): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
