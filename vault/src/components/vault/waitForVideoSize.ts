import onMediaLoad from '@helpers/onMediaLoad';

/** Resolves once there is a reason to look at the video's size again. */
export default function waitForVideoSize(video: HTMLVideoElement): Promise<void> {
  // onMediaLoad resolves at once on loaded metadata, which does not mean there is a picture: a caller that waits again would spin
  if(video.readyState >= video.HAVE_METADATA) {
    return new Promise((resolve) => video.addEventListener('resize', () => resolve(), {once: true}));
  }

  return onMediaLoad(video);
}
