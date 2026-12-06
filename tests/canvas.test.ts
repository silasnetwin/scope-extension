import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cropScreenshot,
  flattenToJpeg,
  maskScreenshot,
  resizeImage,
} from '@/capture/canvas-render';
import { stitchFrames } from '@/capture/image-stitcher';

interface FakeContext {
  drawImage: ReturnType<typeof vi.fn>;
  fillRect: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
  restore: ReturnType<typeof vi.fn>;
  beginPath: ReturnType<typeof vi.fn>;
  moveTo: ReturnType<typeof vi.fn>;
  lineTo: ReturnType<typeof vi.fn>;
  closePath: ReturnType<typeof vi.fn>;
  clip: ReturnType<typeof vi.fn>;
  fill: ReturnType<typeof vi.fn>;
  fillStyle: string;
  imageSmoothingQuality: string;
}

let canvas: { width: number; height: number; getContext: () => FakeContext; toBlob: (...args: unknown[]) => void };
let ctx: FakeContext;
let toBlobArgs: unknown[] = [];
let originalCreateElement: typeof document.createElement;
let bitmap: { width: number; height: number; close: ReturnType<typeof vi.fn> };

function setupCanvas() {
  ctx = {
    drawImage: vi.fn(),
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    fillStyle: '',
    imageSmoothingQuality: 'low',
  };
  canvas = {
    width: 300,
    height: 150,
    getContext: () => ctx,
    toBlob: (...args: unknown[]) => {
      toBlobArgs = args;
      const callback = args[0] as (blob: Blob) => void;
      const type = (args[1] as string | undefined) ?? 'image/png';
      callback(new Blob(['encoded'], { type }));
    },
  };
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string, options?: unknown) =>
    tag === 'canvas'
      ? (canvas as unknown as HTMLElement)
      : originalCreateElement(tag, options as never)) as typeof document.createElement);
  bitmap = { width: 200, height: 100, close: vi.fn() };
  vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
}

beforeEach(() => {
  originalCreateElement = document.createElement.bind(document);
  toBlobArgs = [];
  setupCanvas();
});

describe('canvas image processing', () => {
  it('crops a screenshot to the requested pixel rectangle', async () => {
    const out = await cropScreenshot(new Blob(['src']), { x: 10, y: 5, width: 20, height: 10 });
    expect(canvas.width).toBe(20);
    expect(canvas.height).toBe(10);
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 10, 5, 20, 10, 0, 0, 20, 10);
    expect(out.type).toBe('image/png');
  });

  it('clamps a crop that extends past the image', async () => {
    await cropScreenshot(new Blob(['src']), { x: 190, y: 90, width: 100, height: 100 });
    expect(canvas.width).toBe(100);
    expect(canvas.height).toBe(100);
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 100, 0, 100, 100, 0, 0, 100, 100);
  });

  it('masks a freehand selection and keeps transparency', async () => {
    const points = [
      { x: 10, y: 10 },
      { x: 100, y: 10 },
      { x: 50, y: 80 },
    ];
    const out = await maskScreenshot(new Blob(['src']), {
      points,
      imageSize: { width: 200, height: 100 },
    });
    expect(canvas.width).toBe(200);
    expect(canvas.height).toBe(100);
    expect(ctx.clip).toHaveBeenCalled();
    expect(ctx.closePath).toHaveBeenCalled();
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
    expect(out.type).toBe('image/png');
    expect(toBlobArgs[1]).toBe('image/png');
  });

  it('scales freehand points from CSS pixels to device pixels', async () => {
    await maskScreenshot(new Blob(['src']), {
      points: [
        { x: 10, y: 10 },
        { x: 50, y: 10 },
        { x: 30, y: 40 },
      ],
      imageSize: { width: 100, height: 50 },
    });
    expect(ctx.moveTo).toHaveBeenNthCalledWith(1, 20, 20);
    expect(ctx.lineTo).toHaveBeenNthCalledWith(1, 100, 20);
    expect(ctx.lineTo).toHaveBeenNthCalledWith(2, 60, 80);
  });

  it('flattens transparent areas onto a background for JPEG', async () => {
    const out = await flattenToJpeg(new Blob(['src']), '#123456', 0.75);
    expect(ctx.fillStyle).toBe('#123456');
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 200, 100);
    expect(toBlobArgs[1]).toBe('image/jpeg');
    expect(toBlobArgs[2]).toBe(0.75);
    expect(out.type).toBe('image/jpeg');
  });

  it('resizes large images while preserving aspect ratio', async () => {
    await resizeImage(new Blob(['src']), 100);
    expect(canvas.width).toBe(100);
    expect(canvas.height).toBe(50);
  });

  it('composes overlapping viewport frames into one canvas', async () => {
    bitmap = { width: 100, height: 80, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn(async () => bitmap));
    const frames = [
      { blob: new Blob(['a']), scrollY: 0, viewportHeight: 80, dpr: 1 },
      { blob: new Blob(['b']), scrollY: 40, viewportHeight: 80, dpr: 1 },
    ];
    const result = await stitchFrames(frames, {
      pageWidth: 100,
      pageHeight: 120,
      dpr: 1,
    });
    expect(result.width).toBe(100);
    expect(result.height).toBe(120);
    expect(ctx.drawImage).toHaveBeenCalledTimes(2);
    expect(ctx.drawImage).toHaveBeenNthCalledWith(1, bitmap, 0, 0, 100, 80, 0, 0, 100, 80);
    expect(ctx.drawImage).toHaveBeenNthCalledWith(2, bitmap, 0, 40, 100, 40, 0, 80, 100, 40);
    expect(result.blob.type).toBe('image/png');
  });
});
