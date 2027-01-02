/**
 * A minimal PDF writer: one full-page JPEG per page. JPEG bytes go in as they are (DCTDecode),
 * so nothing is re-encoded and no library is needed.
 *
 * Object numbers: 1 Catalog, 2 Pages, 3 Info, then for page i: 4+3i Page, 5+3i content, 6+3i image.
 */

const encoder = new TextEncoder();
const num = (value) => String(Math.round(value * 100) / 100);

/** PDF text string: plain ASCII in (parentheses), anything else as UTF-16 with a byte-order mark. */
function pdfString(text) {
  if (/^[\x20-\x7e]*$/.test(text)) return `(${text.replace(/[\\()]/g, (c) => `\\${c}`)})`;
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i += 1) hex += text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  return `<${hex}>`;
}

/**
 * @param {Array<{ jpeg: Uint8Array, width: number, height: number }>} pages  image size in pixels
 * @param {{ widthPt: number, heightPt: number, title?: string }} options  page size in points
 * @returns {Uint8Array[]} the file, in parts (join them into a Blob)
 */
export function buildPdfParts(pages, { widthPt, heightPt, title = '' }) {
  const parts = [];
  const offsets = []; // byte offset of each object, by object number
  let length = 0;
  const push = (chunk) => {
    const bytes = typeof chunk === 'string' ? encoder.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id, body) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${body}\nendobj\n`);
  };
  const stream = (id, dictionary, bytes) => {
    offsets[id] = length;
    push(`${id} 0 obj\n<< ${dictionary} /Length ${bytes.length} >>\nstream\n`);
    push(bytes);
    push('\nendstream\nendobj\n');
  };

  push('%PDF-1.4\n');
  // A comment with high bytes tells transfer tools the file is binary.
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const pageIds = pages.map((_, i) => 4 + i * 3);
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  object(3, `<< /Title ${pdfString(title || 'Photo book')} /Producer (Memories) /Creator (Memories) >>`);

  const W = num(widthPt);
  const H = num(heightPt);
  pages.forEach((page, i) => {
    const id = pageIds[i];
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im1 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    stream(id + 1, '', encoder.encode(`q ${W} 0 0 ${H} 0 0 cm /Im1 Do Q`));
    stream(
      id + 2,
      `/Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
      page.jpeg,
    );
  });

  const size = 4 + pages.length * 3;
  const xref = length;
  // Each entry is exactly 20 bytes: 10-digit offset, space, 5-digit generation, space, n/f, space, newline.
  let table = `xref\n0 ${size}\n0000000000 65535 f \n`;
  for (let id = 1; id < size; id += 1) table += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  push(table);
  push(`trailer\n<< /Size ${size} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return parts;
}

/** The PDF as a Blob, ready to download or open. */
export function buildPdf(pages, options) {
  return new Blob(buildPdfParts(pages, options), { type: 'application/pdf' });
}
