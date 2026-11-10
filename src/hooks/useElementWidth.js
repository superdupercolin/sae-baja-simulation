import { useLayoutEffect, useState } from 'react';

// Content-box width of an element, updated on resize.
export function useElementWidth(ref) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

// Content-box width and height of an element, updated on resize.
export function useElementSize(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const set = (width, height) => setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    set(el.clientWidth, el.clientHeight);
    const ro = new ResizeObserver(([entry]) => set(Math.round(entry.contentRect.width), Math.round(entry.contentRect.height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}
