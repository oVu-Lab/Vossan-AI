import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Pure validator that resolves a raw URL query value against an allowed list.
 */
export function resolveSyncedParamValue<T extends string>(
  raw: string | null,
  allowedValues: readonly T[] | null,
  defaultValue: T,
): T {
  if (!raw) return defaultValue;
  if (!allowedValues || allowedValues.length === 0) return raw as T;
  return (allowedValues as readonly string[]).includes(raw) ? (raw as T) : defaultValue;
}

/**
 * Syncs a discrete UI tab/filter/view state with a URL query parameter
 * (`useSearchParams`) so reloads, deep links, and Back/Forward preserve view state.
 */
export function useSyncedQueryParam<T extends string>(
  paramKey: string,
  allowedValues: readonly T[] | null,
  defaultValue: T,
): [T, (next: T) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const value = resolveSyncedParamValue(searchParams.get(paramKey), allowedValues, defaultValue);

  const setValue = useCallback(
    (next: T) => {
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          if (next === defaultValue) {
            updated.delete(paramKey);
          } else {
            updated.set(paramKey, next);
          }
          return updated;
        },
        { replace: true },
      );
    },
    [defaultValue, paramKey, setSearchParams],
  );

  return [value, setValue];
}
