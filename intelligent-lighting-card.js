const lightingVersion = '1.0.2';
const lightingTag = 'intelligent-lighting-card';

class IntelligentLightingCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.rows = new Map();
    this.pending = new Set();
    this.collator = new Intl.Collator('hu', { numeric: true });
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; color: var(--primary-text-color, #fff); }
        ha-card { background: rgba(15, 17, 21, .76); border: 1px solid rgba(255,255,255,.13);
          border-radius: 22px; padding: 18px; box-shadow: inset 0 1px 2px #ffffff18;
          backdrop-filter: blur(7px); }
        header { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:14px; }
        .heading { display:flex; align-items:center; gap:10px; min-width:0; }
        .brand-icon { display:grid; place-items:center; width:38px; height:38px; flex:none; border-radius:12px;
          color:#ffd58b; border:1px solid #ffc16b52;
          background:radial-gradient(circle at 35% 20%, #a9652673, #352414 80%);
          box-shadow:inset 0 1px 0 #ffffff1a; }
        .brand-icon ha-icon { --mdc-icon-size:22px; }
        h2 { font-size: 1.15rem; margin:0; }
        a { color:inherit; font-size:.85rem; text-decoration:underline; text-underline-offset:3px; }
        .lights { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%, 220px),1fr)); gap:9px; }
        .light { display:grid; grid-template-columns: auto 1fr auto; align-items:center; gap:10px;
          width:100%; min-height:59px; padding:9px 12px; border:1px solid #ffffff20; border-radius:16px;
          text-align:left; font:inherit; color:inherit; background:#ffffff0b; cursor:pointer; }
        .light[aria-pressed="true"] { color:#ffcb80; background:#ffae3220; border-color:#ffae3261; }
        .light:disabled { opacity:.62; cursor:default; }
        .name { display:block; overflow-wrap:anywhere; font-weight:600; }
        .state { font-size:.8rem; }
        .indicator { width:10px; height:10px; border-radius:50%; border:1px solid currentColor; }
        [aria-pressed="true"] .indicator { background:currentColor; }
        .notice { margin:10px 0 0; font-size:.85rem; }
        .notice:empty { display:none; }
        footer { margin-top:12px; text-align:right; font-size:.75rem; opacity:.72; }
      </style>
      <ha-card>
        <header>
          <div class="heading">
            <span class="brand-icon" aria-hidden="true"><ha-icon icon="mdi:lightbulb-on-outline"></ha-icon></span>
            <h2></h2>
          </div>
          <a href="/config/automation/dashboard">Automatizálások</a>
        </header>
        <div class="lights"></div>
        <p class="notice" role="status"></p>
        <footer aria-label="Kártyaverzió">v${lightingVersion}</footer>
      </ha-card>`;
    this.grid = this.shadowRoot.querySelector('.lights');
    this.notice = this.shadowRoot.querySelector('.notice');
  }

  static getStubConfig() { return {}; }

  setConfig(config) {
    if (config.entities !== undefined &&
        (!Array.isArray(config.entities) || config.entities.some(id => typeof id !== 'string' || !id.startsWith('light.')))) {
      throw new Error('Az entities mezőben light. kezdetű entitásazonosítókat adj meg.');
    }
    this.config = config;
    this.shadowRoot.querySelector('h2').textContent = config.title ?? 'Világítás';
    this.update();
  }

  set hass(value) {
    this.homeAssistant = value;
    this.update();
  }

  getCardSize() { return 1 + Math.ceil(Math.max(1, this.rows.size) / 2); }

  update() {
    if (!this.config || !this.homeAssistant) return;
    const states = this.homeAssistant.states;
    const ids = this.config.entities ?? Object.keys(states).filter(id => id.startsWith('light.'));
    const items = [...new Set(ids)].map(id => ({
      id,
      name: typeof this.config.names?.[id] === 'string'
        ? this.config.names[id]
        : states[id]?.attributes.friendly_name ?? id,
      state: states[id]?.state,
    })).sort((a, b) => this.collator.compare(a.name, b.name) || this.collator.compare(a.id, b.id));

    const visible = new Set(items.map(item => item.id));
    for (const [id, row] of this.rows) {
      if (!visible.has(id)) {
        row.button.remove();
        this.rows.delete(id);
      }
    }

    let position = this.grid.firstElementChild;
    for (const item of items) {
      const row = this.rows.get(item.id) ?? this.createRow(item.id);
      const on = item.state === 'on';
      row.name.textContent = item.name;
      row.button.setAttribute('aria-label', item.name);
      row.button.setAttribute('aria-pressed', String(on));
      row.button.disabled = this.pending.has(item.id) || !['on', 'off'].includes(item.state);
      row.label.textContent = this.pending.has(item.id) ? 'Kapcsolás…' :
        on ? 'Bekapcsolva' : item.state === 'off' ? 'Kikapcsolva' : 'Nem elérhető';
      if (row.button !== position) this.grid.insertBefore(row.button, position);
      position = row.button.nextElementSibling;
    }
    this.notice.textContent = this.error ?? (items.length ? '' : 'Nincs megjeleníthető lámpa.');
  }

  createRow(id) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'light';
    button.innerHTML = '<ha-icon icon="mdi:lightbulb-outline"></ha-icon><span><span class="name"></span><span class="state"></span></span><span class="indicator" aria-hidden="true"></span>';
    button.addEventListener('click', () => this.toggle(id));
    const row = { button, name: button.querySelector('.name'), label: button.querySelector('.state') };
    this.rows.set(id, row);
    return row;
  }

  async toggle(id) {
    const state = this.homeAssistant.states[id]?.state;
    if (this.pending.has(id) || !['on', 'off'].includes(state)) return;
    this.error = undefined;
    this.pending.add(id);
    this.update();
    try {
      await this.homeAssistant.callService('light', state === 'on' ? 'turn_off' : 'turn_on', { entity_id: id });
    } catch {
      this.error = 'A kapcsolás sikertelen. Ellenőrizd a lámpa kapcsolatát.';
    } finally {
      this.pending.delete(id);
      this.update();
    }
  }
}

if (!customElements.get(lightingTag)) {
  customElements.define(lightingTag, IntelligentLightingCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: lightingTag, name: 'Intelligens világításvezérlés', preview: true,
    description: 'Lámpák kapcsolása a Home Assistantban megadott nevekkel.' });
}
