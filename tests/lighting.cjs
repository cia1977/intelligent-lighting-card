const fs = require('node:fs');
const assert = require('node:assert/strict');
const path = require('node:path');
const src = fs.readFileSync(path.join(__dirname,'../intelligent-lighting-card.js'),'utf8');
const {lightingTimer, lightingOwner, lightingOrder, lightingPeriods, lightingHours, lightingRule, Card}=new Function(
  'HTMLElement','customElements','window','confirm',
  src+';return {lightingTimer,lightingOwner,lightingOrder,lightingPeriods,lightingHours,lightingRule,Card:IntelligentLightingCard};'
)(class {}, {get(){return true;}},{},()=>true);

const now=Date.parse('2026-03-29T22:00:00Z');
const start=lightingPeriods(now-1,'Europe/Budapest');
assert.equal((now-start[0])/3600000,23);
assert.equal(new Date(start[1]).toISOString(),'2026-03-22T23:00:00.000Z');
assert.equal(new Date(start[2]).toISOString(),'2026-02-28T23:00:00.000Z');
const fall=Date.parse('2026-10-25T23:00:00Z');
assert.equal(fall-lightingPeriods(fall-1,'Europe/Budapest')[0],25*3600000);
const rows=[{last_changed:'2026-03-28T22:00:00Z',state:'on'},
            {last_changed:'2026-03-29T01:00:00Z',state:'unavailable'},
            {last_changed:'2026-03-29T03:00:00Z',state:'off'}];
assert.deepEqual(lightingHours(rows,start[0],now),{hours:2,incomplete:true});
assert.equal(lightingHours([],start[0],now).hours,null);
const base={lamp:'light.konyha',name:'Konyha',label:'Teszt',operation:'on',days:['mon'],time:'20:15',
  dim:true,level:25,sensor:'binary_sensor.motion',night:true,lux:'sensor.lux',threshold:50,
  minutes:15,offset:-30,phone:'mobile_app_iphone',away:'input_boolean.away'};
const rule=(method,values={})=>lightingRule({...base,method,...values});
assert.equal(rule('time').triggers[0].at,'20:15:00');
assert.equal(rule('time',{dim:false}).actions[0].data,undefined);
assert.equal(rule('sunrise').triggers[0].offset,-1800);
assert.equal(rule('sunset',{operation:'off'}).actions[0].action,'light.turn_off');
assert.equal(rule('motion').conditions[1].state,'below_horizon');
assert.equal(rule('motion').actions[0].data.brightness_pct,25);
assert.equal(rule('lux').triggers[0].below,50);
assert.equal(rule('notify').actions[0].action,'notify.mobile_app_iphone');
assert.equal(rule('timeout').actions[0].action,'light.turn_off');
assert.equal(rule('away').actions.at(-1).action,'light.turn_off');
assert.throws(()=>rule('time',{days:[]}));
assert.throws(()=>rule('time',{lamp:'switch.pump'}));
assert.throws(()=>rule('notify',{phone:'all'}));
const names=['Előszoba bent','Előszoba kint','Előtér','Étkező','Konyha','Lépcső 1','Lépcső 2','Nappali TV','Pihenő','Vitrin','WC','Zuhanyzó'];
const items=names.map((name,i)=>({id:'light.l'+i,name,state:i===5||i===6?'unavailable':i<2?'on':'off'}));
assert.equal(rule('empty').triggers.length,2);
assert.equal(rule('empty').conditions[1].entity_id,'zone.home');
assert.equal(lightingOrder(items,{favorites:['light.l8'],order:['light.l4']})[0].id,'light.l8');
assert.equal(lightingOrder(items,{favorites:['light.l8'],order:['light.l4']})[1].id,'light.l4');
for(const k of ['time','sunrise','sunset','away','notify','empty','motion','lux','timeout']){
  assert(lightingOwner(rule(k),base.lamp),k);
  assert(!lightingOwner(rule(k),'light.other'));
}
const multi=rule('time');
multi.actions.push({action:'light.turn_on',target:{entity_id:'light.other'}});
assert(!lightingOwner(multi,base.lamp));
assert(!lightingOwner({...rule('time'),description:''},base.lamp));
assert.throws(()=>lightingTimer('switch.boiler',5));
assert.throws(()=>lightingTimer('light.konyha',0));
for(const minutes of [5,15,30,60]){
  const t=lightingTimer('light.konyha',minutes);
  assert.equal(t.sequence[2].delay.minutes,minutes);
  assert.equal(t.sequence.at(-1).target.entity_id,'light.konyha');
}
const stub=Object.create(Card.prototype);
const calls=[];
const filters=['all','on','off','lost'].map(filter=>({dataset:{filter},setAttribute(){},querySelector(){return this;}}));
Object.assign(stub,{config:{},tab:'home',filter:'lost',pending:new Set(),timers:new Map(),selected:new Set(),grid:{style:{}},extra:{},$:()=>({dataset:{}}),
  rows:new Map(items.map(i=>[i.id,{box:{dataset:{}},pick:{setAttribute(){}},toolsBtn:{setAttribute(){}},star:{},tools:{querySelectorAll:()=>[]},img:{},more:{setAttribute(){}}}])),
  homeAssistant:{states:Object.fromEntries(items.map(i=>[i.id,{state:i.state,attributes:{}}])),
  callService:async(...a)=>calls.push(a)},update(){}});
Object.defineProperty(stub,'shadowRoot',{value:{querySelectorAll:s=>s==='[data-filter]'?filters:[]}});
stub.updatePanel(items);
assert.deepEqual(filters.map(f=>f.textContent),[12,2,8,2]);
assert.equal([...stub.rows.values()].filter(r=>!r.box.hidden).length,2);
(async()=>{
  await stub.toggle('light.l5');
  assert.equal(calls.length,0);
  await stub.allOff();
  assert.deepEqual(calls,[['light','turn_off',{entity_id:['light.l0','light.l1']}]]);
  await stub.bulk(true);
  assert.deepEqual(calls[1][2].entity_id,items.filter(i=>i.state==='off').map(i=>i.id));
  stub.selected=new Set(['light.l3','light.l5','light.l1']);
  await stub.bulk(true,true);
  assert.deepEqual(calls[2][2].entity_id,['light.l3']);
  console.log('OK: 12 lights, unavailable devices, group control, 9 automation types, history and DST');
})().catch(err=>{console.error(err);process.exitCode=1;});
