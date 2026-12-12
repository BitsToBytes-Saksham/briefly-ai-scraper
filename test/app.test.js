import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { validateUrl, isPublicAddress, publicLookup, extractContent } from '../lib/scraper.js';
import { summarizePage } from '../lib/ai.js';
import { createApp } from '../server.js';
import { AppError } from '../lib/errors.js';

test('only accepts ordinary HTTP(S) URLs without credentials or unusual ports', () => {
  assert.equal(validateUrl(' https://example.com/post#section ').href, 'https://example.com/post');
  for (const url of ['', null, 'no URL', 'file:///etc/passwd', 'ftp://example.com', 'https://user:pass@example.com', 'https://example.com:8080', 'a'.repeat(2049)]) {
    assert.throws(() => validateUrl(url), AppError);
  }
});

test('blocks private, loopback, reserved, link-local and mapped IPv6 addresses', () => {
  for (const ip of ['127.0.0.1', '0.0.0.0', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '224.0.0.1', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '2001:db8::1', 'invalid']) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  assert.equal(isPublicAddress('8.8.8.8'), true);
  assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
});

test('rejects mixed public/private DNS answers and local hostnames', async () => {
  await assert.rejects(publicLookup('localhost'), /Private/);
  await assert.rejects(publicLookup('host.local'), /Private/);
  await assert.rejects(publicLookup('example.com', async () => [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }]), /Private/);
  assert.equal((await publicLookup('example.com', async () => [{ address: '8.8.8.8', family: 4 }])).address, '8.8.8.8');
});

test('extracts article text, decodes entities and removes page chrome/scripts', () => {
  const prose = 'Coffee is a drink prepared from roasted coffee beans. It is enjoyed in many countries and can be brewed using several methods. The beans are seeds from the fruits of coffee plants.';
  const page = extractContent(`<title>Coffee &amp; culture</title><body><nav>Navigation noise</nav><article><h1>Coffee</h1><p>${prose}</p><script>secret_script</script><p hidden>Hidden noise</p><aside>Advertisement</aside></article><footer>Footer noise</footer></body>`, 'https://example.com');
  assert.equal(page.title, 'Coffee & culture');
  assert.match(page.text, /roasted coffee beans/);
  assert.doesNotMatch(page.text, /noise|secret_script|Advertisement/);
  assert.equal(page.truncated, false);
});

test('falls back to body, rejects empty pages and bounds long text', () => {
  assert.throws(() => extractContent('<body><script>app()</script></body>', 'https://example.com'), /not enough/);
  const page = extractContent(`<body><p>${'Readable content. '.repeat(2000)}</p></body>`, 'https://example.com');
  assert.equal(page.text.length, 16000);
  assert.equal(page.truncated, true);
  assert.equal(page.wordCount, 4000);
});

test('sends source as untrusted data to Groq and validates structured output', async () => {
  let payload;
  const result = await summarizePage({ title: 'Example', text: 'Source text' }, {
    apiKey: 'test-only', request: async (url, options) => {
      assert.equal(new URL(url).hostname, 'api.groq.com');
      payload = JSON.parse(options.body);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ summary: 'A useful summary.', takeaways: ['A key fact.'] }) } }] });
    },
  });
  assert.match(payload.messages[0].content, /untrusted/);
  assert.equal(JSON.parse(payload.messages[1].content).sourceText, 'Source text');
  assert.equal(result.summary, 'A useful summary.');
});

test('AI failures produce safe actionable errors', async () => {
  await assert.rejects(summarizePage({}, { apiKey: '' }), { status: 503 });
  await assert.rejects(summarizePage({}, { apiKey: 'test', request: async () => new Response('', { status: 429 }) }), { status: 429 });
  await assert.rejects(summarizePage({}, { apiKey: 'test', request: async () => new Response('', { status: 401 }) }), { status: 503 });
  await assert.rejects(summarizePage({}, { apiKey: 'test', request: async () => Response.json({ choices: [] }) }), { status: 502 });
});

test('API validates input, returns summary metadata, and serves the frontend', async t => {
  const app = createApp({ scrape: async url => ({ title: 'Example', url, text: 'Page text', wordCount: 20, truncated: false }), summarize: async () => ({ summary: 'A summary.', takeaways: ['A fact.'], model: 'test' }) });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${base}/api/summarize`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com' }) });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const data = await response.json();
  assert.equal(data.summary, 'A summary.');
  assert.equal(data.wordCount, 20);
  assert.equal(data.text, undefined);
  const invalid = await fetch(`${base}/api/summarize`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(invalid.status, 400);
  const malformed = await fetch(`${base}/api/summarize`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(malformed.status, 400);
  assert.match(await (await fetch(base)).text(), /aria-label="Webpage summarizer"/);
  assert.equal((await fetch(`${base}/api/missing`)).status, 404);
});

test('API forwards expected scraper failures without exposing stack traces', async t => {
  const server = createApp({ scrape: async () => { throw new AppError('Cannot read this page.', 422); } }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/summarize`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: 'https://example.com' }) });
  assert.equal(response.status, 422);
  assert.deepEqual(await response.json(), { error: 'Cannot read this page.' });
});
