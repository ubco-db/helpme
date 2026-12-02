import type { Dispatch, SetStateAction } from 'react';
import { useEffect, useRef, useState } from 'react';

/**
 * A `useState`-like hook backed by `window.localStorage`.
 *
 * The persisted value is read in an effect (after mount), never during the first
 * render. `localStorage` is unavailable on the server, so reading it while
 * rendering makes the server HTML and the client's hydration render disagree,
 * which React surfaces as a hydration error. Returning `initialValue` on the
 * first render keeps both in sync; the stored value arrives in a later render.
 *
 * Unlike the previous implementation, the value also follows `key` changes
 * (falling back to `initialValue` when the new key has nothing stored).
 */
export function useLocalStorage<T>(
  key: string,
  initialValue: T | null,
): [
  T | null,
  Dispatch<SetStateAction<T | null>>,
  Dispatch<SetStateAction<void>>,
] {
  const [storedValue, setStoredValue] = useState<T | null>(initialValue);

  // Keep the fallback in a ref so the read effect can stay keyed on `key` only.
  // Depending on `initialValue` directly would re-run the effect forever for
  // callers that pass an inline object/array as the fallback.
  const initialValueRef = useRef(initialValue);
  useEffect(() => {
    initialValueRef.current = initialValue;
  }, [initialValue]);

  useEffect(() => {
    try {
      const item = window?.localStorage
        ? window.localStorage.getItem(key)
        : null;
      setStoredValue(
        item !== null ? JSON.parse(item) : initialValueRef.current,
      );
    } catch (error) {
      console.error(error);
      setStoredValue(initialValueRef.current);
    }
  }, [key]);

  const setValue: Dispatch<SetStateAction<T | null>> = (value) => {
    try {
      const valueToStore =
        value instanceof Function ? value(storedValue) : value;
      setStoredValue(valueToStore);
      window.localStorage.setItem(key, JSON.stringify(valueToStore));
    } catch (error) {
      console.error(error);
    }
  };

  const removeValue = () => {
    try {
      setStoredValue(null);
      window.localStorage.removeItem(key);
    } catch (error) {
      console.error(error);
    }
  };

  return [storedValue, setValue, removeValue];
}
