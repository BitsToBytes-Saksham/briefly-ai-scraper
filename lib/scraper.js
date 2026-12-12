import dns from 'node:dns/promises';
import { Agent, fetch } from 'undici';
import ipaddr from 'ipaddr.js';
import { parse } from 'parse5';
import { AppError } from './errors.js';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_TEXT = 16000;

export function validateUrl(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > 2048) {
    throw new AppError('Enter a valid webpage URL.');
  }
  let url;
  try { url = new URL(input.trim()); } catch { throw new AppError('Enter a complete URL starting with https:// or http://.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new AppError('Use a public http:// or https:// URL without login credentials.');
  }
  if (url.port && !['80', '443'].includes(url.port)) throw new AppError('Only standard web ports are supported.');
  url.hash = '';
  return url;
}

export function isPublicAddress(address) {
  try {
    const ip = ipaddr.process(address);
    return ip.range() === 'unicast';
  } catch { return false; }
}

export async function publicLookup(hostname, resolver = dns.lookup) {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || /\.(localhost|local|internal)$/i.test(host)) {
    throw new AppError('Private and local network addresses are not supported.');
  }
  let records;
  try { records = await resolver(host, { all: true, verbatim: true }); }
  catch { throw new AppError('This website could not be found. Check the URL and try again.', 422); }
  if (!records.length || records.some(({ address }) => !isPublicAddress(address))) {
    throw new AppError('Private and local network addresses are not supported.');
  }
  return records[0];
}

export async function fetchHtml(input) {
  let url = validateUrl(input);
  const signal = AbortSignal.timeout(15000);
  for (let hop = 0; hop <= 4; hop++) {
    const record = await publicLookup(url.hostname);
    // Pin the validated DNS address for the actual connection (prevents DNS rebinding).
    const dispatcher = new Agent({ connect: { lookup: (_host, options, callback) => {
      if (options.all) callback(null, [record]);
      else callback(null, record.address, record.family);
    } } });
    try {
      const response = await fetch(url, {
        dispatcher, signal, redirect: 'manual',
        headers: { 'User-Agent': 'Briefly/1.0 (webpage summarizer)', Accept: 'text/html,application/xhtml+xml' },
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        const location = response.headers.get('location');
        if (!location || hop === 4) throw new AppError('This page redirects too many times or has an invalid redirect.', 422);
        url = validateUrl(new URL(location, url).href);
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new AppError(`The website returned HTTP ${response.status}. Try another public page.`, 422);
      }
      if (!/^(text\/html|application\/xhtml\+xml)\b/i.test(response.headers.get('content-type') || '')) {
        await response.body?.cancel();
        throw new AppError('This URL is not an HTML webpage. PDFs and other files are not supported.', 422);
      }
      if (Number(response.headers.get('content-length')) > MAX_BYTES) {
        await response.body?.cancel();
        throw new AppError('This webpage is too large. Try a smaller article.', 422);
      }
      const chunks = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > MAX_BYTES) throw new AppError('This webpage is too large. Try a smaller article.', 422);
        chunks.push(chunk);
      }
      return { html: Buffer.concat(chunks).toString('utf8'), url: url.href };
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (signal.aborted) throw new AppError('The website took too long to respond. Please try another page.', 504);
      throw new AppError('Could not read this website. It may block automated access or be temporarily unavailable.', 422);
    } finally { await dispatcher.close(); }
  }
}

export function extractContent(html, url) {
  const document = parse(html);
  const omitted = new Set(['script', 'style', 'noscript', 'svg', 'iframe', 'nav', 'footer', 'header', 'aside', 'form', 'button', 'template']);
  const blocks = new Set(['p', 'div', 'section', 'article', 'h1', 'h2', 'h3', 'h4', 'li', 'br', 'blockquote', 'tr']);
  const attr = (node, name) => node.attrs?.find(item => item.name === name)?.value;
  const nodes = [];
  const pending = [document];
  while (pending.length) {
    const node = pending.pop();
    if (omitted.has(node.tagName) || attr(node, 'hidden') !== undefined || attr(node, 'aria-hidden') === 'true') continue;
    nodes.push(node);
    const children = node.childNodes || [];
    for (let i = children.length - 1; i >= 0; i--) pending.push(children[i]);
  }
  // Iterative traversal also handles deeply nested, untrusted HTML without recursion.
  function readableText(root) {
    if (!root) return '';
    const parts = [];
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (omitted.has(node.tagName) || attr(node, 'hidden') !== undefined || attr(node, 'aria-hidden') === 'true') continue;
      if (node.nodeName === '#text') parts.push(node.value);
      if (blocks.has(node.tagName)) parts.push('\n');
      const children = node.childNodes || [];
      for (let i = children.length - 1; i >= 0; i--) stack.push(children[i]);
    }
    return parts.join('').replace(/[\t \r]+/g, ' ').replace(/\n\s*\n/g, '\n').trim();
  }
  const title = (attr(nodes.find(node => node.tagName === 'meta' && attr(node, 'property') === 'og:title') || {}, 'content') || readableText(nodes.find(node => node.tagName === 'title')) || readableText(nodes.find(node => node.tagName === 'h1')) || new URL(url).hostname).trim().slice(0, 250);
  const article = readableText(nodes.find(node => node.tagName === 'article'));
  const main = readableText(nodes.find(node => node.tagName === 'main' || attr(node, 'role') === 'main'));
  const text = article.length > 150 ? article : main.length > 150 ? main : readableText(nodes.find(node => node.tagName === 'body'));
  if (text.length < 80) throw new AppError('There is not enough readable text on this page. Try an article or a page that does not require JavaScript.', 422);
  return { title, url, text: text.slice(0, MAX_TEXT), wordCount: text.split(/\s+/).length, truncated: text.length > MAX_TEXT };
}

export async function scrapePage(url) {
  const page = await fetchHtml(url);
  return extractContent(page.html, page.url);
}
