import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isInstagramReel,
  validateReelDownloadability,
} from '@/lib/instagram';
import {
  resolveYouTubePublishPolicy,
  uploadVideoToYouTubeResumable,
} from '@/lib/youtube';

describe('Instagram Reel filtering and API media_url check', () => {
  it('identifies Reels and excludes images/carousels', () => {
    expect(
      isInstagramReel({ media_type: 'VIDEO', media_product_type: 'REELS' })
    ).toBe(true);
    expect(
      isInstagramReel({ media_type: 'IMAGE', media_product_type: 'FEED' })
    ).toBe(false);
    expect(
      isInstagramReel({
        media_type: 'CAROUSEL_ALBUM',
        media_product_type: 'FEED',
      })
    ).toBe(false);
  });

  it('flags missing media_url with an actionable copyright audio explanation', () => {
    const missing = validateReelDownloadability({ media_url: undefined });
    expect(missing.downloadable).toBe(false);
    expect(missing.reason).toContain('media_url');
    expect(missing.reason).toContain('copyrighted');

    const present = validateReelDownloadability({
      media_url: 'https://video.cdninstagram.com/example.mp4',
    });
    expect(present.downloadable).toBe(true);
    expect(present.reason).toBeNull();
  });
});

describe('YouTube scheduling policy and resumable upload', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('enforces privacyStatus=private when publishAt is in the future', () => {
    const future = new Date(Date.now() + 2 * 60 * 60_000).toISOString();
    const policy = resolveYouTubePublishPolicy('public', future);
    expect(policy.effectivePrivacy).toBe('private');
    expect(policy.effectivePublishAt).toBe(future);

    const immediate = resolveYouTubePublishPolicy('public', null);
    expect(immediate.effectivePrivacy).toBe('public');
    expect(immediate.effectivePublishAt).toBeNull();
  });

  it('performs resumable upload session init and chunked PUT', async () => {
    const fetchMock = vi
      .fn()
      // 1) POST init session
      .mockResolvedValueOnce(
        new Response(null, {
          status: 200,
          headers: {
            Location: 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=abc',
          },
        })
      )
      // 2) PUT chunk -> 308 Resume Incomplete
      .mockResolvedValueOnce(
        new Response(null, {
          status: 308,
          headers: { Range: 'bytes=0-4194303' },
        })
      )
      // 3) PUT final chunk -> 200 OK with video id
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'yt_short_999' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    vi.stubGlobal('fetch', fetchMock);

    const fakeVideo = Buffer.alloc(5 * 1024 * 1024, 1);
    const result = await uploadVideoToYouTubeResumable({
      accessToken: 'yt-access-token',
      videoBuffer: fakeVideo,
      contentType: 'video/mp4',
      title: 'Test Short #Shorts',
      description: 'Test description',
      privacyStatus: 'private',
      publishAt: null,
    });

    expect(result.youtubeVideoId).toBe('yt_short_999');
    expect(result.status).toBe('published');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
