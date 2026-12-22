import { installModel, speechLanguage } from './recognition.js';

// The pinned Vosk worker mounts /vosk in IndexedDB and names a directory
// after the model URL. Other models and apps can share the same database.
function storedModel(remove) {
    const root = '/vosk/' + speechLanguage.model.replace(/\W/g, '_');
    const children = IDBKeyRange.bound(root + '/', root + '/\uffff');
    return new Promise((resolve, reject) => {
        const open = indexedDB.open('/vosk');
        let missing = false;
        open.onupgradeneeded = () => {
            // Inspecting Settings must not create a database or choose its schema.
            missing = true;
            open.transaction.abort();
        };
        open.onerror = () => missing ? resolve('missing') : reject(open.error);
        let blocked = false;
        open.onblocked = () => {
            blocked = true;
            reject(Error('Storage busy'));
        };
        open.onsuccess = () => {
            const db = open.result;
            try {
                if (blocked) return;
                const tx = db.transaction('FILE_DATA', remove ? 'readwrite' : 'readonly');
                const files = tx.objectStore('FILE_DATA');
                tx.onabort = () => reject(tx.error);
                if (remove) {
                    files.delete(children);
                    files.delete(root);
                    tx.oncomplete = () => resolve('missing');
                    return;
                }
                // Read only the names. Loading the full weights to display a status
                // would copy about 71 MB into the browser's main thread.
                const folder = files.getKey(root);
                const paths = files.getAllKeys(children);
                tx.oncomplete = () => {
                    if (!folder.result && !paths.result.length) return resolve('missing');
                    const ready = ['/extracted.ok', '/am/final.mdl', '/graph/Gr.fst', '/graph/HCLr.fst']
                        .every(name => paths.result.includes(root + name));
                    resolve(ready ? 'ready' : 'incomplete');
                };
            } catch (error) {
                reject(error);
            } finally {
                db.close();
            }
        };
    });
}

export async function hasStoredModel() {
    return await storedModel(false) === 'ready';
}

export function setupModelSettings(rememberModel, stopLive) {
    const el = id => document.getElementById(id);
    const dialog = el('settingsDialog');
    const status = el('modelStatus');
    const info = el('modelInfo');
    const action = el('modelAction');
    const prompt = el('removePrompt');
    const site = location.protocol === 'file:' ? 'this local page' : location.host;
    el('modelLocation').textContent = 'In this browser’s site data for ' + site + ' (IndexedDB).';
    let state;
    let task;

    function render(next, message) {
        state = next;
        status.textContent = message;
        prompt.hidden = next !== 'confirm';
        info.hidden = next !== 'missing';
        const label = {
            missing: 'Download model',
            ready: 'Remove model',
            incomplete: 'Remove model',
            error: 'Check again',
            downloading: 'Cancel download',
        }[next];
        action.hidden = !label;
        action.textContent = label || '';
        action.setAttribute('aria-describedby', next === 'missing' ? 'modelStatus modelInfo' : 'modelStatus');
        action.classList.toggle('strong', next === 'missing');
    }

    async function refresh(operation = 'check') {
        task?.abort();
        const request = task = new AbortController();
        const downloading = operation === 'download';
        const removing = operation === 'remove';
        let timeout;
        let failure;
        if (downloading) {
            render('downloading', 'Downloading and preparing English…');
            timeout = setTimeout(() => {
                if (request === task) refresh('timeout');
            }, 120000);
            try {
                await installModel(request.signal);
            } catch {
                failure = 'Download failed. Check your connection and free space, then retry.';
            } finally {
                clearTimeout(timeout);
            }
            if (request.signal.aborted) return;
        } else {
            render('checking', removing ? 'Removing model…' : 'Checking this browser…');
        }
        try {
            const result = await storedModel(removing);
            if (request.signal.aborted) return;
            rememberModel(result === 'ready');
            if (result === 'ready') render(result, 'Downloaded on this device.');
            else if (result === 'incomplete') render(result, 'Incomplete model. Remove it before downloading again.');
            else if (operation === 'timeout') render(result, 'Download timed out. Try again.');
            else if (operation === 'cancel') render(result, 'Download canceled.');
            else if (removing) render(result, 'Model removed.');
            else if (downloading) render(result, failure || 'Could not save the model. Check browser storage.');
            else render(result, 'Not downloaded.');
        } catch {
            if (request.signal.aborted) return;
            render('error', 'Could not access model storage. Check browser permissions and try again.');
        }
        if (downloading || removing) status.focus();
    }

    function close() {
        task?.abort();
        dialog.close();
    }

    el('settings').addEventListener('click', () => {
        stopLive();
        dialog.showModal();
        refresh();
    });
    el('closeSettings').addEventListener('click', close);
    action.addEventListener('click', () => {
        if (state === 'missing') refresh('download');
        else if (state === 'downloading') refresh('cancel');
        else if (state === 'ready' || state === 'incomplete') {
            render('confirm', 'Confirm removal');
            el('keepModel').focus();
        } else if (state === 'error') refresh();
    });
    el('keepModel').addEventListener('click', () => refresh());
    el('confirmRemove').addEventListener('click', () => {
        // Closing the dialog must not leave automatic reads enabled while deletion waits.
        rememberModel(false);
        refresh('remove');
    });
    dialog.addEventListener('cancel', event => {
        event.preventDefault();
        if (state === 'confirm') refresh();
        else close();
    });
    window.addEventListener('pagehide', () => { if (dialog.open) close(); });
}
