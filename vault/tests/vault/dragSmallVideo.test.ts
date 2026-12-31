// @vitest-environment jsdom
import attachSmallVideoDrag, {nearestCorner, VideoCorner} from '@components/vault/dragSmallVideo';

const rect = (left: number, top: number, width: number, height: number) =>
  ({left, top, width, height, right: left + width, bottom: top + height}) as DOMRect;

const pointer = (target: EventTarget, type: string, clientX: number, clientY: number, button = 0) =>
  target.dispatchEvent(new MouseEvent(type, {bubbles: true, clientX, clientY, button}));

describe('nearestCorner', () => {
  const bounds = rect(100, 100, 400, 600);

  test('picks the corner of the half the box is in', () => {
    expect(nearestCorner(rect(110, 110, 100, 100), bounds, false)).toEqual({top: true, start: true});
    expect(nearestCorner(rect(380, 560, 100, 100), bounds, false)).toEqual({top: false, start: false});
  });

  test('start is the right side in RTL', () => {
    expect(nearestCorner(rect(110, 560, 100, 100), bounds, true)).toEqual({top: false, start: false});
  });
});

describe('attachSmallVideoDrag', () => {
  let bounds: HTMLElement, container: HTMLElement, video: HTMLElement;
  let onDrop = vi.fn<(corner: VideoCorner) => void>(), onClick = vi.fn<(e: MouseEvent) => void>();

  beforeEach(() => {
    bounds = document.createElement('div');
    container = document.createElement('div');
    container.classList.add('small');
    video = document.createElement('div');
    container.append(video);
    bounds.append(container);
    document.body.replaceChildren(bounds);

    bounds.getBoundingClientRect = () => rect(0, 0, 400, 600);
    container.getBoundingClientRect = () => rect(280, 400, 100, 100);

    onDrop = vi.fn<(corner: VideoCorner) => void>();
    onClick = vi.fn<(e: MouseEvent) => void>();
    container.addEventListener('click', onClick);
    attachSmallVideoDrag(container, bounds, onDrop);
  });

  test('a drag follows the pointer, reports the corner and is not a click', () => {
    pointer(video, 'pointerdown', 330, 450);
    pointer(video, 'pointermove', 100, 120);
    expect(container.style.transform).toBe('translate(-230px, -330px)');

    container.getBoundingClientRect = () => rect(50, 70, 100, 100);
    pointer(video, 'pointerup', 100, 120);
    video.click();

    expect(onDrop).toHaveBeenCalledWith({top: true, start: true});
    expect(container.style.transform).toBe('');
    expect(onClick).not.toHaveBeenCalled();
  });

  test('a press that barely moves stays a click', () => {
    pointer(video, 'pointerdown', 330, 450);
    pointer(video, 'pointermove', 332, 451);
    pointer(video, 'pointerup', 332, 451);
    video.click();

    expect(onDrop).not.toHaveBeenCalled();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('the big video and other mouse buttons do not drag', () => {
    pointer(video, 'pointerdown', 330, 450, 2);
    pointer(video, 'pointermove', 100, 120);
    pointer(video, 'pointerup', 100, 120, 2);

    container.classList.remove('small');
    pointer(video, 'pointerdown', 330, 450);
    pointer(video, 'pointermove', 100, 120);
    pointer(video, 'pointerup', 100, 120);

    expect(container.style.transform).toBe('');
    expect(onDrop).not.toHaveBeenCalled();
  });
});
