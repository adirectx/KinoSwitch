const presets=['https://www.kinokino.win','https://ggpoisk.ru','https://sspoisk.ru','https://kinopoisk.vip','https://kinokino.vip'].map(url=>({name:new URL(url).hostname,url}));
const validPath=p=>typeof p==='string'&&/^\/(film|series)\/\d+\/?$/.test(p);
async function init(){const d=await chrome.storage.local.get(null);if(!d.schema3){await chrome.storage.local.set({sites:d.sites||presets,mode:d.mode||'auto',schema3:true});}if(!d.schema31)await chrome.storage.local.set({schema31:true,health:{},lastCheck:null,testPath:null});if(!d.schema32)await chrome.storage.local.set({schema32:true,health:{},lastCheck:null});await chrome.alarms.create('health',{periodInMinutes:15});}
chrome.runtime.onInstalled.addListener(()=>init());chrome.runtime.onStartup.addListener(()=>init());
async function probe(origin, path, timeout = 10000) {
  const start = performance.now();
  const result = {at: Date.now(), permission: null, state: 'unknown', code: null,
    type: null, redirected: null, ms: null, error: null};
  const signal = AbortSignal.timeout(timeout);
  const options = {method: 'GET', cache: 'no-store', credentials: 'omit', signal};
  let requested = false;
  try {
    const base = new URL(origin);
    if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password)
      throw new Error('InvalidSource');
    result.permission = await chrome.permissions.contains({origins: [base.protocol+'//'+base.hostname+'/*']});
    if (!result.permission) {
      result.state = 'permission';
      return result;
    }
    const url = new URL(path, base.origin);
    requested = true;
    let response;
    try {
      response = await fetch(url, {...options, redirect: 'follow'});
    } catch (error) {
      if (signal.aborted) throw error;
      result.error = error.name;
      // Fetch hides the hop that failed. A single independent probe can
      // establish that the initial endpoint sends a redirect.
      response = await fetch(url, {...options, redirect: 'manual'});
      if (response.type !== 'opaqueredirect' && !(response.status >= 300 && response.status < 400)) {
        response.body?.cancel().catch(()=>{});
        return result;
      }
    }
    result.type = response.type;
    result.code = response.status || null;
    result.redirected = response.redirected || response.type === 'opaqueredirect' ||
      (response.status >= 300 && response.status < 400);
    response.body?.cancel().catch(()=>{});
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400))
      result.state = 'redirect';
    else if (response.ok)
      result.state = /\/blocked\.html\/?$/i.test(new URL(response.url).pathname) ? 'restricted' : 'ok';
    else if (response.status >= 400) result.state = 'http';
  } catch (error) {
    result.state = signal.aborted ? 'timeout' : 'unknown';
    result.error = signal.aborted ? 'TimeoutError' : error.name;
  } finally {
    if (requested) result.ms = Math.round(performance.now() - start);

  }
  return result;
}

let queue = Promise.resolve();
function check(path) {
  const task = queue.then(async () => {
    const data = await chrome.storage.local.get(['sites']);
    const route = validPath(path) ? path : '/';
    const health = {};
    const sites = data.sites || [];
    console.info('[KinoSwitch] Начата проверка', sites.length);
    for (let offset = 0; offset < sites.length; offset += 4) {
      await Promise.all(sites.slice(offset, offset + 4).map(async (site,index) => {
        console.info('[KinoSwitch] Источник №', offset + index + 1);
        health[site.url] = await probe(site.url, route);
        console.info('[KinoSwitch] Результат источника №', offset + index + 1, health[site.url]);
      }));
    }
    await chrome.storage.local.set({health, lastCheck: Date.now(), testPath: route});
    return {health, path: route};
  });
  queue = task.catch(()=>{});
  return task;
}
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='health')check().catch(()=>{});});chrome.runtime.onMessage.addListener((m,s,reply)=>{if(m.type==='check'){check(m.path).then(reply,e=>reply({error:String(e)}));return true;}});

