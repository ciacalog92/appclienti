import PDFDocument from 'pdfkit';

/**
 * PDF semplici e leggibili (ricevute, garanzie, contratti piano). In
 * produzione la fattura fiscale arriva dal gestionale (SdI): questi documenti
 * sono copie di cortesia o attestazioni del negozio.
 */

export interface PdfSection {
  heading?: string;
  rows?: [string, string][];
  paragraphs?: string[];
}

export interface PdfInput {
  title: string;
  subtitle?: string;
  sections: PdfSection[];
  footer: string;
  demo: boolean;
}

const INK = '#141210';
const GOLD = '#9A7A2C';

export function renderPdf(input: PdfInput): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 56, info: { Title: input.title, Author: 'Bottega Tech' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    doc.on('error', reject);

    const width = doc.page.width - 112;
    doc.rect(56, 48, width, 64).fill(INK);
    doc.rect(60, 52, width - 8, 56).lineWidth(1).stroke(GOLD);
    doc.fillColor(GOLD).font('Times-Bold').fontSize(22).text('BOTTEGA TECH', 56, 66, { width, align: 'center', characterSpacing: 3 });
    doc.fillColor('#D9C28A').font('Helvetica').fontSize(8).text('Riparazioni indipendenti · Siena', 56, 92, { width, align: 'center' });

    doc.moveDown(3);
    if (input.demo) {
      doc.fillColor('#B3261E').font('Helvetica-Bold').fontSize(10).text('DOCUMENTO DEMO — senza valore fiscale né contrattuale', 56, doc.y, { width });
      doc.moveDown(0.6);
    }
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(18).text(input.title, 56, doc.y, { width });
    if (input.subtitle) doc.font('Helvetica').fontSize(11).fillColor('#4A453D').text(input.subtitle, { width });
    doc.moveDown(1);

    for (const section of input.sections) {
      if (section.heading) {
        doc.font('Helvetica-Bold').fontSize(12).fillColor(GOLD).text(section.heading.toUpperCase(), { width, characterSpacing: 1 });
        doc.moveDown(0.3);
      }
      for (const [label, value] of section.rows ?? []) {
        const y = doc.y;
        doc.font('Helvetica').fontSize(11).fillColor('#4A453D').text(label, 56, y, { width: width * 0.55 });
        const yLabel = doc.y;
        doc.font('Helvetica-Bold').fillColor(INK).text(value, 56 + width * 0.55, y, { width: width * 0.45, align: 'right' });
        doc.y = Math.max(yLabel, doc.y) + 4;
      }
      for (const p of section.paragraphs ?? []) {
        doc.font('Helvetica').fontSize(10.5).fillColor(INK).text(p, 56, doc.y, { width, lineGap: 2 });
        doc.moveDown(0.4);
      }
      doc.moveDown(0.8);
    }

    doc.font('Helvetica').fontSize(8.5).fillColor('#6B6459').text(input.footer, 56, doc.page.height - 96, { width, align: 'center' });
    doc.end();
  });
}
