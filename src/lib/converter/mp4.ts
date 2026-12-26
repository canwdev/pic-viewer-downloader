import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { logger } from '@/lib/logger';

export const DEFAULT_MP4_BITRATE = 20;

function isBlobArray(frames: Blob[] | ImageBitmap[]): frames is Blob[] {
  return frames[0] instanceof Blob;
}

export async function mp4(
  frames: Blob[] | ImageBitmap[],
  delays: number[],
  bitrate = DEFAULT_MP4_BITRATE,
  signal?: AbortSignal
): Promise<Blob> {
  signal?.throwIfAborted();

  if (typeof VideoEncoder === 'undefined') {
    throw new Error('MP4 conversion is not supported by this browser.');
  }

  let ownedBitmaps: ImageBitmap[] = [];
  if (isBlobArray(frames)) {
    ownedBitmaps = await Promise.all(frames.map((frame) => createImageBitmap(frame)));
    frames = ownedBitmaps;
  }

  signal?.throwIfAborted();

  let width = frames[0].width;
  let height = frames[0].height;

  // H264 only supports even sized frames.
  if (width % 2 !== 0) width += 1;
  if (height % 2 !== 0) height += 1;

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: {
      codec: 'avc',
      width,
      height
    },
    fastStart: 'in-memory'
  });

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (error) => logger.error(error)
  });

  // https://cconcolato.github.io/media-mime-support/
  videoEncoder.configure({
    codec: 'avc1.420034',
    width,
    height,
    bitrate: bitrate * 1e6
  });

  let timestamp = 0;
  const videoFrames: VideoFrame[] = [];

  try {
    for (const [index, frame] of frames.entries()) {
      signal?.throwIfAborted();

      const delay = Math.max(Number(delays[index]) || 0, 1) * 1000;
      const videoFrame = new VideoFrame(frame, { duration: delay, timestamp });

      videoEncoder.encode(videoFrame);
      videoFrames.push(videoFrame);
      timestamp += delay;

      if (ownedBitmaps.length) frame.close();
    }

    await videoEncoder.flush();
    signal?.throwIfAborted();

    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  } finally {
    videoFrames.forEach((frame) => frame.close());
    ownedBitmaps.forEach((bitmap) => bitmap.close());
    videoEncoder.close();
  }
}
