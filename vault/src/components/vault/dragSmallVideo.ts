export type VideoCorner = {top: boolean, start: boolean};

// a press that moves less than this stays a click, which swaps the videos
const DRAG_THRESHOLD = 5;

export function nearestCorner(box: DOMRect, bounds: DOMRect, isRTL: boolean): VideoCorner {
  const isLeft = box.left + box.width / 2 < bounds.left + bounds.width / 2;
  return {
    top: box.top + box.height / 2 < bounds.top + bounds.height / 2,
    start: isLeft !== isRTL
  };
}

/** Drags `container` while it has the `small` class. `onDrop` gets the box it was let go at. */
export default function attachSmallVideoDrag(
  container: HTMLElement,
  bounds: HTMLElement,
  onDrop: (corner: VideoCorner) => void,
  isRTL: () => boolean = () => false
) {
  let dragged = false;

  container.addEventListener('pointerdown', (e) => {
    dragged = false;
    if(e.button || !container.classList.contains('small')) {
      return;
    }

    const win = container.ownerDocument.defaultView!;
    const {clientX: startX, clientY: startY} = e;

    const onMove = (e: PointerEvent) => {
      const x = e.clientX - startX, y = e.clientY - startY;
      if(!dragged && Math.hypot(x, y) < DRAG_THRESHOLD) {
        return;
      }

      dragged = true;
      container.classList.add('is-dragging');
      container.style.transform = `translate(${x}px, ${y}px)`;
    };

    const onEnd = () => {
      win.removeEventListener('pointermove', onMove);
      win.removeEventListener('pointerup', onEnd);
      win.removeEventListener('pointercancel', onEnd);
      if(!dragged) {
        return;
      }

      const corner = nearestCorner(container.getBoundingClientRect(), bounds.getBoundingClientRect(), isRTL());
      container.classList.remove('is-dragging');
      container.style.transform = '';
      onDrop(corner);
    };

    win.addEventListener('pointermove', onMove);
    win.addEventListener('pointerup', onEnd);
    win.addEventListener('pointercancel', onEnd);
  });

  // the click that ends a drag must neither swap the videos nor toggle the controls
  container.addEventListener('click', (e) => {
    if(dragged) {
      dragged = false;
      e.stopImmediatePropagation();
    }
  }, true);
}
