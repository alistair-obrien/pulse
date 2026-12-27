import { Component } from '../components/Component';
import googleLogo from '../assets/google.svg';
import '../styles/me.css';

export interface Setting {
    label: string;
    icon: string;
    value?: string | boolean;
    select: () => void;
}

export interface MeScreenModel {
    displayName: string;
    photo?: string;
    signedIn: boolean;
    editName: () => void;
    accountAction: () => void;
    connections: Setting[];
    preferences: Setting[];
    about: Setting;
}

function icon(name: string) {
    const element = document.createElement('i');
    element.className = 'ri-' + name;
    element.setAttribute('aria-hidden', 'true');
    return element;
}

function settingGroup(items: Setting[], title?: string) {
    const section = document.createElement('section');
    if (title) {
        const heading = document.createElement('h3');
        heading.textContent = title;
        section.append(heading);
    }
    const group = document.createElement('div');
    group.className = 'me-group';
    for (const item of items) {
        const button = document.createElement('button');
        button.onclick = item.select;
        button.append(icon(item.icon), item.label);
        const value = document.createElement('span');
        if (typeof item.value === 'boolean') {
            button.setAttribute('role', 'switch');
            button.setAttribute('aria-checked', String(item.value));
            value.className = 'me-switch';
            button.append(value);
        } else {
            value.textContent = item.value ?? '';
            button.append(value, icon('arrow-right-s-line'));
        }
        group.append(button);
    }
    section.append(group);
    return section;
}

export class MeScreen extends Component<MeScreenModel> {
    constructor() {
        super();
        this.root.className = 'me-screen';
    }

    protected render() {
        const m = this.model;
        const hero = document.createElement('header');
        hero.innerHTML = `<h2>Me</h2>
            <button class="me-profile" aria-label="Edit display name">
                <span class="me-avatar"></span>
                <span class="me-identity"><strong></strong><small></small></span>
                <i aria-hidden="true" class="ri-pencil-line"></i>
            </button>`;
        hero.querySelector('button')!.onclick = m.editName;
        hero.querySelector('strong')!.textContent = m.displayName || 'Your profile';
        hero.querySelector('small')!.textContent = m.signedIn ? 'Signed in with Google' : 'Local profile';
        const avatar = hero.querySelector('.me-avatar')!;
        if (m.photo) {
            const photo = document.createElement('img');
            photo.alt = '';
            photo.src = m.photo;
            avatar.append(photo);
        } else if (m.displayName) {
            avatar.textContent = Array.from(m.displayName)[0].toUpperCase();
        } else {
            avatar.append(icon('seedling-fill'));
        }

        const menu = document.createElement('div');
        menu.className = 'me-menu';
        const account = document.createElement('button');
        account.className = 'me-account';
        account.onclick = m.accountAction;
        if (m.signedIn) {
            account.append(icon('logout-box-r-line'), 'Sign out');
        } else {
            const logo = document.createElement('img');
            logo.src = googleLogo;
            logo.alt = '';
            account.append(logo, 'Sign in with Google');
        }
        menu.append(account, settingGroup(m.connections, 'Connections'),
            settingGroup(m.preferences, 'Preferences'), settingGroup([m.about]));

        const buttons = () => Array.from(this.root.querySelectorAll('button'));
        const focused = buttons().findIndex(button => button === document.activeElement);
        this.root.replaceChildren(hero, menu);
        buttons()[focused]?.focus({ preventScroll: true });
    }
}
