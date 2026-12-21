import { type ReactNode, useLayoutEffect, useRef } from "react";

/** Column of each item: the shortest one so far, leftmost on ties. Keeps reading order top-down. */
export function masonryPlacement(heights: number[], columns: number, gap: number) {
  const tops = new Array<number>(Math.max(1, columns)).fill(0);
  const placed = heights.map((height) => {
    const column = tops.indexOf(Math.min(...tops));
    const top = tops[column]!;
    tops[column] = top + height + gap;
    return { column, top };
  });
  return { placed, height: heights.length ? Math.max(...tops) - gap : 0 };
}

/**
 * Gallery that packs cards upward into balanced columns, so a tall card never
 * leaves an empty gap under its neighbours. DOM order (and tab order) is kept.
 */
export function MasonryGallery({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    let frame = 0;
    const layout = () => {
      frame = 0;
      const style = getComputedStyle(root);
      const gap = Number.parseFloat(style.getPropertyValue("--masonry-gap")) || 14;
      const min = Number.parseFloat(style.getPropertyValue("--masonry-min")) || 248;
      const left = Number.parseFloat(style.paddingLeft) || 0;
      const top = Number.parseFloat(style.paddingTop) || 0;
      const bottom = Number.parseFloat(style.paddingBottom) || 0;
      const width = root.clientWidth - left - (Number.parseFloat(style.paddingRight) || 0);
      const columns = Math.max(1, Math.floor((width + gap) / (min + gap)));
      const columnWidth = (width - gap * (columns - 1)) / columns;
      root.style.setProperty("--masonry-column", `${columnWidth}px`);
      const items = Array.from(root.children) as HTMLElement[];
      const { placed, height } = masonryPlacement(items.map((item) => item.offsetHeight), columns, gap);
      items.forEach((item, index) => {
        const spot = placed[index]!;
        item.style.transform = `translate(${left + spot.column * (columnWidth + gap)}px, ${top + spot.top}px)`;
      });
      root.style.height = `${top + height + bottom}px`;
      root.dataset.ready = "true";
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(layout);
    };
    layout();
    let lastWidth = root.clientWidth;
    const observer = new ResizeObserver((entries) => {
      // The container's own height changes on every layout; only its width matters.
      if (entries.some((entry) => entry.target !== root) || root.clientWidth !== lastWidth) {
        lastWidth = root.clientWidth;
        schedule();
      }
    });
    observer.observe(root);
    for (const item of Array.from(root.children)) observer.observe(item);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  });
  return <div ref={ref} className={`${className} masonry-gallery`}>{children}</div>;
}
