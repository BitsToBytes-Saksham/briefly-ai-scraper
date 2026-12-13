import { readingSpans } from './reading-spans.js';

// Paint a DOM range without replacing content, shifting layout, or changing selection.
// Older browsers retain normal text and selection if these APIs are unavailable.
if ('Highlight' in window && CSS.highlights && 'Segmenter' in Intl) {
  const highlight = new Highlight();
  CSS.highlights.set('sentence-trail', highlight);
  const blocks = 'p,h1,h2,h3,h4,h5,h6,li,label,dt,dd,strong,.hero-note,.example-bottom,.section-aside,.result-footer>span,.form-underneath>span,.site-footer>span';
  const excluded = 'script,style,svg,input,textarea,select,[contenteditable="true"],[hidden],.sr-only,.skip-link,[data-no-highlight]';
  let cache = new WeakMap();
  let frame = 0;
  let pointer;

  function clear() {
    cancelAnimationFrame(frame);
    frame = 0;
    highlight.clear();
  }

  function textMap(root) {
    if (cache.has(root)) return cache.get(root);
    const entries = [];
    let text = '';
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === Node.ELEMENT_NODE && node.matches(excluded)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.nodeType === Node.TEXT_NODE) {
        entries.push({ node, start: text.length, end: text.length + node.length });
        text += node.data;
      } else if (node.tagName === 'BR') {
        text += ' ';
      }
    }
    const mapped = { entries, spans: readingSpans(text, document.documentElement.lang || 'en') };
    cache.set(root, mapped);
    return mapped;
  }

  function makeRange(entries, start, end) {
    const first = entries.find(entry => entry.start <= start && entry.end > start);
    const last = entries.find(entry => entry.start < end && entry.end >= end);
    if (!first || !last) return null;
    const range = new Range();
    range.setStart(first.node, start - first.start);
    range.setEnd(last.node, end - last.start);
    return range;
  }

  function paint() {
    frame = 0;
    highlight.clear();
    if (!pointer || document.getSelection()?.toString()) return;
    const { x, y } = pointer;
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit.closest(excluded)) return;
    const caret = document.caretPositionFromPoint?.(x, y);
    const fallback = caret ? null : document.caretRangeFromPoint?.(x, y);
    const node = caret?.offsetNode || fallback?.startContainer;
    const offset = caret?.offset ?? fallback?.startOffset;
    if (node?.nodeType !== Node.TEXT_NODE || !node.parentElement || node.parentElement.closest(excluded)) return;
    const parent = node.parentElement;
    const root = parent.closest(blocks) || parent.closest('a,button,span') || parent;
    if (!root.contains(hit)) return;
    const { entries, spans } = textMap(root);
    const entry = entries.find(item => item.node === node);
    if (!entry) return;
    const index = entry.start + offset;
    // Carets are character boundaries. Require a word rectangle under the pointer,
    // so whitespace near a sentence cannot accidentally activate its highlight.
    for (const span of spans.filter(item => index >= item.wordStart && index <= item.end)) {
      const wordRange = makeRange(entries, span.wordStart, span.end);
      const overWord = wordRange && [...wordRange.getClientRects()].some(rect => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
      if (!overWord) continue;
      const sentenceRange = makeRange(entries, span.start, span.end);
      if (sentenceRange) highlight.add(sentenceRange);
      break;
    }
  }

  document.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || event.buttons) { clear(); return; }
    pointer = { x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(paint);
  }, { passive: true });
  document.addEventListener('pointerdown', clear, { passive: true });
  document.documentElement.addEventListener('pointerleave', clear);
  document.addEventListener('selectionchange', () => { if (document.getSelection()?.toString()) clear(); });
  document.addEventListener('scroll', clear, { capture: true, passive: true });
  document.addEventListener('keydown', clear);
  window.addEventListener('blur', clear);
  window.addEventListener('resize', clear);
  document.addEventListener('visibilitychange', clear);
  new MutationObserver(() => { cache = new WeakMap(); clear(); }).observe(document.body, { childList: true, characterData: true, subtree: true });
}
