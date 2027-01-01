// @vitest-environment jsdom
import {expect, test} from 'vitest';
import waitForVideoSize from '@components/vault/waitForVideoSize';

function makeVideo(readyState: number) {
  const video = document.createElement('video');
  Object.defineProperty(video, 'readyState', {value: readyState});
  return video;
}

// a whole task, so that anything already resolved has run its callbacks
const settled = () => new Promise((resolve) => setTimeout(resolve));

test('a video that is ready but has no picture yet is waited for until its size changes', async() => {
  const video = makeVideo(HTMLMediaElement.HAVE_ENOUGH_DATA);
  let done = false;
  void waitForVideoSize(video).then(() => done = true);

  await settled();
  // resolving here would make the call panel update, wait again and never leave the microtask queue
  expect(done).toBe(false);

  video.dispatchEvent(new Event('resize'));
  await settled();
  expect(done).toBe(true);
});

test('a video with nothing loaded is waited for until it can play', async() => {
  const video = makeVideo(HTMLMediaElement.HAVE_NOTHING);
  let done = false;
  void waitForVideoSize(video).then(() => done = true);

  await settled();
  expect(done).toBe(false);

  video.dispatchEvent(new Event('canplay'));
  await settled();
  expect(done).toBe(true);
});
