/**
 * Recursively removes all `undefined` property values (and `undefined` array elements)
 * so payloads sent to Firestore `setDoc` / `updateDoc` never fail with
 * "Unsupported field value: undefined".
 */
export function stripUndefinedForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedForFirestore(item)) as unknown as T;
  }

  if (typeof value === 'object') {
    if (value instanceof Date) {
      return value;
    }

    const proto = Object.getPrototypeOf(value);
    // Leave non-plain objects (e.g., Firestore Timestamp, GeoPoint, FieldValue) intact
    if (proto !== Object.prototype && proto !== null) {
      return value;
    }

    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        cleaned[key] = stripUndefinedForFirestore(val);
      }
    }
    return cleaned as T;
  }

  return value;
}
