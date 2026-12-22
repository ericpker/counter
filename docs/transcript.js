// Keep the recognizer's original words next to an editable copy until the user decides.
export function setupTranscript(editor, parse, preview) {
    const field = editor.querySelector('textarea');
    const original = editor.querySelector('p');
    let heard = '';

    function update(event) {
        if (editor.hidden) return;
        const composing = event?.isComposing || event?.type === 'compositionstart';
        const reading = composing ? null : parse(field.value);
        const invalid = field.value.trim() !== '' && !reading && !composing;
        field.setAttribute('aria-invalid', String(invalid));
        original.hidden = !heard || field.value === heard;
        preview(reading);
    }
    field.addEventListener('input', update);
    field.addEventListener('compositionstart', update);
    field.addEventListener('compositionend', update);

    return {
        get active() { return !editor.hidden; },
        show(text) {
            heard = field.value = text;
            original.textContent = text ? 'Heard “' + text + '”' : '';
            editor.hidden = false;
            update();
        },
        clear() {
            editor.hidden = true;
            heard = field.value = original.textContent = '';
        },
    };
}

export function showChoices(reading, status, primary, alternative, { scrollToChoices = true } = {}) {
    primary.hidden = !reading;
    alternative.hidden = !reading || reading.alternative === null;
    if (!reading) {
        status.textContent = 'No clear count. Type a total or “add 6”.';
        return;
    }
    status.textContent = reading.warning || reading.calculation || 'Check the total before setting it.';
    primary.textContent = (reading.warning ? 'Use ' : 'Set to ') + reading.last;
    primary.classList.toggle('strong', !reading.warning);
    if (!alternative.hidden) alternative.textContent = 'Use ' + reading.alternative;
    // Showing the original words after a correction can push the choices off screen.
    if (scrollToChoices) primary.parentElement.scrollIntoView({ block: 'nearest' });
}

// Another speech result or keyboard edit can replace a visible action while
// the finger or key is still down. Only act on the option the user pressed.
export function onStableClick(button, current, act) {
    let press;
    button.addEventListener('pointerdown', () => { press = current(); });
    button.addEventListener('pointercancel', () => { press = undefined; });
    button.addEventListener('keydown', event => {
        if (!event.repeat && [' ', 'Enter'].includes(event.key)) press = current();
    });
    button.addEventListener('click', event => {
        const stale = press !== undefined && press !== current();
        press = undefined;
        if (stale) event.preventDefault();
        else act?.();
    });
}
