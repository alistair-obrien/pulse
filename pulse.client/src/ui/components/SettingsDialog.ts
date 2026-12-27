import '../styles/settings-dialog.css';

type Action = { label: string; run: () => void };

interface DialogOptions {
    title: string;
    message?: string;
    state?: 'busy' | 'error' | 'success';
    primary?: Action;
    dismiss?: string;
    onDismiss?: () => void;
    field?: HTMLInputElement;
}

/** Keep one native modal open across progress, retry and completion. */
export class SettingsDialog {
    private readonly dialog = document.createElement('dialog');
    private readonly form = document.createElement('form');

    constructor() {
        this.dialog.className = 'settings-dialog';
        this.dialog.setAttribute('aria-labelledby', 'settings-dialog-title');
        this.dialog.append(this.form);
    }

    show(options: DialogOptions) {
        const { state, title, message, primary, field } = options;
        const dismiss = () => {
            this.close();
            options.onDismiss?.();
        };
        this.dialog.oncancel = event => {
            event.preventDefault();
            dismiss();
        };
        this.form.onsubmit = event => {
            event.preventDefault();
            primary?.run();
        };
        this.form.replaceChildren();
        if (state) {
            const mark = document.createElement('span');
            mark.className = 'dialog-mark ' + state;
            mark.setAttribute('aria-hidden', 'true');
            const icon = document.createElement('i');
            icon.className = { busy: 'ri-loader-4-line', error: 'ri-cloud-off-line', success: 'ri-check-line' }[state];
            mark.append(icon);
            this.form.append(mark);
        }

        const heading = document.createElement('h2');
        heading.id = 'settings-dialog-title';
        heading.textContent = title;
        heading.setAttribute('aria-live', 'polite');
        this.form.append(heading);
        if (message) {
            const body = document.createElement('p');
            body.id = 'settings-dialog-message';
            body.textContent = message;
            this.form.append(body);
            this.dialog.setAttribute('aria-describedby', body.id);
        } else {
            this.dialog.removeAttribute('aria-describedby');
        }
        if (field) this.form.append(field);
        if (primary) {
            const button = document.createElement('button');
            button.type = 'submit';
            button.className = 'primary';
            button.textContent = primary.label;
            this.form.append(button);
        }
        if (options.dismiss || !primary) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = options.dismiss ?? 'Done';
            button.onclick = dismiss;
            this.form.append(button);
        }
        if (!this.dialog.open) {
            document.body.append(this.dialog);
            this.dialog.showModal();
        }
        (field ?? this.form.querySelector('button'))?.focus();
    }

    close() {
        this.dialog.close();
        this.dialog.remove();
    }
}
