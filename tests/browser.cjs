const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    for(const width of [390,2560]){
      const page=await browser.newPage({viewport:{width,height:width===390?844:1080}});
      const errors=[];
      page.setDefaultTimeout(4500);
      page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
      page.on('dialog',d=>d.accept());
      await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<style>ha-card{display:block}body{font:14px Arial}</style>'}));
      await page.goto('http://localhost/');
      await page.addScriptTag({path:'intelligent-lighting-card.js'});
      await page.evaluate(()=>{
        window.calls=[];
        const states=Object.fromEntries(Array.from({length:12},(_,i)=>['light.test_'+i,{
          state:i<2?'on':i<10?'off':'unavailable',attributes:{friendly_name:'Lámpa '+i,supported_color_modes:['brightness']}
        }]));
        states['binary_sensor.motion']={attributes:{}};
        states['zone.home']={attributes:{},state:'1'};
        states['sensor.lux']={attributes:{unit_of_measurement:'lx'}};
        states['input_boolean.away']={attributes:{}};
        const el=window.card=document.createElement('intelligent-lighting-card');
        document.body.append(el);
        el.setConfig({});
        el.hass={states,config:{time_zone:'Europe/Budapest'},user:{id:'test',is_admin:true},
          services:{notify:{mobile_app_test:{}}},
          callWS:async v=>{calls.push(['WS',v]);},
          callService:async(...a)=>calls.push(a),
          callApi:async(...a)=>{calls.push(a);return a[0]==='GET'?[[{entity_id:'light.test_0',state:'on',last_changed:'2020-01-01T00:00:00Z'}]]:{};}};
      });
      const fit=async()=>assert.deepEqual(await page.evaluate(()=>[...card.shadowRoot.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&!e.closest('.scroll')).map(e=>[e.tagName,e.className,e.getBoundingClientRect().right])),[],'Page overflow '+width);
      const tab=t=>page.click('[data-tab='+t+']');
      await fit();
      assert.equal(await page.locator('.light').count(),12);
      assert.equal(await page.locator('.light:disabled').count(),2);
      await page.click('[data-filter=lost]');
      assert.equal(await page.locator('.light:visible').count(),2);
      await page.click('[data-filter=all]');
      await page.locator('.light').first().click();
      await page.click('.off');
      assert.deepEqual(await page.evaluate(()=>calls.map(x=>x[1])),['turn_off','turn_off']);
      await page.click('.allOn');
      assert.equal(await page.evaluate(()=>calls.at(-1)[2].entity_id.length),8);
      await page.locator('.rowbar input').nth(3).check();
      await page.click('.selOn');
      assert.deepEqual(await page.evaluate(()=>calls.at(-1)[2].entity_id),['light.test_3']);
      await page.click('.clear');
      await page.locator('.toolsBtn').first().click();
      await page.locator('.tools .quick button').first().click();
      assert.equal(await page.evaluate(()=>calls.at(-1)[1].sequence[2].delay.minutes),5);
      await tab('scenes');
      await page.fill('input[name=title]','Film');
      await page.locator('.fields select').first().selectOption('on');
      await page.locator('.fields input').first().fill('15');
      await page.click('form button');
      await page.locator('.sceneList button').first().click();
      assert.equal(await page.evaluate(()=>calls.at(-1)[2].brightness_pct),15);
      await fit();
      await tab('prefs');
      await page.fill('.extra>label input','36');
      await page.fill('[data-id="light.test_0"]','10');
      await page.selectOption('.columns','4');
      await page.locator('.ordering>div').nth(4).locator('button').first().click();
      await page.locator('.extra>button').click();
      await tab('home');
      assert.equal(await page.locator('.name').first().innerText(),'Lámpa 4');
      assert((await page.locator('.power').innerText()).includes('10 W'));
      await fit();
      await tab('stats');
      await page.waitForSelector('tbody tr');
      assert.equal(await page.locator('tbody tr').count(),12);
      await fit();
      for(const method of ['time','sunrise','sunset','lux','motion','away','notify','timeout','empty']){
        await tab('home');await tab('plan');
        await page.selectOption('[name=method]',method);
        const select={lux:'lux',motion:'sensor',away:'away',notify:'phone',empty:'phone'}[method];
        if(select)await page.selectOption('[name='+select+']',{index:1});
        await fit();
        await page.click('form button');
        await page.waitForSelector('output a');
      }
      const rules=await page.evaluate(()=>calls.filter(c=>c[0]==='POST'));
      assert.equal(rules.length,9);
      assert.equal(new Set(rules.map(c=>c[1] )).size,9);
      assert.equal(rules[0][2].triggers[0].at,'19:00:00');
      assert.equal(rules[0][2].conditions[0].weekday.length,7);
      await tab('home');
      await page.evaluate(()=>{
        const entry=calls.find(c=>c[0]==='POST'), key=entry[1].split('/').pop();
        const h=card.homeAssistant,api=h.callApi;
        h.states['automation.test']={state:'on',attributes:{id:key}};
        h.states['automation.unrelated']={state:'on',attributes:{id:'manual'}};
        h.callApi=async(method,url)=>url===entry[1]?entry[2]:api(method,url);
        card.hass=h;
      });
      await page.locator('.toolsBtn').first().click();
      await page.click('.tools:visible .pause');
      assert.deepEqual(await page.evaluate(()=>calls.at(-1)),['automation','turn_off',{entity_id:['automation.test'],stop_actions:false}]);
      await page.evaluate(()=>{card.homeAssistant.states['automation.test'].state='off';});
      await page.click('.tools:visible .pause');
      assert.deepEqual(await page.evaluate(()=>calls.at(-1)),['automation','turn_on',{entity_id:['automation.test']}]);
      await page.evaluate(()=>{card.hass={...card.homeAssistant,user:{id:'guest',is_admin:false}};});
      await tab('plan');
      assert(await page.isDisabled('form button'));
      assert.deepEqual(errors,[]);
      console.log(width,'OK');
      await page.close();
    }
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
