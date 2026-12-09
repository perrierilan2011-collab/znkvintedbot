import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SoundError,
  extractMyInstantsMediaUrl,
  isMyInstantsUrl,
  resolveMyInstantsSound,
} from '../src/myinstants.js';

const PAGE_URL = 'https://www.myinstants.com/en/instant/vine-boom-sound-70972/';
const MEDIA_URL = 'https://www.myinstants.com/media/sounds/vine-boom.mp3';

function pageResponse(html, url = PAGE_URL) {
  return {
    ok: true,
    status: 200,
    url,
    headers: { get: () => String(Buffer.byteLength(html)) },
    text: async () => html,
  };
}

test('MyInstants media URLs are extracted from relative and absolute links', () => {
  assert.equal(
    extractMyInstantsMediaUrl(`<button onclick="play('/media/sounds/vine-boom.mp3', 'loader-1')"></button>`),
    MEDIA_URL,
  );
  assert.equal(
    extractMyInstantsMediaUrl(`<audio src="https://www.myinstants.com/media/sounds/ding.mp3"></audio>`),
    'https://www.myinstants.com/media/sounds/ding.mp3',
  );
  assert.equal(
    extractMyInstantsMediaUrl(`<script>share('x', '/x/', '/media/sounds/bark-fart_XRsy1HE.mp3', 'x')</script>`),
    'https://www.myinstants.com/media/sounds/bark-fart_XRsy1HE.mp3',
  );
  assert.equal(extractMyInstantsMediaUrl('<html>no sound here</html>'), '');
});

test('MyInstants page titles drop the site suffix', async () => {
  const result = await resolveMyInstantsSound(PAGE_URL, {
    fetchImpl: async () =>
      pageResponse(
        `<html><head><title>VINE BOOM SOUND - Instant Sound Effect Button | Myinstants</title></head>
         <body><button onclick="play('/media/sounds/vine-boom.mp3', 'loader-81126')"></button></body></html>`,
      ),
  });
  assert.equal(result.title, 'VINE BOOM SOUND');
});

test('MyInstants only accepts its own HTTPS links', () => {
  assert.equal(isMyInstantsUrl(PAGE_URL), true);
  assert.equal(isMyInstantsUrl('https://myinstants.com/en/instant/ding-sound-effect/'), true);
  assert.equal(isMyInstantsUrl('http://www.myinstants.com/en/instant/ding-sound-effect/'), false);
  assert.equal(isMyInstantsUrl('https://myinstants.com.evil.example/sound.mp3'), false);
  assert.equal(isMyInstantsUrl('javascript:alert(1)'), false);
});

test('a MyInstants page is resolved to its MP3 file without fetching direct MP3 links', async () => {
  let fetched = null;
  const result = await resolveMyInstantsSound(PAGE_URL, {
    fetchImpl: async (url) => {
      fetched = url;
      return pageResponse(
        `<html><head><title>VINE BOOM SOUND | Myinstants</title></head>
         <body><button onclick="play('/media/sounds/vine-boom.mp3', 'loader-81126')"></button></body></html>`,
      );
    },
  });
  assert.equal(fetched, PAGE_URL);
  assert.equal(result.url, MEDIA_URL);
  assert.equal(result.title, 'VINE BOOM SOUND');

  let called = false;
  const direct = await resolveMyInstantsSound(MEDIA_URL, {
    fetchImpl: async () => {
      called = true;
      return pageResponse('');
    },
  });
  assert.equal(called, false);
  assert.equal(direct.url, MEDIA_URL);
  assert.equal(direct.title, 'Vine Boom');
});

test('invalid or hostile MyInstants links are rejected', async () => {
  await assert.rejects(
    () => resolveMyInstantsSound('https://example.com/sound.mp3'),
    (error) => error instanceof SoundError && error.status === 400,
  );
  await assert.rejects(
    () => resolveMyInstantsSound('http://www.myinstants.com/en/instant/ding/'),
    (error) => error instanceof SoundError && error.status === 400,
  );
  await assert.rejects(
    () =>
      resolveMyInstantsSound(PAGE_URL, {
        fetchImpl: async () => pageResponse('<html><title>No sound</title></html>'),
      }),
    (error) => error instanceof SoundError && error.status === 400,
  );
});

test('MyInstants network failures get a readable error', async () => {
  await assert.rejects(
    () =>
      resolveMyInstantsSound(PAGE_URL, {
        fetchImpl: async () => {
          const error = new Error('timed out');
          error.name = 'TimeoutError';
          throw error;
        },
      }),
    (error) => error instanceof SoundError && error.status === 504,
  );
});
