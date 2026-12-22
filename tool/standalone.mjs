// All page code is embedded. Only optional speech recognition downloads a model and runtime.
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const read = name => readFile(new URL('../docs/' + name, import.meta.url), 'utf8');
const icon = 'data:image/svg+xml,' + encodeURIComponent(await read('icon.svg'));
// Chrome can reject blob worklet modules when the page is opened via file://.
const worklet = async name => 'data:text/javascript;base64,' + Buffer.from(await read(name)).toString('base64');
const scripts = await Promise.all(['inputs.js', 'english.js', 'recognition.js', 'microphone.js', 'stream.js',
    'models.js', 'transcript.js', 'clips.js', 'handsfree.js', 'counter.js'].map(read));
const source = scripts.join('\n')
    .replace(/^import .+;$/gm, '')
    .replace("new URL('meter.js', import.meta.url)", JSON.stringify(await worklet('meter.js')))
    .replace("new URL('pcm.js', import.meta.url)", JSON.stringify(await worklet('pcm.js')));
const html = (await read('index.html'))
    .replaceAll('"icon.svg"', '"' + icon + '"')
    .replace('<link rel="stylesheet" href="counter.css">', '<style>' + await read('counter.css') + '</style>')
    .replace('<script type="module" src="counter.js"></script>', () => '<script type="module">\n' + source + '</script>');
await mkdir('build', { recursive: true });
await writeFile('build/Counter.html', html);
