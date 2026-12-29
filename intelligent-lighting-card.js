const lightingVersion = '1.3.0';
const lightingTag = 'intelligent-lighting-card';

// Aggregate only intervals with a known state, using the HA time zone.
function lightingPeriods(now, zone) {
  const format = new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone, year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23'
  });
  const local = t => Date.parse(format.format(new Date(t)).replace(' ', 'T') + 'Z');
  const day = new Date(local(now));
  day.setUTCHours(0,0,0,0);
  const week = +day - ((day.getUTCDay()+6)%7)*86400000;
  const month = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 1);
  return [+day,week,month].map(target => {
    let t = target;
    for(let i=0;i<3;i++) t += target - local(t);
    return t;
  });
}

function lightingHours(rows, from, until) {
  let on = 0, known = 0;
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    const start=Math.max(from,Date.parse(row.last_changed));
    const end=Math.min(until,rows[i+1]?Date.parse(rows[i+1].last_changed):until);
    if(!(end>start) || !['on','off'].includes(row.state)) continue;
    known+=end-start;
    if(row.state==='on') on+=end-start;
  }
  return {hours: known ? on/3600000 : null, incomplete:known<until-from};
}

function lightingRule(v) {
  const valid=(id,domain)=>new RegExp('^'+domain+'[.][a-z0-9_]+$').test(id);
  if(!valid(v.lamp,'light')||!v.days.length) throw Error('Válassz lámpát és legalább egy napot.');
  if(!['time','sunrise','sunset','motion','lux','notify','away','timeout','empty'].includes(v.method)) throw Error('Hibás indítás.');
  const trigger={trigger:'time',at:v.time+':00'};
  const actions=[];
  const on={action:'light.turn_on',target:{entity_id:v.lamp}};
  const off={action:'light.turn_off',target:{entity_id:v.lamp}};
  const conditions=[{condition:'time',weekday:v.days}];
  if(v.dim && v.level>0)on.data={brightness_pct:v.level};
  if(['sunrise','sunset'].includes(v.method)){
    delete trigger.at;
    Object.assign(trigger,{trigger:'sun',event:v.method,offset:v.offset*60});
  }
  if(v.method==='motion'){
    if(!valid(v.sensor,'binary_sensor'))throw Error('Válassz mozgásérzékelőt.');
    delete trigger.at;
    Object.assign(trigger,{trigger:'state',entity_id:v.sensor,from:'off',to:'on'});
    if(v.night)conditions.push({condition:'state',entity_id:'sun.sun',state:'below_horizon'});
  }
  if(v.method==='lux'){
    if(!valid(v.lux,'sensor'))throw Error('Válassz fényérzékelőt.');
    delete trigger.at;
    Object.assign(trigger,{trigger:'numeric_state',entity_id:v.lux,below:v.threshold,for:{minutes:2}});
  }
  if(v.method==='empty'){
    if(!/^mobile_app_[a-z0-9_]+$/.test(v.phone))throw Error('Válassz értesítési célt.');
    const empty={condition:'state',entity_id:'zone.home',state:'0'};
    const lit={condition:'state',entity_id:v.lamp,state:'on'};
    conditions.push(empty,lit);
    actions.push({action:'notify.'+v.phone,data:{message:v.name+' világít, miközben a Home Assistant szerint senki sincs otthon.'}});
  }else if(['timeout','notify'].includes(v.method)){
    delete trigger.at;
    Object.assign(trigger,{trigger:'state',entity_id:v.lamp,to:'on',for:{minutes:v.minutes}});
    if(v.method==='notify'){
      if(!/^mobile_app_[a-z0-9_]+$/.test(v.phone))throw Error('Válassz értesítési célt.');
      actions.push({action:'notify.'+v.phone,data:{message:v.lamp+' már '+v.minutes+' perce világít.'}});
    }else actions.push(off);
  }else if(v.method==='away'){
    if(!valid(v.away,'input_boolean'))throw Error('Válassz külön távolléti segédkapcsolót.');
    const away={condition:'state',entity_id:v.away,state:'on'};
    conditions.push(away);
    actions.push({delay:{minutes:'{{ range(0, 31) | random }}'}},away,
      {condition:'state',entity_id:v.lamp,state:'off'},on,{delay:{minutes:v.minutes}},off);
  }else actions.push(v.operation==='off'?off:on);
  return {alias:'Világítás · '+v.name+' · '+v.label+' · '+v.days.map(d=>({mon:'H',tue:'K',wed:'Sze',thu:'Cs',fri:'P',sat:'Szo',sun:'V'})[d]).join(', '),
    description:'Intelligens világításvezérlés',mode:'single',triggers:v.method==='empty'?
      [{trigger:'state',entity_id:'zone.home',to:'0',for:{minutes:2}},
       {trigger:'state',entity_id:v.lamp,to:'on',for:{minutes:2}}]:[trigger],conditions,actions};
}

const lightId = /^light[.][a-z0-9_]+$/;
const ruleId = /^lighting_[a-f0-9]{32}$/;

function lightingTimer(id, minutes) {
  if (!lightId.test(id) || ![5,15,30,60].includes(minutes)) throw Error('Hibás időzítő');
  return {type:'execute_script',variables:{lamp:id},sequence:[
    {condition:'state',entity_id:id,state:'on'},
    {variables:{since:"{{ states[lamp].last_changed.isoformat() }}"}},
    {delay:{minutes}},
    {condition:'template',value_template:"{{ is_state(lamp, 'on') and states[lamp].last_changed.isoformat() == since }}"},
    {action:'light.turn_off',target:{entity_id:id}}
  ]};
}

// Only accept complete single-lamp rules from this card. Reject broad targets.
function lightingOwner(rule, lamp) {
  if (!lightId.test(lamp) || rule?.description!=='Intelligens világításvezérlés' ||
      !Array.isArray(rule.actions) || !Array.isArray(rule.triggers) ||
      !Array.isArray(rule.conditions) || rule.use_blueprint) return false;
  let found=false;
  for (const step of [...rule.conditions,...rule.triggers,...rule.actions]) {
    if (!step || typeof step!=='object') return false;
    if (step.entity_id!=null) {
      if(typeof step.entity_id!=='string') return false;
      if(step.entity_id.startsWith('light.')){
        if(step.entity_id!==lamp)return false;
        found=true;
      }
    }
    if(step.trigger && ['time','sun','state','numeric_state'].includes(step.trigger))continue;
    if(step.condition && ['state','time','numeric_state'].includes(step.condition))continue;
    if(step.delay && Object.keys(step).length===1)continue;
    if(/^notify[.]mobile_app_[a-z0-9_]+$/.test(step.action) && !step.target)continue;
    if(!['light.turn_on','light.turn_off'].includes(step.action) ||
       step.target?.entity_id!==lamp || Object.keys(step.target).length!==1 ||
       Object.keys(step.data||{}).some(k=>k!=='brightness_pct'))return false;
    found=true;
  }
  return found;
}

function lightingOrder(items, settings) {
  const fav=new Set(settings.favorites||[]);
  const order=new Map((settings.order||[]).map((id,i)=>[id,i]));
  return [...items].sort((a,b)=>Number(fav.has(b.id))-Number(fav.has(a.id)) ||
    (order.get(a.id)??Infinity)-(order.get(b.id)??Infinity));
}

class IntelligentLightingCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this.rows = new Map();
    this.selected=new Set();
    this.timers=new Map();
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
        *{box-sizing:border-box}
        [hidden]{display:none!important}
        ha-card{color:#f6f3ef;background:linear-gradient(115deg,#101318e8,#151316ba);container-type:inline-size}
        nav,.summary,.week{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 18px}
        button,select,input{font:inherit;color:inherit;background:#20242a;border:1px solid #ffffff24;padding:10px 14px;border-radius:12px;cursor:pointer}
        button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid #ffce84}
        button:hover:not(:disabled){background-color:#ffffff18}
        button:disabled{opacity:.55;cursor:default}
        nav button[aria-pressed=true],form button,.extra>button{color:#261906;background:#ffd39a}
        nav button[aria-pressed=true]:hover,form button:hover,.extra>button:hover{background:#ffdfaf;color:#322619}
        nav ha-icon{--mdc-icon-size:19px;margin-right:4px}
        .summary button{background:#ffffff06;text-align:left;flex:1}
        .summary button[aria-pressed=true]{border-color:#ffce8499}
        .summary b{display:block;font-size:1.55rem;font-weight:550;margin-top:5px}
        .summary [data-filter=on] b{color:#ffd196}
        .summary .off{flex:none;align-self:center;color:#ffddad;text-align:center}
        .lights,.fields{grid-template-columns:repeat(auto-fill,minmax(min(100%,255px),1fr));gap:12px}
        .box{border-radius:16px;display:grid;grid-template-columns:minmax(0,1fr) 44px;background:#ffffff09;border:1px solid #ffffff20;overflow:hidden}
        .box[data-status=on]{border-color:#ffbe6966;background:linear-gradient(115deg,#b06a243d,#513e2626)}
        .box[data-status=lost]{border-style:dashed}
        .box img{width:100%;height:130px;object-fit:cover;grid-column:1/-1}
        .box button{border:none;background:none;min-height:82px;padding:12px;border-radius:0}
        .box .more{padding:0;color:#ddd;--mdc-icon-size:20px}
        .box .light[aria-pressed=true]{background:none}
        .state{display:block;margin-top:5px;opacity:.85}
        .fields{display:grid;margin:18px 0}
        .fields label,.extra>label{display:flex;flex-direction:column;gap:6px;max-width:100%;overflow-wrap:anywhere}
        .extra input,.extra select{color-scheme:dark;max-width:100%;min-width:0;accent-color:#ffc471}
        .extra input[type=checkbox]{align-self:start;width:18px;height:18px;vertical-align:middle}
        .extra p{line-height:1.55;color:#d4d7db;max-width:85ch}
        .scroll{overflow:auto}
        table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
        td,th{text-align:right;padding:12px;white-space:nowrap;border-bottom:1px solid #ffffff18}
        td:first-child,th:first-child{text-align:left}
        th{color:#ffd399}
        @container(max-width:650px){
          nav,.summary{display:grid;grid-template-columns:1fr 1fr}
          nav button,.summary button{font-size:.87rem;padding:10px 5px}
          .summary .off{grid-column:1/-1}
          .summary b{display:inline;margin-left:6px;font-size:1.1rem}
          .box button{min-height:65px}
          h2{font-size:1rem}
        }
        ha-card{display:flex;flex-direction:column;--tile:82px;--wide:255px}
        ha-card[data-size=compact]{--tile:56px;--wide:205px}
        ha-card[data-size=large]{--tile:106px;--wide:310px}
        .lights{grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--wide)),1fr));align-items:start}
        .box{min-width:0;grid-template-columns:minmax(0,1fr) 38px}
        .box .light{min-height:var(--tile);grid-template-columns:auto minmax(0,1fr) auto}
        .box[data-status=on]{box-shadow:inset 0 0 24px #ffb34619,0 0 16px #fcaf390e}
        .box[data-status=on] ha-icon{filter:drop-shadow(0 0 6px #ffc55b99)}
        .box[data-status=lost] .indicator{color:#ff7373;background:currentColor}
        .box[data-status=lost] .light{opacity:.82}
        .summary{align-items:stretch}
        .summary .master{display:flex;flex-direction:column;gap:6px;min-width:0}
        .summary .master button{min-width:0;flex:1 1 0;width:auto;overflow-wrap:anywhere;text-align:center;align-self:stretch;color:#ffddad;padding:9px}
        .bar,.quick,.ordering>div,.rowbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
        .bar{margin:0 0 14px;justify-content:space-between}
        .power{color:#ffdaa1;font-variant-numeric:tabular-nums}
        .rowbar,.tools{grid-column:1/-1;border-top:1px solid #ffffff13;padding:4px 12px;color:#cdc9c4;font-size:.84rem}
        .rowbar label{display:flex;align-items:center;gap:6px;cursor:pointer}
        .rowbar input{accent-color:#ffc780;width:17px;height:17px}
        .rowbar .toolsBtn{padding:6px;min-height:34px;margin-left:auto}
        .rowbar .toolsBtn:hover{color:#ffc881}
        .history,.remaining{white-space:pre-line;line-height:1.55}
        .remaining{color:#ffc881}
        .tools{padding:12px}
        .tools button,.ordering button{padding:7px;min-height:34px;border:1px solid #ffffff2a;border-radius:10px}
        .ordering span{flex:1;min-width:0;overflow-wrap:anywhere}
        .ordering>div{border-bottom:1px solid #ffffff16;padding:7px}
        .ordering [aria-pressed=true],.star{color:#ffcd79}
        .sceneList .quick{margin-bottom:10px}
        .sceneList button:first-child{color:#ffce81;overflow-wrap:anywhere}
        nav{order:10;justify-content:center;position:sticky;bottom:6px;z-index:2;background:#18191df7;border:1px solid #ffffff1a;border-radius:22px;padding:6px;margin:18px auto 0}
        nav button{border:0;background:transparent}
        .extra,.lights,.summary,.bar{min-width:0}
        .extra .fields label{min-width:0}
        .elapsed{font-variant-numeric:tabular-nums}
        @container(max-width:850px){.summary{display:grid;grid-template-columns:1fr 1fr}.summary .master{grid-column:1/-1;flex-direction:row}}
        @container(max-width:650px){
          nav{width:100%;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0}
          nav button{font-size:clamp(9px,2.6cqw,12px);padding:8px 0;overflow-wrap:anywhere}
          nav ha-icon{display:block;margin:0 auto 4px}
          .summary .master button{font-size:12px}
          .bar .quick button{padding:8px;font-size:12px}
          .lights{grid-template-columns:1fr!important}
          .heading{gap:4px}header{gap:5px}h2{overflow-wrap:anywhere}
        }
      
/* Casa Glass */
:host {
  --cg-surface: radial-gradient(ellipse at 23% -18%, #ffffff44, transparent 58%),
    linear-gradient(148deg, #303035ed, #141418ed 76%);
  --cg-gold: radial-gradient(ellipse at 25% -15%, #fff3cc66, transparent 58%),
    linear-gradient(145deg, #965f1d, #412506);
  --cg-rim: inset 0 2px 3px #ffffff65, inset 0 -4px 10px #0005,
    inset 0 0 0 3px #ffffff08, 0 5px 14px #0003;
}
button:focus-visible, input:focus-visible, select:focus-visible, summary:focus-visible {
  outline: 2px solid #ffdb97; outline-offset: -3px;
}
.lights .box, .summary > button, nav {
  background: var(--cg-surface); border: 1px solid #fff0d64d;
  border-radius: 26px; box-shadow: var(--cg-rim); color: #fffaf4;
}
.lights .box[data-status=on], nav button[aria-pressed=true] {
  background: var(--cg-gold); border-color: #ffda8b; color: #fff9eb;
  box-shadow: var(--cg-rim), inset 0 0 18px #ffce742e;
}

ha-card {
  width:100%; max-width:1540px; box-sizing:border-box; margin:0 auto;
  background: #11111655; border-color:transparent; box-shadow:none; backdrop-filter:none;
}
.lights .box[data-status=lost] { border-style:dashed; border-color:#edb09599; background:#19191de6; box-shadow:none; }
.lights .box[data-status=on] .light { color:#fff5df; }
.lights .box[data-status=on] .rowbar { color:#fff0d4; }
.box .light ha-icon { --mdc-icon-size:30px; }
.box .light { font-size:1.04rem; }
.summary > button { border-radius:21px; }
.summary button[aria-pressed=true] { border-color:#ffda8b; }
nav button { border-radius:20px; }
@container (min-width:651px) { .lights { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@container (min-width:980px) { .lights { grid-template-columns:repeat(4,minmax(0,1fr)); } }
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
    this.setupPanel();
  }

  setupPanel(){
    const root=this.shadowRoot;
    this.$=s=>root.querySelector(s);
    this.tab='home';
    this.filter='all';
    this.$('header').insertAdjacentHTML('afterend',`
      <nav aria-label="Világítás menü">
      <button data-tab="home"><ha-icon icon="mdi:lightbulb-group-outline"></ha-icon> Lámpák</button>
      <button data-tab="scenes"><ha-icon icon="mdi:palette-outline"></ha-icon> Jelenetek</button>
      <button data-tab="plan"><ha-icon icon="mdi:calendar-clock"></ha-icon> Időzítés</button>
      <button data-tab="stats"><ha-icon icon="mdi:chart-bar"></ha-icon> Statisztika</button>
      <button data-tab="prefs"><ha-icon icon="mdi:tune"></ha-icon> Beállítások</button>
      </nav>
      <div class="summary">
        <button data-filter="all">Összes <b></b></button>
        <button data-filter="on">Világít <b></b></button>
        <button data-filter="off">Kikapcsolva <b></b></button>
        <button data-filter="lost">Nem elérhető <b></b></button>
        <div class="master"><button class="allOn">Összes bekapcsolása</button><button class="off">Összes kikapcsolása</button></div>
      </div>
      <div class="bar">
        <span class="power"></span><div class="quick">
          <span class="count"></span><button class="selOn">Kijelöltek be</button>
          <button class="selOff">Kijelöltek ki</button><button class="clear">Kijelölés törlése</button>
        </div>
      </div>
      <div class="extra"></div>`);
    this.extra=this.$('.extra');
    for(const button of root.querySelectorAll('[data-tab]')) button.onclick=()=>{
      if(this.tab===button.dataset.tab)return;
      this.tab=button.dataset.tab;
      this.update();
      this.openTab();
    };
    for(const button of root.querySelectorAll('[data-filter]')) button.onclick=()=>{
      this.filter=button.dataset.filter;
      this.update();
    };
    this.$('.allOn').onclick=()=>this.bulk(true);
    this.$('.selOn').onclick=()=>this.bulk(true,true);
    this.$('.selOff').onclick=()=>this.bulk(false,true);
    this.$('.clear').onclick=()=>{this.selected.clear();this.update();};
    this.$('.off').onclick=()=>this.allOff();
  }

  updatePanel(items){
    this.items=items;
    const home=this.tab==='home';
    this.grid.hidden=this.$('.summary').hidden=this.$('.bar').hidden=!home;
    const cfg=this.settings();
    const columns=Number(cfg.columns);
    this.$('ha-card').dataset.size=cfg.density||'normal';
    this.grid.style.gridTemplateColumns=columns>0&&columns<=9?
      'repeat(auto-fit,minmax(min(100%,max(195px,calc((100% - '+(columns-1)*12+'px) / '+columns+'))),1fr))':'';
    for(const id of this.selected)if(!items.some(i=>i.id===id&&['on','off'].includes(i.state)))this.selected.delete(id);
    this.$('.count').textContent=this.selected.size+' kijelölve';
    this.$('.clear').disabled=!this.selected.size;
    this.$('.selOn').disabled=!!this.pending.size||!items.some(i=>i.state==='off'&&this.selected.has(i.id));
    this.$('.selOff').disabled=!!this.pending.size||!items.some(i=>i.state==='on'&&this.selected.has(i.id));
    this.$('.allOn').disabled=!!this.pending.size||!items.some(i=>i.state==='off');
    const on=items.filter(i=>i.state==='on');
    const watts=on.reduce((n,i)=>n+(Number(cfg.watts?.[i.id])||0),0);
    const missing=on.filter(i=>!cfg.watts?.[i.id]).length;
    this.$('.power').textContent='Becsült teljesítmény · '+(missing===on.length&&missing?'–':watts.toLocaleString('hu-HU'))+' W'+(missing?' · '+missing+' ismeretlen':'');
    this.extra.hidden=home;
    for(const b of this.shadowRoot.querySelectorAll('[data-tab]'))
      b.setAttribute('aria-pressed',String(b.dataset.tab===this.tab));
    const status=i=>['on','off'].includes(i.state)?i.state:'lost';
    for(const b of this.shadowRoot.querySelectorAll('[data-filter]')){
      const f=b.dataset.filter;
      b.querySelector('b').textContent=items.filter(i=>f==='all'||status(i)===f).length;
      b.setAttribute('aria-pressed',String(f===this.filter));
    }
    this.$('.off').disabled=!!this.pending.size||!items.some(i=>i.state==='on');
    for(const i of items){
      const row=this.rows.get(i.id);
      row.box.hidden=this.filter!=='all' && this.filter!==status(i);
      row.box.dataset.status=status(i);
      row.pick.checked=this.selected.has(i.id);
      row.pick.disabled=status(i)==='lost';
      row.pick.setAttribute('aria-label',i.name+' kijelölése');
      row.star.hidden=!cfg.favorites?.includes(i.id);
      row.toolsBtn.setAttribute('aria-label',i.name+' időzítő és szabályok');
      const available=i.state==='on'&&this.homeAssistant.user?.is_admin&&!this.timers.has(i.id);
      for(const b of row.tools.querySelectorAll('.quick button'))b.disabled=!available;
      row.more.setAttribute('aria-label',i.name+' részletei');
      const photo=this.config.photos?.[i.id];
      if(typeof photo==='string' && /^\/local\/[a-z0-9_/-]+\.(jpg|jpeg|png|webp)$/i.test(photo)){
        if(row.img.getAttribute('src')!==photo){row.img.hidden=false;row.img.src=photo;}
      }else row.img.hidden=true;
      const brightness=this.homeAssistant.states[i.id]?.attributes.brightness;
      if(i.state==='on' && typeof brightness==='number' && !this.pending.has(i.id))
        row.label.textContent+=' · '+Math.round(100*brightness/255)+'%';
    }
  }

  connectedCallback(){
    clearInterval(this.interval);
    this.interval=setInterval(()=>this.clock(),1000);
  }
  disconnectedCallback(){clearInterval(this.interval);}
  clock(){
    if(!this.homeAssistant || this.tab!=='home')return;
    const now=Date.now();
    for(const [id,row] of this.rows){
      const s=this.homeAssistant.states[id];
      const elapsed=Math.floor((now-Date.parse(s?.last_changed))/1000);
      const time=n=>[Math.floor(n/3600),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');
      const timer=this.timers.get(id);
      if(timer && (timer.until<=now || s?.state!=='on' || s.last_changed!==timer.changed))this.timers.delete(id);
      row.elapsed.textContent=s?.state==='on'&&elapsed>=0?' · '+time(elapsed):'';
      row.remaining.textContent=this.timers.has(id)?'Leállítás · '+time(Math.ceil((timer.until-now)/1000)):'';
      row.remaining.hidden=!row.remaining.textContent;
    }
  }

  saveOptions(changes){
    try{
      localStorage.setItem(this.key(),JSON.stringify({...this.settings(),...changes}));
      this.update();
      return true;
    } catch {this.notice.textContent='A helyi mentés sikertelen.';return false;}
  }

  async bulk(on,selected=false){
    const targets=this.items.filter(i=>i.state===(on?'off':'on')&&(!selected||this.selected.has(i.id)));
    const ids=targets.map(i=>i.id);
    if(!ids.length||this.pending.size)return;
    const names=targets.map(i=>i.name).join(', ');
    if(!confirm((on?'Felkapcsolás':'Lekapcsolás')+' · '+ids.length+' db, a csoportok tagjaival együtt\n'+names+'\nFolytatod?'))return;
    this.error=undefined;
    ids.forEach(id=>this.pending.add(id));this.update();
    try{await this.homeAssistant.callService('light',on?'turn_on':'turn_off',{entity_id:ids});}
    catch{this.error='A közös kapcsolás sikertelen. Ellenőrizd a lámpákat.';}
    finally{ids.forEach(id=>this.pending.delete(id));this.update();}
  }
  allOff(){return this.bulk(false);}

  showTools(item){
    const id=item.id, row=this.rows.get(id), area=row.tools;
    const open=area.hidden;
    for(const other of this.rows.values())other.tools.hidden=true;
    if(!open)return;
    area.hidden=false;
    area.innerHTML=`<div class="history">Előzmények lekérése…</div>
      <p>Leállítás ennyi perc múlva</p><div class="quick"></div>
      <p class="timerinfo"></p><button class="pause">Automatizálások ellenőrzése</button>
      <p class="rules" role="status"></p>`;
    const h=this.homeAssistant;
    const info=area.querySelector('.timerinfo');
    const history=area.querySelector('.history');
    for(const duration of [5,15,30,60]){
      const btn=document.createElement('button');
      btn.textContent=duration+' p';
      btn.disabled=!h.user?.is_admin||h.states[id]?.state!=='on'||this.timers.has(id);
      btn.onclick=()=>{
        const s=this.homeAssistant.states[id];
        if(s?.state!=='on'||this.timers.has(id)||!confirm(item.name+' lekapcsolása '+duration+' perc múlva?'))return;
        const timer={changed:s.last_changed,until:Date.now()+duration*60000};
        this.timers.set(id,timer);this.clock();
        for(const b of area.querySelectorAll('.quick button'))b.disabled=true;
        info.textContent='A közbeni ki- és visszakapcsolás érvényteleníti az időzítőt.';
        this.homeAssistant.callWS(lightingTimer(id,duration)).catch(()=>{
          info.textContent='Nem igazolható az időzítő. Ellenőrizd a lámpát.';
          this.notice.textContent=info.textContent;
        }).finally(()=>{
          if(this.timers.get(id)===timer)this.timers.delete(id);
          this.clock();
        });
      };
      area.querySelector('.quick').append(btn);
    }
    if(!h.user?.is_admin)info.textContent='Rendszergazdai jogosultság szükséges.';
    else if(h.states[id]?.state!=='on')info.textContent='Az időzítőhöz kapcsold fel a lámpát.';
    const pause=area.querySelector('.pause');
    pause.hidden=!h.user?.is_admin;
    pause.onclick=()=>this.manageRules(item,pause,area.querySelector('.rules'));
    const since=new Date(Date.now()-31*86400000).toISOString();
    h.callApi('GET','history/period/'+since+'?no_attributes&filter_entity_id='+encodeURIComponent(id)).then(data=>{
      const events=(data[0]||[]).filter(r=>r.entity_id===id&&r.last_changed).reverse();
      const last=state=>{
        const date=events.find(e=>e.state===state)?.last_changed;
        return date?new Date(date).toLocaleString('hu-HU',{timeZone:h.config.time_zone}):'–';
      };
      history.textContent='Legutóbbi naplózott állapotok (31 nap)\nBe · '+last('on')+'\nKi · '+last('off');
    }).catch(()=>history.textContent='Nem érhető el az előzmény.');
  }

  async manageRules(item,button,output){
    if(button.disabled||!this.homeAssistant.user?.is_admin)return;
    button.disabled=true;
    output.textContent='Kapcsolódó szabályok keresése…';
    try{
      const h=this.homeAssistant, saved=this.settings().paused?.[item.id]||[];
      const resume=saved.length>0;
      const matches=[];
      for(const [id,state] of Object.entries(h.states)){
        const key=state.attributes?.id;
        if(!id.startsWith('automation.')||!ruleId.test(key)||
           (resume?!saved.includes(key):state.state!=='on'))continue;
        const rule=await h.callApi('GET','config/automation/config/'+key);
        if(lightingOwner(rule,item.id)&&state.state===(resume?'off':'on'))
          matches.push({id,key,name:rule.alias});
      }
      const verb=resume?'Visszakapcsolás':'Szüneteltetés';
      if(!matches.length){
        output.textContent='Nincs módosítható saját szabály.';
        if(resume && saved.every(k=>Object.values(h.states).some(s=>s.attributes?.id===k&&s.state==='on'))){
          this.saveOptions({paused:{...this.settings().paused,[item.id]:[]}});
          output.textContent='A szabályok már aktívak.';
        }
        return;
      }
      if(!confirm(verb+' · '+item.name+'\n'+matches.map(m=>m.name).join('\n')+'\nCsak a felsorolt szabályok változnak.')){output.textContent='Megszakítva.';return;}
      const keys=matches.map(m=>m.key);
      if(!resume&&!this.saveOptions({paused:{...this.settings().paused,[item.id]:keys}}))throw Error();
      const payload={entity_id:matches.map(m=>m.id)};
      if(!resume)payload.stop_actions=false;
      await h.callService('automation',resume?'turn_on':'turn_off',payload);
      if(resume)this.saveOptions({paused:{...this.settings().paused,[item.id]:saved.filter(k=>!keys.includes(k))}});
      output.textContent=verb+' elküldve · '+matches.length+' szabály.';
      button.textContent=resume?'Automatizálások ellenőrzése':'Automatizálások folytatása';
    }catch{output.textContent='Ellenőrizd a szabályokat az Automatizálások menüben.';}
    finally{button.disabled=false;}
  }
  scenes(){
    const area=this.extra;
    area.innerHTML=`<h3>Jelenetek</h3><div class="sceneList"></div>
      <form><h3>Jelenet szerkesztése</h3>
      <label>Név <input name="title" required maxlength="45" placeholder="Például Mozizás"></label>
      <p>A kihagyott lámpák állapota nem változik. A jelenetek ezen az eszközön maradnak.</p>
      <div class="fields"></div><button>Jelenet mentése</button> <output></output></form>`;
    const form=area.querySelector('form'), rows=new Map(), output=form.querySelector('output');
    const list=area.querySelector('.sceneList');
    const options=this.settings().scenes||[];
    const dim=id=>this.homeAssistant.states[id]?.attributes.supported_color_modes?.some(m=>!['onoff','unknown'].includes(m));
    for(const item of this.items){
      const label=document.createElement('label');
      label.textContent=item.name;
      const select=document.createElement('select');
      for(const [text,value] of [['Kihagyás','skip'],['Felkapcsolás','on'],['Lekapcsolás','off']])
        select.add(new Option(text,value));
      const level=document.createElement('input');
      level.type='number';level.min=1;level.max=100;level.placeholder='Fényerő (%)';
      level.setAttribute('aria-label',item.name+' fényerő (%)');
      select.onchange=()=>{level.hidden=level.disabled=select.value!=='on'||!dim(item.id);};
      select.onchange();
      label.append(select,level);rows.set(item.id,{select,level});
      form.querySelector('.fields').append(label);
    }
    const title=form.elements.namedItem('title');
    let editing=-1;
    options.forEach((scene,index)=>{
      const group=document.createElement('div');
      group.className='quick';
      const action=(text,run)=>{
        const b=document.createElement('button');b.textContent=text;b.onclick=run;group.append(b);
      };
      action('▶ '+scene.name,()=>this.applyScene(scene));
      action('Szerkesztés',()=>{
        editing=index;title.value=scene.name;output.textContent='';
        for(const [id,{select,level}] of rows){
          const saved=scene.lights.find(i=>i.id===id);
          select.value=saved?.state||'skip';select.onchange();level.value=saved?.level||'';
        }
        title.focus();
      });
      action('Törlés',()=>{
        if(confirm('Törlöd ezt a jelenetet? '+scene.name)&&
           this.saveOptions({scenes:options.filter((_,i)=>i!==index)}))this.scenes();
      });
      list.append(group);
    });
    form.onsubmit=e=>{
      e.preventDefault();
      const name=title.value.trim(), lights=[];
      for(const [id,{select,level}] of rows)if(select.value!=='skip')
        lights.push({id,state:select.value,level:level.disabled?null:level.valueAsNumber||null});
      if(!name||!lights.length){output.textContent='Adj meg nevet és legalább egy lámpát.';return;}
      if(options.some((s,i)=>i!==editing&&s.name===name)){output.textContent='Ez a név már foglalt.';return;}
      const next=[...options];
      next[editing<0?next.length:editing]={name,lights};
      if(this.saveOptions({scenes:next}))this.scenes();
    };
  }

  async applyScene(scene){
    if(this.pending.size)return;
    const valid=scene.lights.filter(x=>lightId.test(x.id)&&this.rows.has(x.id)&&
      ['on','off'].includes(x.state)&&['on','off'].includes(this.homeAssistant.states[x.id]?.state));
    const skipped=scene.lights.length-valid.length;
    if(!valid.length){this.notice.textContent='A jelenethez nincs elérhető lámpa.';return;}
    const summary=valid.map(x=>this.items.find(i=>i.id===x.id).name+' · '+(x.state==='off'?'ki':x.level?x.level+'%':'be'));
    if(!confirm(scene.name+'\n'+summary.join('\n')+'\nKimarad: '+skipped+' db. Indítod?'))return;
    valid.forEach(x=>this.pending.add(x.id));this.error=undefined;this.update();
    try{
      const results=await Promise.allSettled(valid.map(x=>{
        const data={entity_id:x.id};
        if(x.state==='on'&&Number.isInteger(x.level)&&x.level>0&&x.level<=100)data.brightness_pct=x.level;
        return this.homeAssistant.callService('light','turn_'+x.state,data);
      }));
      if(results.some(r=>r.status==='rejected'))this.error='A jelenet egyes lámpái nem válaszoltak.';
    }finally{valid.forEach(x=>this.pending.delete(x.id));this.update();}
  }

  layout(settings){
    const area=this.extra;
    area.insertAdjacentHTML('beforeend',`<h3>Elrendezés</h3>
      <div class="fields"><label>Kártyaméret<select class="density">
        <option value="compact">Kompakt</option><option value="normal">Normál</option><option value="large">Nagy</option>
      </select></label><label>Oszlopok monitoron<select class="columns"></select></label></div>
      <p>A csillaggal jelölt kedvencek kerülnek előre. A nyilak a csoporton belüli sorrendet módosítják. Az elrendezés azonnal mentődik.</p>
      <div class="ordering"></div>`);
    const cols=area.querySelector('.columns'),size=area.querySelector('.density');
    for(let i=0;i<=9;i++)cols.add(new Option(i?String(i):'Automatikus',String(i)));
    cols.value=settings.columns||0;size.value=settings.density||'normal';
    cols.onchange=()=>this.saveOptions({columns:Number(cols.value)});
    size.onchange=()=>this.saveOptions({density:size.value});
    const render=()=>{
      const list=area.querySelector('.ordering'),fav=new Set(this.settings().favorites||[]);
      list.replaceChildren();
      this.items.forEach((item,index)=>{
        const row=document.createElement('div');
        row.innerHTML='<span></span><button>★</button><button>↑</button><button>↓</button>';
        row.querySelector('span').textContent=item.name;
        const [star,up,down]=row.querySelectorAll('button');
        star.setAttribute('aria-pressed',String(fav.has(item.id)));
        star.setAttribute('aria-label',item.name+' kedvenc');
        star.onclick=()=>{
          if(fav.has(item.id))fav.delete(item.id);else fav.add(item.id);
          this.saveOptions({favorites:[...fav]});render();
        };
        for(const [b,d] of [[up,-1],[down,1]]){
          b.setAttribute('aria-label',item.name+(d<0?' fel':' le'));
          const other=this.items[index+d];
          b.disabled=!other||fav.has(other.id)!==fav.has(item.id);
          b.onclick=()=>{
            const order=this.items.map(i=>i.id);
            [order[index],order[index+d]]=[order[index+d],order[index]];
            this.saveOptions({order});render();
          };
        }
        list.append(row);
      });
    };
    render();
  }

  openTab(){
    this.extra.replaceChildren();
    if(this.tab==='scenes')this.scenes();
    if(this.tab==='stats') this.stats();
    if(this.tab==='prefs') this.prefs();
    if(this.tab==='plan') this.planner();
  }

  prefs(){
    const area=this.extra;
    area.innerHTML=`<h3>Fogyasztás becslése</h3>
      <p>A névleges teljesítményt és az áramdíjat ezen az eszközön, a saját felhasználódhoz mentjük. Csoportok helyett az egyedi lámpákhoz adj meg wattértéket.</p>
      <label>Áramdíj (Ft/kWh) <input type="number" step="any" min="0" max="10000"></label>
      <div class="fields"></div><button>Mentés</button> <output></output>`;
    const settings=this.settings();
    area.querySelector('input').value=settings.rate??'';
    for(const item of this.items){
      const label=document.createElement('label');
      label.textContent=item.name+' (W) ';
      const input=document.createElement('input');
      input.type='number'; input.step='any'; input.min=0; input.max=50000;
      input.dataset.id=item.id;
      input.value=settings.watts?.[item.id]??'';
      label.append(input);area.querySelector('.fields').append(label);
    }
    area.querySelector('button').onclick=()=>{
      const values={rate:null,watts:{...this.settings().watts}};
      for(const field of area.querySelectorAll('input')){
        if(!field.reportValidity())return;
        if(field.dataset.id) values.watts[field.dataset.id]=field.valueAsNumber||null;
        else values.rate=field.value===''?null:field.valueAsNumber;
      }
      try{if(this.saveOptions(values))area.querySelector('output').textContent='Mentve';}
      catch{area.querySelector('output').textContent='A böngésző nem engedi a mentést.';}
    };
    this.layout(settings);
  }
  key(){return lightingTag+':'+this.homeAssistant.user.id;}
  settings(){try{return JSON.parse(localStorage.getItem(this.key()))||{};}catch{return {};}}
  async stats(){
    const area=this.extra;
    const request=this.request=Symbol();
    const settings=this.settings(), items=this.items;
    if(!items.length)return;
    const now=Date.now();
    const starts=lightingPeriods(now,this.homeAssistant.config.time_zone);
    area.textContent='Előzmények betöltése…';
    try{
      const data=await this.homeAssistant.callApi('GET','history/period/'+new Date(Math.min(...starts)).toISOString()+
        '?no_attributes&filter_entity_id='+encodeURIComponent(items.map(i=>i.id).join(','))+'&end_time='+new Date(now).toISOString());
      if(request!==this.request||this.tab!=='stats')return;
      const series=new Map(data.filter(r=>r.length).map(r=>[r[0].entity_id,r]));
      area.innerHTML='<div class="scroll"><table><thead><tr><th>Lámpa</th><th>Ma</th><th>Hétfőtől</th><th>Hónap</th><th>Havi kWh</th><th>Havi Ft</th></tr></thead><tbody></tbody></table></div><p>Üzemidő óra:perc formában. * Hiányos előzmény. A fogyasztás becslés a rögzített bekapcsolási idő és a beállított wattérték alapján. A fényerő hatását nem méri.</p><button>Frissítés</button>';
      area.querySelector('button').onclick=()=>this.stats();
      const number=n=>n==null?'–':n.toLocaleString('hu-HU',{maximumFractionDigits:3});
      const monthly=i=>lightingHours(series.get(i.id)||[],starts[2],now).hours??-1;
      const title=document.createElement('h3');
      title.textContent='Havi rangsor · rögzített üzemidő';
      area.prepend(title);
      for(const i of [...items].sort((a,b)=>monthly(b)-monthly(a))){
        const tr=area.querySelector('tbody').insertRow();
        tr.insertCell().textContent=i.name;
        const periods=starts.map(t=>lightingHours(series.get(i.id)||[],t,now));
        for(const p of periods){
          const m=Math.round(p.hours*60);
          tr.insertCell().textContent=p.hours==null?'–':Math.floor(m/60)+':'+String(m%60).padStart(2,'0')+(p.incomplete?'*':'');
        }
        const watts=settings.watts?.[i.id], month=periods[2];
        const kwh=watts&&month.hours!=null?watts*month.hours/1000:null;
        const star=month.incomplete&&kwh!=null?'*':'';
        tr.insertCell().textContent=number(kwh)+star;
        tr.insertCell().textContent=settings.rate!=null&&kwh!=null?number(kwh*settings.rate)+star:'–';
      }
    }catch{if(this.tab==='stats'&&request===this.request)area.textContent='Az előzmények nem érhetők el. Ellenőrizd a Recorder és az Előzmények beállításait.';}
  }
  planner(){
    const area=this.extra;
    area.innerHTML=`<h3>Új automatizálás</h3>
      <form><div class="fields">
      <label>Lámpa<select name="lamp" required></select></label>
      <label>Indítás<select name="method">
        <option value="time">Időpont</option><option value="sunset">Napnyugta</option>
        <option value="sunrise">Napkelte</option><option value="motion">Mozgás</option>
        <option value="lux">Sötétedés</option><option value="timeout">Automatikus lekapcsolás</option>
        <option value="notify">Hosszan égő lámpa jelzése</option><option value="empty">Égve maradt lámpa távollétkor</option><option value="away">Jelenlétszimuláció</option>
      </select></label>
      <label data-for="time away">Időpont<input type="time" name="time" required value="19:00"></label>
      <label data-for="sunrise sunset">Eltolás (perc)<input name="offset" type="number" min="-180" max="180" required value="0"></label>
      <label data-for="motion">Mozgásérzékelő<select name="sensor" required></select></label>
      <label data-for="motion"><input name="night" type="checkbox" checked> Csak sötétben, napnyugta után</label>
      <label data-for="lux">Fényérzékelő<select name="lux" required></select></label>
      <label data-for="lux">Legalább 2 percig ez alatt (lx)<input name="threshold" type="number" required min="1" max="100000" value="50"></label>
      <label data-for="away">Távolléti kapcsoló<select name="away" required></select></label>
      <label data-for="timeout notify away">Időtartam (perc)<input name="minutes" type="number" min="1" max="1440" required value="30"></label>
      <label data-for="notify empty">Telefon<select name="phone" required></select></label>
      <label data-for="time sunrise sunset motion lux">Művelet<select name="operation"><option value="on">Felkapcsolás</option><option value="off">Lekapcsolás</option></select></label>
      <label class="dim">Fényerő (%) · 0 = alapérték<input name="level" type="number" min="0" max="100" required value="0"></label>
      </div>
      <div class="week">${['H','K','Sze','Cs','P','Szo','V'].map((day,i)=>'<label><input type="checkbox" checked name="weekday" value="'+['mon','tue','wed','thu','fri','sat','sun'][i]+'"> '+day+'</label>').join('')}</div>
      <p data-for="empty">A zone.home létszáma alapján. Két perccel az utolsó személy távozása vagy a lámpa felkapcsolása után jelez. Ellenőrizd a személyek követését.</p>
      <p data-for="away">A megadott időtől 0–30 perc véletlen késéssel kapcsol fel, ha a távolléti kapcsoló aktív és a lámpa nem ég. A megadott időtartam után lekapcsolja a lámpát.</p>
      <p>A napok az indítás pillanatára vonatkoznak. A késleltetést újraindítás vagy az automatizálások újratöltése megszakíthatja. A mentés új szabályt hoz létre. A meglévőket az Automatizálások alatt szerkesztheted.</p>
      <button type="submit">Új szabály mentése</button> <output role="status"></output></form>`;
    const form=area.querySelector('form'), fields=form.elements;
    const add=(key,value,label)=>fields.namedItem(key).add(new Option(label,value));
    for(const i of this.items)add('lamp',i.id,i.name);
    for(const k of ['sensor','lux','away','phone'])add(k,'','Válassz…');
    for(const [id,s] of Object.entries(this.homeAssistant.states)){
      const name=s.attributes.friendly_name||id;
      if(id.startsWith('binary_sensor.'))add('sensor',id,name);
      if(id.startsWith('sensor.') && s.attributes.unit_of_measurement==='lx')add('lux',id,name);
      if(id.startsWith('input_boolean.'))add('away',id,name);
    }
    for(const n of Object.keys(this.homeAssistant.services.notify||{}))
      if(n.startsWith('mobile_app_'))add('phone',n,n);
    const get=k=>fields.namedItem(k).value;
    const show=()=>{
      const kind=get('method');
      const modes=this.homeAssistant.states[get('lamp')]?.attributes.supported_color_modes||[];
      const dim=modes.some(m=>!['onoff','unknown'].includes(m)) &&
        (kind==='away'||(!['notify','timeout','empty'].includes(kind)&&get('operation')==='on'));
      for(const row of form.querySelectorAll('[data-for],.dim')){
        row.hidden=row.dataset.for?!row.dataset.for.split(' ').includes(kind):!dim;
        for(const input of row.querySelectorAll('input,select'))input.disabled=row.hidden;
      }
    };
    show();
    form.onchange=show;
    const button=form.querySelector('button'), out=form.querySelector('output');
    if(!this.homeAssistant.user?.is_admin){
      button.disabled=true;out.textContent='A mentéshez rendszergazdai jogosultság kell.';
    }
    form.onsubmit=async e=>{
      e.preventDefault();
      if(button.disabled || !this.homeAssistant.user?.is_admin)return;
      try{
        const v=Object.fromEntries(new FormData(form));
        v.days=new FormData(form).getAll('weekday');
        v.dim=!fields.namedItem('level').disabled;
        v.name=fields.namedItem('lamp').selectedOptions[0].text;
        v.label=fields.namedItem('method').selectedOptions[0].text;
        if(v.time)v.label+=' '+v.time;
        if(v.operation)v.label+=v.operation==='off'?' · lekapcsolás':' · felkapcsolás';
        for(const k of ['minutes','offset','level','threshold'])v[k]=Number(get(k));
        if(v.method==='empty'&&!this.homeAssistant.states['zone.home'])throw Error('Hiányzik az otthoni zóna.');
        const rule=lightingRule(v);
        if(!confirm(rule.alias+'\nÚj, aktív Home Assistant-automatizálást hozol létre. Folytatod?'))return;
        button.disabled=true;
        const id='lighting_'+Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16).padStart(8,'0')).join('');
        await this.homeAssistant.callApi('POST','config/automation/config/'+id,rule);
        out.textContent='Mentve. ';
        const link=document.createElement('a');
        link.href='/config/automation/edit/'+id;link.textContent='Szabály megnyitása';out.append(link);
        button.textContent='Másik szabály';
        button.type='button';button.onclick=()=>this.planner();
      }catch(err){out.textContent=err.message||'A mentés nem igazolható. Ellenőrizd az Automatizálások listáját.';}
      finally{button.disabled=false;}
    };
  }

  static getStubConfig() { return {}; }

  setConfig(config) {
    if (config.entities !== undefined &&
        (!Array.isArray(config.entities) || config.entities.some(id => typeof id !== 'string' || !/^light[.][a-z0-9_]+$/.test(id)))) {
      throw new Error('Az entities mezőben light. kezdetű entitásazonosítókat adj meg.');
    }
    this.tab='home';
    this.selected.clear();
    this.filter='all';
    this.request=null;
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
    const items = lightingOrder([...new Set(ids)].map(id => ({
      id,
      name: typeof this.config.names?.[id] === 'string'
        ? this.config.names[id]
        : states[id]?.attributes.friendly_name ?? id,
      state: states[id]?.state,
    })).sort((a, b) => this.collator.compare(a.name, b.name) || this.collator.compare(a.id, b.id)),this.settings());

    const visible = new Set(items.map(item => item.id));
    for (const [id, row] of this.rows) {
      if (!visible.has(id)) {
        row.box.remove();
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
      if (row.box !== position) this.grid.insertBefore(row.box, position);
      position = row.box.nextElementSibling;
    }
    this.updatePanel(items);
    this.clock();
    this.notice.textContent = this.error ?? (items.length ? '' : 'Nincs megjeleníthető lámpa.');
  }

  createRow(id) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'light';
    button.innerHTML = '<ha-icon icon="mdi:lightbulb-outline"></ha-icon><span><span class="name"></span><span class="state"></span></span><span class="indicator" aria-hidden="true"></span>';
    button.addEventListener('click', () => this.toggle(id));
    const box=document.createElement('div');
    box.className='box';
    const img=document.createElement('img');
    img.hidden=true;
    img.alt='';
    img.onerror=()=>{img.hidden=true;};
    const more=document.createElement('button');
    more.type='button';
    more.className='more';
    more.innerHTML='<ha-icon icon="mdi:dots-horizontal"></ha-icon>';
    more.onclick=()=>this.dispatchEvent(new CustomEvent('hass-more-info',{
      bubbles:true,composed:true,detail:{entityId:id}
    }));
    box.append(img,button,more);
    const bar=document.createElement('div');
    bar.className='rowbar';
    bar.innerHTML='<label><input type="checkbox"> Kijelölés</label><span class="star">★</span><button class="toolsBtn">Időzítő · Szabályok</button>';
    const pick=bar.querySelector('input'),toolsBtn=bar.querySelector('button'),star=bar.querySelector('.star');
    pick.onchange=()=>{if(pick.checked)this.selected.add(id);else this.selected.delete(id);this.update();};
    const tools=document.createElement('div');
    tools.className='tools';tools.hidden=true;
    toolsBtn.onclick=()=>this.showTools(this.items.find(i=>i.id===id));
    const elapsed=document.createElement('span'),remaining=document.createElement('div');
    elapsed.className='elapsed';remaining.className='remaining';
    button.querySelector('.state').after(elapsed,remaining);
    box.append(bar,tools);
    const row = { box, img, more, button, pick, star, tools, toolsBtn,elapsed,remaining,name: button.querySelector('.name'), label: button.querySelector('.state') };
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
