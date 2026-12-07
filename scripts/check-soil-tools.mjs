import { spawnSync } from 'node:child_process';

const checks = [
  ['pdftotext', ['-v']],
  ['pdftoppm', ['-v']],
  ['tesseract', ['--list-langs']],
];
let ready = true;
for (const [command, args] of checks) {
  const result = spawnSync(command, args, { encoding:'utf8', timeout:5000, windowsHide:true });
  const languageInstalled = command !== 'tesseract' || /^spa\s*$/m.test(result.stdout || '');
  if (result.status !== 0 || !languageInstalled) {
    ready = false;
    console.error(`${command}: ${result.status !== 0 ? 'no disponible en PATH' : 'requiere el idioma spa de Tesseract'}`);
  } else {
    console.log(`${command}: disponible`);
  }
}
if (!ready) process.exitCode = 1;
