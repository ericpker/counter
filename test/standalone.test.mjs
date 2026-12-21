import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import '../tool/standalone.mjs';

test('the portable page embeds the same audio worklet for file URLs', async () => {
    const html = await readFile('build/Counter.html', 'utf8');
    const match = html.match(/data:text\/javascript;base64,([A-Za-z0-9+/=]+)/);
    assert.ok(match, 'Chrome needs a self-contained worklet URL when opening the file directly');
    assert.deepEqual(Buffer.from(match[1], 'base64'), await readFile('docs/meter.js'));
});
