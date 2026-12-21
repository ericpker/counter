// A portable copy for testing before Pages is enabled. No remote dependencies.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const read = name => readFile(new URL('../docs/' + name, import.meta.url), 'utf8');
const icon = 'data:image/svg+xml,' + encodeURIComponent(await read('icon.svg'));
const meter = JSON.stringify(await read('meter.js'));
const scripts = await Promise.all(['inputs.js', 'microphone.js', 'counter.js'].map(read));
const source = scripts.join('\n')
    .replace(/^import .+;$/gm, '')
    .replace("new URL('meter.js', import.meta.url)", 'meterUrl');
const meterUrl = "const meterUrl = URL.createObjectURL(new Blob([" + meter + "], { type: 'text/javascript' }));";
const html = (await read('index.html'))
    .replaceAll('"icon.svg"', '"' + icon + '"')
    .replace('<link rel="stylesheet" href="counter.css">', '<style>' + await read('counter.css') + '</style>')
    .replace('<script type="module" src="counter.js"></script>', () => '<script type="module">\n' + meterUrl + '\n' + source + '</script>');
await mkdir('build', { recursive: true });
await writeFile('build/Counter.html', html);
