import { FINGRE } from '../enhed.js';
import { BESKED, NAVN, rensTekst } from '../pakke.js';
import { h, toggle } from './dom.js';

const VIS = 12000, // så længe står en ny besked på skærmen, når feltet er lukket
  HUSK = 60; // så mange kan man læse tilbage

/**
 * Chatten med alle i rummet. Enter åbner feltet, og på en telefon gør knappen øverst.
 * Spillet kører videre imens, og rytteren bremser selv, når tastaturet eller tomlerne er optaget af at skrive (input.js). En controller styrer stadig.
 * Alt, de andre skriver, bliver sat ind som tekst og aldrig som HTML.
 */
export class Chat {
  constructor(ui) {
    this.ui = ui;
    this.g = ui.g;
    this.store = ui.store;
    this.aaben = false;
    this.antal = null;
    this.liste = h('div.linjer', { role: 'log', 'aria-label': 'Chat' });
    this.felt = h('input', {
      type: 'text',
      autocomplete: 'off',
      enterKeyHint: 'send',
      'aria-label': 'Message',
      onkeydown: (e) => {
        if (e.isComposing) return; // Enter vælger et ord i fx et japansk tastatur
        if (e.key === 'Enter') this.#enter();
        else if (e.key === 'Escape') this.luk();
      },
      // telefonens egen «færdig»-knap tager fokus. Skifter man bare vindue, bliver feltet stående
      onblur: (e) => document.hasFocus() && !this.el.contains(e.relatedTarget) && this.luk(),
    });
    this.el = h('div.chat', null, this.liste, this.felt);
    // et tryk på Mute må ikke tage fokus fra feltet
    this.el.addEventListener('pointerdown', (e) => e.target !== this.felt && e.preventDefault());
    addEventListener('pointerdown', (e) => this.aaben && !this.el.contains(e.target) && this.luk());
  }
  get til() {
    return this.store.data.snak !== false;
  }
  /** Kaldes, når antallet af spillere ændrer sig. null = ikke på nettet. */
  online(n) {
    this.antal = n;
    if (n === null) this.luk();
    if (this.aaben) this.#hjaelp();
  }
  aabn() {
    if (this.aaben || !this.til || this.g.mode !== 'play') return;
    if (this.antal === null) return this.ui.toast('The chat works when you are online with other players');
    this.aaben = this.g.input.skriver = true;
    this.g.input.keys.clear(); // en tast, der er holdt nede, må ikke styre videre
    this.el.classList.add('aaben');
    this.#trin();
    this.felt.focus({ preventScroll: true }); // i selve trykket, ellers viser telefonen ikke sit tastatur
    this.liste.scrollTop = this.liste.scrollHeight;
  }
  luk() {
    if (!this.aaben) return;
    this.aaben = this.g.input.skriver = false;
    if (!this.nyNavn) this.kladde = this.felt.value;
    this.el.classList.remove('aaben');
    this.felt.blur();
  }
  /** Første gang spørger feltet om et navn. */
  #trin() {
    this.nyNavn = !this.store.data.kaldenavn;
    this.felt.maxLength = this.nyNavn ? NAVN : BESKED;
    this.felt.value = this.nyNavn ? '' : (this.kladde ?? '');
    this.#hjaelp();
  }
  #hjaelp() {
    this.felt.placeholder = this.nyNavn
      ? 'First, pick a name the others will see'
      : this.antal > 1
        ? 'Write to everyone online'
        : 'Nobody else is online right now';
  }
  #enter() {
    if (this.nyNavn) {
      if (this.navn(this.felt.value)) this.#trin();
      return;
    }
    const t = rensTekst(this.felt.value, BESKED);
    if (t) {
      if (this.antal < 2) return this.#sig('Nobody else is online right now');
      const b = this.g.andre.sig(this.store.data.kaldenavn, t);
      if (!b) return this.#sig('Wait a moment before you write again');
      this.#linje(b, true);
    }
    this.felt.value = '';
    this.luk();
  }
  /** Gemmer navnet. Falsk, hvis der ikke er noget tilbage af det. */
  navn(s) {
    const n = rensTekst(s, NAVN);
    this.store.data.kaldenavn = n || undefined;
    this.store.save();
    return !!n;
  }
  /** b = {id, n, t} fra en anden, allerede renset (andre.js). */
  ind(b) {
    if (this.til) this.#linje(b);
  }
  #linje({ id, n, t }, mig = false) {
    const l = h(
      'p' + (mig ? '.mig' : ''),
      null,
      h('b', null, n),
      ' ',
      h('span', null, t),
      !mig && h('button', { tabIndex: -1, 'aria-label': `Mute ${n}`, onclick: () => this.#tavs(id, n) }, 'Mute'),
    );
    l.dataset.fra = mig ? '' : id;
    this.#ny(l);
  }
  /** En besked fra spillet selv. */
  #sig(t) {
    this.#ny(h('p.info', null, t));
  }
  #ny(l) {
    // læser man tilbage, bliver listen stående
    const nederst = this.liste.scrollHeight - this.liste.scrollTop - this.liste.clientHeight < 30;
    this.liste.append(l);
    while (this.liste.childElementCount > HUSK) this.liste.firstChild.remove();
    if (nederst || !this.aaben) this.liste.scrollTop = this.liste.scrollHeight;
    setTimeout(() => l.classList.add('gammel'), VIS);
  }
  #tavs(id, n) {
    this.g.andre.tavse.add(id);
    for (const l of [...this.liste.children]) if (l.dataset.fra === id) l.remove();
    this.#sig(`${n} is muted until they come back`);
  }
  /** Det, menuen viser under Other players. */
  menu() {
    return [
      h('span.lab', null, 'Your name in the chat'),
      h(
        'div.row',
        null,
        h('input', {
          type: 'text',
          value: this.store.data.kaldenavn ?? '',
          maxLength: NAVN,
          placeholder: 'No name yet',
          'aria-label': 'Your name in the chat',
          oninput: (e) => this.navn(e.target.value),
        }),
      ),
      h(
        'p',
        null,
        `${FINGRE ? 'Tap the speech bubble' : 'Press Enter'} while you ride to write to everyone online. Nobody moderates the chat, so do not share your full name, address or phone number.`,
      ),
      h(
        'div.row',
        null,
        toggle(
          'Chat',
          () => this.til,
          (v) => {
            this.store.data.snak = v;
            if (!v) this.liste.replaceChildren();
            this.vis();
            this.store.save();
          },
        ),
      ),
    ];
  }
  /** Knappen på telefonen er kun fremme, når der er nogen at skrive med. */
  vis() {
    this.ui.touch?.chat(this.til ? this.antal : null);
  }
}
