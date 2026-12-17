/// <reference types="jest" />
import { compressVisionImage, MAX_VISION_DIMENSION, TARGET_VISION_UPLOAD_BYTES } from '@/services/visionService';
import { SelectedVisionImage } from '@/types';

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  manipulateAsync: jest.fn(async (_uri: string, _actions: unknown[], options: { compress: number }) => ({
    uri: 'file:///compressed_vision.jpg',
    width: 960,
    height: 1280,
    base64: 'A'.repeat(options.compress > 0.6 ? 1_400_000 : 400_000),
  })),
}));

describe('Vision Image Compression', () => {
  it('resizes and compresses large 3060x4080 camera images below 900 KB without mutating original', async () => {
    const original: SelectedVisionImage = {
      uri: 'file:///camera_3060x4080.jpg',
      width: 3060,
      height: 4080,
      mimeType: 'image/jpeg',
      fileName: 'camera_large.jpg',
      base64: 'B'.repeat(2_000_000),
      source: 'camera',
    };

    const compressed = await compressVisionImage(original);

    expect(compressed.uri).toBe('file:///compressed_vision.jpg');
    expect(compressed.width).toBeLessThanOrEqual(MAX_VISION_DIMENSION);
    expect(compressed.height).toBeLessThanOrEqual(MAX_VISION_DIMENSION);
    expect(Math.floor(((compressed.base64?.length ?? 0) * 3) / 4)).toBeLessThanOrEqual(
      TARGET_VISION_UPLOAD_BYTES
    );
    // Original preview object remains untouched
    expect(original.uri).toBe('file:///camera_3060x4080.jpg');
    expect(original.width).toBe(3060);
    expect(original.height).toBe(4080);
  });
});
