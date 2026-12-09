import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

let pdfParse = null;

export const extractPdfText = async (buffer) => {
  if (!pdfParse) {
    // pdf-parse's index.js has a debug-mode side effect when loaded without a parent module.
    pdfParse = require('pdf-parse/lib/pdf-parse.js');
  }
  const data = await pdfParse(buffer);
  const text = (data.text || '')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text, pages: data.numpages || 0 };
};
