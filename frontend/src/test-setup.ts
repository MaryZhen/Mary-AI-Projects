import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);
Object.defineProperty(window, 'matchMedia', { value: () => ({
  matches: false, addListener() {}, removeListener() {},
  addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
}) });
global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
const rawComputedStyle = window.getComputedStyle.bind(window);
window.getComputedStyle = (element: Element) => rawComputedStyle(element);
