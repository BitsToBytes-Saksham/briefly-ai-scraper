const form = document.querySelector('#summary-form');
const input = document.querySelector('#url');
const submit = document.querySelector('#submit-button');
const label = document.querySelector('#button-label');
const error = document.querySelector('#form-error');
const empty = document.querySelector('#empty-state');
const loading = document.querySelector('#loading-state');
const result = document.querySelector('#result');
const copy = document.querySelector('#copy-button');
let currentResult = null;
let busy = false;

function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  error.hidden = true;
  input.removeAttribute('aria-invalid');
  let url = input.value.trim();
  if (url && !/^[a-z][a-z\d+.-]*:/i.test(url)) url = `https://${url}`;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) throw new Error();
  } catch {
    showError('Paste a valid webpage URL to get started.');
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  input.value = url;
  busy = true;
  submit.disabled = true;
  input.readOnly = true;
  document.querySelectorAll('.example').forEach(button => button.disabled = true);
  label.textContent = 'Loading…';
  empty.hidden = true;
  result.hidden = true;
  loading.hidden = false;
  document.querySelector('#loading-message').textContent = 'Reading the page and finding the essentials.';
  const timer = setTimeout(() => { document.querySelector('#loading-message').textContent = 'Still working. Some webpages take a little longer to read.'; }, 8000);
  try {
    const response = await fetch('/api/summarize', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }), signal: AbortSignal.timeout(55000),
    });
    let data;
    try { data = await response.json(); } catch { throw new Error('The server could not complete your request. Please try again.'); }
    if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    currentResult = data;
    document.querySelector('#result-title').textContent = data.title;
    const source = document.querySelector('#source-link');
    source.href = data.url;
    source.textContent = new URL(data.url).hostname.replace(/^www\./, '') + ' ↗';
    document.querySelector('#source-stats').textContent = `${data.wordCount.toLocaleString()} words in source`;
    document.querySelector('#summary-text').textContent = data.summary;
    document.querySelector('#takeaway-list').replaceChildren(...data.takeaways.map(text => {
      const li = document.createElement('li');
      li.textContent = text;
      return li;
    }));
    document.querySelector('#elapsed').textContent = `${(data.elapsedMs / 1000).toFixed(1)}s`;
    document.querySelector('#truncation-note').hidden = !data.truncated;
    copy.textContent = 'Copy summary';
    result.hidden = false;
    result.focus({ preventScroll: true });
    result.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'nearest' });
  } catch (failure) {
    showError(failure.name === 'TimeoutError' ? 'This request took too long. Please try another page.' : failure instanceof TypeError ? 'Could not reach the server. Check your connection and try again.' : failure.message);
    empty.hidden = false;
  } finally {
    clearTimeout(timer);
    busy = false;
    submit.disabled = false;
    input.readOnly = false;
    document.querySelectorAll('.example').forEach(button => button.disabled = false);
    label.textContent = 'Summarize';
    loading.hidden = true;
  }
});

document.querySelectorAll('.example').forEach(button => button.addEventListener('click', () => {
  input.value = button.dataset.url;
  form.requestSubmit();
}));

copy.addEventListener('click', async () => {
  if (!currentResult) return;
  const text = `${currentResult.title}\n${currentResult.url}\n\n${currentResult.summary}\n\n${currentResult.takeaways.map(item => `• ${item}`).join('\n')}`;
  try {
    await navigator.clipboard.writeText(text);
    copy.textContent = 'Copied!';
    document.querySelector('#copy-status').textContent = 'Summary copied to clipboard.';
  } catch {
    copy.textContent = 'Select text to copy';
    document.querySelector('#copy-status').textContent = 'Clipboard unavailable. Select the summary text and copy it manually.';
  }
});
