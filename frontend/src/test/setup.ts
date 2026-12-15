import '@testing-library/jest-dom';
import { Window } from 'happy-dom';

// Node 26 can expose a localStorage getter without a backing store.
if (!globalThis.localStorage) {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: new Window().localStorage,
  });
}
