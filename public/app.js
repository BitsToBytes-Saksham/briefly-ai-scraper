const $ = selector => document.querySelector(selector);
const form = $('#summary-form');
const input = $('#url');
const submit = $('#submit-button');
const label = $('#button-label');
const error = $('#form-error');
const loading = $('#loading-state');
const result = $('#result');
const copy = $('#copy-button');
const focusButton = $('#focus-button');
const aboutDialog = $('#about-dialog');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let currentResult = null;
let activeRequest = null;
let busy = false;
let userPaused = false;
try { userPaused = localStorage.getItem('briefly-motion-paused') === 'true'; } catch { /* Storage is optional. */ }

function scrollToElement(element) {
  element.scrollIntoView({ behavior: reducedMotion.matches || userPaused ? 'instant' : 'smooth', block: 'start' });
}

function setFocusMode(enabled) {
  document.body.classList.toggle('focus-mode', enabled);
  focusButton.setAttribute('aria-pressed', String(enabled));
  focusButton.textContent = enabled ? 'Exit focus' : 'Focus mode';
}

function updateMotion() {
  const paused = userPaused || reducedMotion.matches;
  document.body.classList.toggle('motion-paused', paused);
  $('#motion-button').setAttribute('aria-pressed', String(paused));
  $('#motion-button').setAttribute('aria-label', reducedMotion.matches ? 'Motion reduced by system preference' : paused ? 'Resume decorative motion' : 'Pause decorative motion');
  $('#motion-label').textContent = paused ? 'Motion off' : 'Motion on';
}
updateMotion();
reducedMotion.addEventListener('change', updateMotion);
$('#motion-button').addEventListener('click', () => {
  if (reducedMotion.matches) {
    $('#copy-status').textContent = 'Motion is reduced to respect your device accessibility preference.';
    return;
  }
  userPaused = !userPaused;
  try { localStorage.setItem('briefly-motion-paused', String(userPaused)); } catch { /* Storage is optional. */ }
  updateMotion();
});

document.querySelectorAll('[data-demo]').forEach(button => {
  button.addEventListener('click', () => {
    $('#clarity-machine').dataset.view = button.dataset.demo;
    document.querySelectorAll('[data-demo]').forEach(control => control.setAttribute('aria-pressed', String(control === button)));
  });
});

function setBusy(value) {
  busy = value;
  submit.disabled = value;
  input.readOnly = value;
  document.querySelectorAll('.example').forEach(button => button.disabled = value);
  label.textContent = value ? 'Loading…' : 'Summarize';
  loading.hidden = !value;
}

function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

function renderResult(data) {
  currentResult = data;
  const words = `${data.summary} ${data.takeaways.join(' ')}`.trim().split(/\s+/).length;
  $('#result-title').textContent = data.title;
  const source = $('#source-link');
  source.href = data.url;
  source.textContent = new URL(data.url).hostname.replace(/^www\./, '') + ' ↗';
  $('#original-link').href = data.url;
  $('#source-stats').textContent = `${data.wordCount.toLocaleString()} words`;
  $('#brief-stats').textContent = `${words.toLocaleString()} words`;
  $('#reading-time').textContent = `~${Math.max(1, Math.ceil(words / 220))} min read`;
  $('#summary-text').textContent = data.summary;
  $('#takeaway-list').replaceChildren(...data.takeaways.map(text => {
    const li = document.createElement('li');
    li.textContent = text;
    return li;
  }));
  $('#elapsed').textContent = `${(data.elapsedMs / 1000).toFixed(1)} seconds`;
  $('#truncation-note').hidden = !data.truncated;
  copy.textContent = 'Copy summary';
  result.hidden = false;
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
  setFocusMode(false);
  setBusy(true);
  result.hidden = true;
  $('#loading-message').textContent = 'Reading the page and bringing the essentials together.';
  scrollToElement($('#workspace'));
  const controller = new AbortController();
  activeRequest = controller;
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 55000);
  const messageTimer = setTimeout(() => { $('#loading-message').textContent = 'Still on it. Some pages have a little more to say.'; }, 8000);
  let succeeded = false;
  try {
    const response = await fetch('/api/summarize', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }), signal: controller.signal,
    });
    let data;
    try { data = await response.json(); } catch {
      if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
      throw new Error('The server could not complete your request. Please try again.');
    }
    if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
    // Cancellation must not reveal a stale response that arrived at the same time.
    if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    renderResult(data);
    succeeded = true;
  } catch (failure) {
    if (controller.signal.aborted && !timedOut) {
      $('#copy-status').textContent = 'Request canceled. You can try another link.';
    } else {
      showError(timedOut ? 'This request took too long. Please try another page.' : failure instanceof TypeError ? 'Could not reach the server. Check your connection and try again.' : failure.message);
    }
    // Preserve the last successful brief if a later request fails or is canceled.
    if (currentResult) result.hidden = false;
  } finally {
    clearTimeout(timeout);
    clearTimeout(messageTimer);
    activeRequest = null;
    setBusy(false);
    if (succeeded) {
      result.focus({ preventScroll: true });
      scrollToElement(result);
    } else {
      input.focus({ preventScroll: true });
    }
  }
});

$('#cancel-button').addEventListener('click', () => activeRequest?.abort());
document.querySelectorAll('.example').forEach(button => button.addEventListener('click', () => {
  input.value = button.dataset.url;
  form.requestSubmit();
}));

function resultText() {
  return `${currentResult.title}\n${currentResult.url}\n\n${currentResult.summary}\n\nKEY TAKEAWAYS\n${currentResult.takeaways.map(item => `• ${item}`).join('\n')}\n\nCreated with Briefly. Check the original for context.${currentResult.truncated ? '\nThis brief covers the first 16,000 characters of the extracted page.' : ''}`;
}
copy.addEventListener('click', async () => {
  if (!currentResult) return;
  try {
    await navigator.clipboard.writeText(resultText());
    copy.textContent = 'Copied!';
    $('#copy-status').textContent = 'Summary copied to clipboard.';
  } catch {
    copy.textContent = 'Select text to copy';
    $('#copy-status').textContent = 'Clipboard unavailable. Select the summary text and copy it manually.';
  }
});

$('#download-button').addEventListener('click', () => {
  if (!currentResult) return;
  const blobUrl = URL.createObjectURL(new Blob([resultText()], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = `briefly-${currentResult.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 70) || 'summary'}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
  $('#copy-status').textContent = 'Your brief is ready to save as a text file.';
});

focusButton.addEventListener('click', () => {
  setFocusMode(!document.body.classList.contains('focus-mode'));
  scrollToElement(result);
});
function startNewBrief() {
  setFocusMode(false);
  input.value = '';
  error.hidden = true;
  input.removeAttribute('aria-invalid');
  input.focus({ preventScroll: true });
  scrollToElement($('#workspace'));
}
$('#new-brief-button').addEventListener('click', startNewBrief);
document.querySelectorAll('a[href="#discover"], a[href="#workspace"], a[href="#url"]').forEach(link => {
  link.addEventListener('click', () => setFocusMode(false));
});
$('#about-button').addEventListener('click', () => aboutDialog.showModal());
$('#close-about').addEventListener('click', () => aboutDialog.close());
$('#dialog-start').addEventListener('click', () => { aboutDialog.close(); startNewBrief(); });
aboutDialog.addEventListener('click', event => {
  if (event.target !== aboutDialog) return;
  const rect = aboutDialog.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) aboutDialog.close();
});
document.addEventListener('keydown', event => {
  const typing = event.target instanceof HTMLElement && (event.target.matches('input, textarea, select') || event.target.isContentEditable);
  if (event.key === '/' && !typing && !aboutDialog.open && !event.metaKey && !event.ctrlKey && !event.altKey) {
    event.preventDefault();
    setFocusMode(false);
    input.focus({ preventScroll: true });
    scrollToElement($('#workspace'));
  }
  if (event.key === 'Escape' && !aboutDialog.open && document.body.classList.contains('focus-mode')) {
    setFocusMode(false);
    focusButton.focus({ preventScroll: true });
    scrollToElement(result);
  }
});
