import DOMPurify from 'dompurify';

export function sanitizeRichText(html) {
  return DOMPurify.sanitize(html || '', { USE_PROFILES: { html: true }, FORBID_TAGS: ['style', 'form', 'input', 'button'], FORBID_ATTR: ['style', 'srcset'] });
}

export function richTextToPlainText(html) {
  const documentFragment = DOMPurify.sanitize(html || '', { RETURN_DOM_FRAGMENT: true });
  return documentFragment.textContent.trim();
}
