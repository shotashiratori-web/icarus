import { describe, expect, it, vi, beforeEach } from 'vitest';

// 作業ログの写真の準備: ブラウザが HEIC を開けない時（PC の Chrome）は JPEG に変換して縮小 JPEG を作る。原本は HEIC のまま
const api = vi.hoisted(() => ({
  resizeToJpeg: vi.fn(),
  convertHeicToJpeg: vi.fn(),
  readFileAsBase64: vi.fn(async () => 'ORIGINAL'),
  sha256Hex: vi.fn(async () => 'hash'),
  getImageDimensions: vi.fn(async () => null),
  extractExifDate: vi.fn(async () => null),
}));
vi.mock('../src/api/icarusApi', async (orig) => ({ ...(await orig<object>()), ...api }));

import { prepareWorkLogPhoto } from '../src/utils/workLogPhoto';

const heic = new File(['x'], 'IMG_0001.HEIC', { type: 'image/heic' });
const converted = new File(['y'], 'IMG_0001.jpg', { type: 'image/jpeg' });

describe('prepareWorkLogPhoto', () => {
  beforeEach(() => {
    api.resizeToJpeg.mockReset();
    api.convertHeicToJpeg.mockReset().mockResolvedValue(converted);
  });

  it('ブラウザが HEIC を開ける時（iPhone）は変換しない', async () => {
    api.resizeToJpeg.mockResolvedValue('PREVIEW');
    const r = await prepareWorkLogPhoto(heic);
    expect(r.previewBase64).toBe('PREVIEW');
    expect(api.convertHeicToJpeg).not.toHaveBeenCalled();
    expect(r.original).toMatchObject({ base64: 'ORIGINAL', mimeType: 'image/heic' });
  });

  it('開けない時（PC の Chrome）は JPEG に変換して縮小する。原本は HEIC のまま', async () => {
    api.resizeToJpeg.mockImplementation(async (f: File) => {
      if (f === heic) throw new Error('画像を開けませんでした');
      return 'PREVIEW-CONVERTED';
    });
    const r = await prepareWorkLogPhoto(heic);
    expect(api.convertHeicToJpeg).toHaveBeenCalledWith(heic);
    expect(r.previewBase64).toBe('PREVIEW-CONVERTED');
    expect(r.original).toMatchObject({ base64: 'ORIGINAL', mimeType: 'image/heic' });
  });

  it('HEIC 以外で開けない時は、そのまま失敗にする', async () => {
    api.resizeToJpeg.mockRejectedValue(new Error('画像を開けませんでした'));
    await expect(prepareWorkLogPhoto(new File(['x'], 'a.jpg', { type: 'image/jpeg' }))).rejects.toThrow();
    expect(api.convertHeicToJpeg).not.toHaveBeenCalled();
  });
});
