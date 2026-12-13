// UTF-16 offsets match DOM Range offsets, including multilingual text and emoji.
export function readingSpans(text, locale = 'en') {
  const sentences = new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(text);
  const words = new Intl.Segmenter(locale, { granularity: 'word' }).segment(text);
  const spans = [];
  for (const word of words) {
    if (!word.isWordLike) continue;
    const sentence = sentences.containing(word.index);
    const start = sentence.index + (sentence.segment.match(/^\s*/u)?.[0].length || 0);
    const wordEnd = word.index + word.segment.length;
    let end = wordEnd;
    // Carry punctuation attached to a word, without including the next word.
    while (end < text.length && /[.,!?;:…'’”"\)\]\}]/u.test(text[end])) end++;
    spans.push({ start, end, wordStart: word.index, wordEnd });
  }
  return spans;
}
