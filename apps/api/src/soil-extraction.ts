import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';

const run = promisify(execFile);
const limits = { timeout: 8000, maxBuffer: 512 * 1024, windowsHide: true };
export type SoilExtraction = {
  extraction_status: 'extracted' | 'unavailable' | 'unreadable';
  extracted_text: string | null;
  extracted_parameters: ReturnType<typeof readExplicitParameters> | null;
};


export function readExplicitParameters(text: string) {
  const parameters: Array<{label:string; value:string; unit:string|null; original_line:string}> = [];
  for (const line of text.split(/\r?\n/)) {
    // Only preserve explicit label/value lines. Tables and missing values stay in the source text.
    const match = /^(?<label>[\p{L}][\p{L}\p{N} ()./-]{0,79})\s*[:=]\s*(?<value>[+−-]?\d{1,8}(?:[.,]\d{1,8})?)\s*(?<unit>%|pH|dS\/m|mS\/cm|cmol(?:\(\+\)|c)?\/kg|mg\/kg|g\/kg|ppm|mg\/L|g\/L)?\s*$/u.exec(line.trim());
    if (!match?.groups) continue;
    parameters.push({
      label:match.groups.label.trim(),
      value:match.groups.value,
      unit:match.groups.unit ?? null,
      original_line:line,
    });
    if (parameters.length === 200) break;
  }
  return parameters;
}

export async function extractSoilText(bytes: Buffer, mime: string): Promise<SoilExtraction> {
  let directory: string | undefined;
  try {
    directory = await mkdtemp(join(tmpdir(), 'agrocic-soil-'));
    const pdf = mime === 'application/pdf';
    const path = join(directory, pdf ? 'original.pdf' : 'ocr.png');
    const input = pdf ? bytes : await sharp(bytes,{limitInputPixels:25_000_000})
      .rotate().resize({width:2400,height:2400,fit:'inside',withoutEnlargement:true}).png().toBuffer();
    await writeFile(path,input,{mode:0o600});
    let output: string;
    if (pdf) {
      const result = await run('pdftotext',['-enc','UTF-8','-layout',path,'-'],limits);
      output = result.stdout;
      if (!output.trim()) {
        const rendered = join(directory,'scan');
        await run('pdftoppm',['-f','1','-l','1','-singlefile','-scale-to','2400','-png',path,rendered],limits);
        output = (await run('tesseract',[`${rendered}.png`,'stdout','-l','spa'],limits)).stdout;
      }
    } else {
      output = (await run('tesseract',[path,'stdout','-l','spa'],limits)).stdout;
    }
    const text = output.replace(/\0/g,'').trim().slice(0,100000);
    return text ? {extraction_status:'extracted',extracted_text:text,extracted_parameters:readExplicitParameters(text)}
      : {extraction_status:'unreadable',extracted_text:null,extracted_parameters:null};
  } catch (error) {
    const status = (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'unavailable' : 'unreadable';
    return {extraction_status:status,extracted_text:null,extracted_parameters:null};
  } finally {
    if (directory) await rm(directory,{recursive:true,force:true}).catch(() => undefined);
  }
}
