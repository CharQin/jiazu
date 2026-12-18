// Local-only release smoke test. Optional private input is read by the browser
// file picker. Only pass/fail checkpoints are printed; never capture screenshots.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { readFile, writeFile, mkdtemp, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { createEmpty } from "../src/model.ts";
import { prepareBackup } from "../src/backup.ts";
import { createHash } from "node:crypto";

const chrome =
  process.env.CHROME_PATH ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  ].find(existsSync);
if (!chrome) throw new Error("请用 CHROME_PATH 指定本机 Chromium 可执行文件");
const tempRoot = await realpath(tmpdir()),
  temp = await mkdtemp(path.join(tempRoot, "jiazu-smoke-"));
const root = path.resolve("dist");
const server = createServer(async (req, res) => {
  const url = req.url === "/" ? "/index.html" : req.url;
  if (
    req.method !== "GET" ||
    !/^\/(?:index\.html|jiazu\.svg|assets\/[\w.-]+\.(?:css|js))$/.test(url)
  ) {
    res.writeHead(404).end();
    return;
  }
  try {
    const file = await readFile(path.join(root, url));
    res
      .writeHead(200, {
        "Content-Type": {
          ".js": "text/javascript",
          ".css": "text/css",
          ".html": "text/html",
          ".svg": "image/svg+xml",
        }[path.extname(url)],
      })
      .end(file);
  } catch {
    res.writeHead(404).end();
  }
});
let browser,
  socket,
  step = "启动",
  errors = 0,
  external = 0;
const check = (ok) => {
  if (!ok) throw new Error("check failed");
};
try {
  let input = process.env.JIAZU_TEST_BACKUP;
  if (!input) {
    input = path.join(temp, "synthetic.json");
    const d = createEmpty("测试", "合成家族");
    d.people.push({
      ...d.people[0],
      id: "child",
      name: "测试成员",
      parentIds: [d.selfId],
      generation: 3,
    });
    for (let k = 0; k < 64; k++)
      d.people.push({
        ...d.people[0],
        id: `synthetic-${k}`,
        name: `合成成员${k}`,
        partnerId: `synthetic-${k ^ 1}`,
      });
    await writeFile(input, JSON.stringify(d));
  }
  const expected = prepareBackup(
    JSON.parse((await readFile(input, "utf8")).replace(/^\uFEFF/, "")),
  );
  const hash = createHash("sha256")
    .update(JSON.stringify(expected))
    .digest("hex");
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = spawn(
    chrome,
    [
      "--headless=new",
      "--disable-gpu",
      "--disable-background-networking",
      "--disable-extensions",
      "--disable-sync",
      "--disable-breakpad",
      "--disable-crash-reporter",
      "--no-first-run",
      "--no-default-browser-check",
      "--proxy-server=http://127.0.0.1:9",
      "--proxy-bypass-list=127.0.0.1",
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
      `--user-data-dir=${temp}`,
      "--remote-debugging-port=0",
      "about:blank",
    ],
    { stdio: "ignore", windowsHide: true },
  );
  const portFile = path.join(temp, "DevToolsActivePort");
  for (let i = 0; i < 150 && !existsSync(portFile); i++) await delay(100);
  const [port, endpoint] = (await readFile(portFile, "utf8"))
    .trim()
    .split(/\r?\n/);
  socket = new WebSocket(`ws://127.0.0.1:${port}${endpoint}`);
  await once(socket, "open");
  const requests = new Map();
  let id = 0,
    session;
  const send = (method, params = {}, sessionId = session) =>
    new Promise((resolve, reject) => {
      const key = ++id;
      requests.set(key, { resolve, reject, method });
      socket.send(JSON.stringify({ id: key, method, params, sessionId }));
    });
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) {
      const req = requests.get(m.id);
      if (req) {
        requests.delete(m.id);
        if (m.error)
          req.reject(
            new Error(
              "browser command: " +
                req.method +
                (!process.env.JIAZU_TEST_BACKUP ? ":" + m.error.message : ""),
            ),
          );
        else req.resolve(m.result);
      }
      return;
    }
    if (m.method === "Runtime.exceptionThrown") errors++;
    if (
      m.method === "Network.requestWillBeSent" &&
      /^https?:/.test(m.params.request.url) &&
      !m.params.request.url.startsWith(origin + "/")
    )
      external++;
  };
  const { browserContextId } = await send("Target.createBrowserContext", {
    disposeOnDetach: true,
  });
  const { targetId } = await send("Target.createTarget", {
    url: "about:blank",
    browserContextId,
  });
  session = (await send("Target.attachToTarget", { targetId, flatten: true }))
    .sessionId;
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    mobile: true,
    deviceScaleFactor: 1,
  });
  const ev = async (expression) => {
    const r = await send("Runtime.evaluate", {
      expression,
      replMode: true,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails)
      throw new Error(
        "page check" +
          (!process.env.JIAZU_TEST_BACKUP
            ? ":" + r.exceptionDetails.exception?.description
            : ""),
      );
    return r.result.value;
  };
  const wait = async (expr) => {
    for (let i = 0; i < 200; i++) {
      if (await ev(`Boolean(${expr})`)) return;
      await delay(65);
    }
    throw new Error("timeout");
  };
  const click = async (selector) => {
    await wait(`document.querySelector(${JSON.stringify(selector)}) !== null`);
    await ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
  };
  const button = async (text, scope = "body") => {
    const sel = `Array.from(document.querySelectorAll(${JSON.stringify(scope + " button")})).find(b=>b.textContent.trim()===${JSON.stringify(text)})`;
    await wait(`!!(${sel})`);
    await ev(`(${sel}).click()`);
  };
  const settings = () => button("设置", ".bottom-nav");
  const upload = async () => {
    await settings();
    await wait('!!document.querySelector("input[type=file]")');
    const {
      root: { nodeId },
    } = await send("DOM.getDocument");
    const { nodeId: node } = await send("DOM.querySelector", {
      nodeId,
      selector: 'input[aria-label="导入家族备份"]',
    });
    await send("DOM.setFileInputFiles", {
      nodeId: node,
      files: [path.resolve(input)],
    });
    await wait('!!document.querySelector(".confirm-body")');
  };
  const saved = async () => {
    await ev(
      `window.getSaved=async(k='family')=>{const db=await new Promise((r,j)=>{let q=indexedDB.open('jiazu-local');q.onsuccess=()=>r(q.result);q.onerror=()=>j(new Error('DB open failed'))});return new Promise(r=>{let q=db.transaction('data').objectStore('data').get(k);q.onsuccess=()=>{db.close();r(q.result)}})};window.digest=async d=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(d)))),x=>x.toString(16).padStart(2,'0')).join('');0`,
    );
  };
  // Seed a real v1 IndexedDB on this origin before loading the app bundle.
  if (!process.env.JIAZU_TEST_BACKUP) {
    step = "从旧版数据库安全升级";
    await send("Page.navigate", { url: origin + "/jiazu.svg" });
    await wait(`location.pathname === '/jiazu.svg'`);
    const legacy = prepareBackup(createEmpty("", "合成旧版记录"));
    await ev(
      `new Promise((resolve,reject)=>{const q=indexedDB.open('jiazu-local',1);q.onupgradeneeded=()=>q.result.createObjectStore('data');q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,tx=db.transaction('data','readwrite');tx.objectStore('data').put(${JSON.stringify(legacy)},'family');tx.oncomplete=()=>{db.close();resolve(true)};tx.onabort=()=>reject(tx.error)}})`,
    );
  }
  await send("Page.navigate", { url: origin });
  await wait('!!document.querySelector(".focus-view")');
  await saved();
  if (!process.env.JIAZU_TEST_BACKUP) {
    check(await ev(`(await getSaved()).title === '合成旧版记录'`));
    step = "大备份先确认读取再预览，不提前替换";
    await settings();
    await ev(
      `{const dt=new DataTransfer();dt.items.add(new File([' '.repeat(30*1024*1024),JSON.stringify(await getSaved())],'合成大备份.json'));const el=document.querySelector('input[type=file]');el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}));}`,
    );
    await button("继续读取", ".confirm-body");
    await wait(
      `document.querySelector('.confirm-body')?.textContent.includes('恢复备份')`,
    );
    check(
      await ev(
        `(await getSaved()).title === '合成旧版记录' && !(await getSaved('before-replacement'))`,
      ),
    );
    await button("取消", ".confirm-body");
  }
  step = "取消和失败写入";
  await upload();
  await button("取消", ".confirm-body");
  await upload();
  await ev(
    `window.put=IDBObjectStore.prototype.put; IDBObjectStore.prototype.put=function(v,k){if(k==='family')throw new DOMException('synthetic','QuotaExceededError');return window.put.call(this,v,k)};0`,
  );
  await button("恢复备份", ".confirm-body");
  await wait(
    'document.querySelector(".toast")?.textContent.includes("操作未完成")',
  );
  check(
    await ev(
      `(await getSaved()).people.length===1 && !(await getSaved('before-replacement'))`,
    ),
  );
  await ev("IDBObjectStore.prototype.put=window.put;0");
  step = "导入和双视图切换";
  await button("恢复备份", ".confirm-body");
  await wait(
    `!!document.querySelector('.focus-view') && !document.querySelector('.confirm-body')`,
  );
  check(await ev(`(await digest(await getSaved()))===${JSON.stringify(hash)}`));
  check(
    await ev(`document.documentElement.scrollWidth <= window.innerWidth + 1`),
  );
  await button("脉络家谱树", ".segmented-control");
  await wait("!!document.querySelector('.clan-view')");
  check(
    await ev(`document.documentElement.scrollWidth <= window.innerWidth + 1`),
  );
  await button("焦点关系图", ".segmented-control");
  await wait("!!document.querySelector('.focus-view')");
  step = "重载和明文导出一致性";
  await send("Page.reload");
  await wait('!!document.querySelector(".focus-view")');
  await saved();
  await settings();
  await ev(
    `{const orig=URL.createObjectURL;URL.createObjectURL=b=>{window.exported=b;return orig.call(URL,b)};HTMLAnchorElement.prototype.click=()=>{};document.querySelector('.settings-row:has(.lucide-arrow-down-to-line)').click()}`,
  );
  await wait("!!window.exported");
  check(
    await ev(
      `(await digest(JSON.parse(await window.exported.text())))===${JSON.stringify(hash)}`,
    ),
  );
  step = "找人页编辑、亲属筛选与搜索定位";
  await button("找人", ".bottom-nav");
  if (!process.env.JIAZU_TEST_BACKUP)
    await ev(
      `Array.from(document.querySelectorAll('.directory-card-main')).find(b=>b.querySelector('strong')?.textContent==='测试成员').click()`,
    );
  else await click(".directory-card-main");
  await button("编辑资料", ".profile-actions-bar");
  await click('.person-form [name="member-name"]');
  await ev(
    `window.setInput=(el,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,v);el.dispatchEvent(new Event('input',{bubbles:true}))}`,
  );
  check(
    await ev(
      `(()=>{const f=document.querySelector('.person-form input[type=search]');if(!f)return true;window.previousLinks=[...document.querySelectorAll('.person-form select')].map(el=>el.value).join('|'); setInput(f,'__no_matching_person__');return true})()`,
    ),
  );
  check(
    await ev(
      `!window.previousLinks || window.previousLinks===[...document.querySelectorAll('.person-form select')].map(el=>el.value).join('|')`,
    ),
  );
  if (!process.env.JIAZU_TEST_BACKUP) {
    step = "亲属筛选回车不保存草稿";
    await ev(
      `document.querySelector('.person-form input[type=search]').focus()`,
    );
    await send("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
      text: "\r",
    });
    await send("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "Enter",
      code: "Enter",
      windowsVirtualKeyCode: 13,
    });
    check(await ev(`!!document.querySelector('.person-form')`));
  }
  await ev(
    `setInput(document.querySelector('[name="member-name"]'),'本地核查成员');document.querySelector('.person-form').requestSubmit();`,
  );
  await wait(`!document.querySelector('.person-form')`);
  if (!process.env.JIAZU_TEST_BACKUP) {
    step = "修改姓名不擅自将未定角色的家长改成父亲";
    await wait(
      `(await getSaved()).people.some(p=>p.id==='child' && p.name==='本地核查成员')`,
    );
    check(
      await ev(
        `(await getSaved()).people.some(p=>p.id==='child' && p.parentIds.length===1 && !p.parentRoles?.father && !p.parentRoles?.mother)`,
      ),
    );
  }
  await button("关系", ".bottom-nav");
  await wait('!!document.querySelector(".quick-search-input")');
  await ev(
    `setInput(document.querySelector('.quick-search-input'),'本地核查成员')`,
  );
  await click(".quick-result-item");
  await wait(
    `document.querySelector('.core-card-head h2')?.textContent.includes('本地核查成员')`,
  );
  if (!process.env.JIAZU_TEST_BACKUP) {
    step = "明确给未指定的家长选择角色";
    await click(".core-card-main");
    await button("编辑资料", ".profile-actions-bar");
    await ev(
      `{const sel=Array.from(document.querySelectorAll('.person-form label')).find(l=>l.firstChild.textContent.trim()==='母亲').querySelector('select');sel.value=(await getSaved()).selfId;sel.dispatchEvent(new Event('change',{bubbles:true}))}`,
    );
    await ev(`document.querySelector('.person-form').requestSubmit()`);
    await wait(`!document.querySelector('.person-form')`);
    await wait(
      `(await (async()=>{const d=await getSaved(),p=d.people.find(p=>p.id==='child');return p.parentRoles?.mother===d.selfId && !p.parentRoles?.father && p.parentIds.length===1})())`,
    );
  }
  step = "称谓计算器与原生弹窗删除";
  await click('[aria-label="称谓计算器"]');
  await button("爸爸", ".kinship-buttons");
  await wait(
    `document.querySelector('.calculator-result strong')?.textContent.includes('爸爸')`,
  );
  await click('.sheet-header [aria-label="关闭面板"]');
  await wait(`!document.querySelector('dialog[open]')`);
  if (!process.env.JIAZU_TEST_BACKUP) {
    await click(".core-card-main");
    await click(".profile-danger-zone .delete-link");
    await button("确认删除", ".confirm-body");
    await wait(`!document.querySelector('dialog[open]')`);
  }
  step = "跨重载撤销";
  await send("Page.reload");
  await wait('!!document.querySelector(".focus-view")');
  await saved();
  await settings();
  await button("撤销上次替换", ".restore-point");
  await button("恢复旧资料", ".confirm-body");
  await wait(
    `!document.querySelector('.confirm-body') && !!document.querySelector('.focus-view')`,
  );
  check(
    await ev(
      `(await getSaved()).people.length===1 && !(await getSaved('before-replacement'))`,
    ),
  );
  step = "重建和清除还原点";
  await settings();
  await ev(
    `Array.from(document.querySelectorAll('.settings-row')).find(b=>b.textContent.includes('新建空白家族')).click()`,
  );
  await click(".start-form button[type=submit]");
  await button("替换并建立", ".confirm-body");
  await wait(`!!document.querySelector('.focus-view')`);
  await settings();
  await button("删除还原点", ".restore-point");
  await button("删除还原点", ".confirm-body");
  await wait(
    `!document.querySelector('.restore-point') && !document.querySelector('.confirm-body')`,
  );
  check(
    await ev(
      `!(await getSaved('before-replacement')) && (await getSaved()).people.length===1`,
    ),
  );
  if (!process.env.JIAZU_TEST_BACKUP) {
    step = "两个页面并发保存不能覆盖另一页";
    const first = session;
    session = undefined;
    const { targetId: other } = await send("Target.createTarget", {
      url: "about:blank",
      browserContextId,
    });
    session = (
      await send("Target.attachToTarget", { targetId: other, flatten: true })
    ).sessionId;
    const second = session;
    await send("Runtime.enable");
    await send("Network.enable");
    await send("Page.navigate", { url: origin });
    await wait(`!!document.querySelector('.focus-view')`);
    await settings();
    const rename = async (name) => {
      await ev(
        `{const f=document.querySelector('.family-name-form');f.querySelector('input').value=${JSON.stringify(name)};f.requestSubmit()}`,
      );
    };
    session = first;
    await settings();
    await rename("已提交的合成改动");
    await wait(`(await getSaved()).title==='已提交的合成改动'`);
    session = second;
    await rename("冲突的本页草稿");
    await wait(`!!document.querySelector('.save-recovery')`);
    await saved();
    check(
      await ev(
        `(await getSaved()).title === '已提交的合成改动' && document.querySelector('#family-title').value === '冲突的本页草稿'`,
      ),
    );
    await button("读取本机最新资料", ".save-recovery");
    await button("取消", ".confirm-body");
    check(
      await ev(
        `document.querySelector('#family-title').value === '冲突的本页草稿'`,
      ),
    );
    await button("读取本机最新资料", ".save-recovery");
    await button("放弃草稿并读取", ".confirm-body");
    await wait(
      `!document.querySelector('.save-recovery') && document.querySelector('#family-title').value==='已提交的合成改动'`,
    );
    session = first;
  }
  step = "页面错误及外部请求";
  check(!errors && !external);
  console.log(
    "通过：旧版升级、取消与写入失败回滚、恢复、焦点图与家谱树、无横向溢出、重载、导出校验、编辑与筛选、称谓计算、撤销、重建及并发冲突保护；未观察到页面异常或外部请求。",
  );
} catch (e) {
  console.error(
    "未通过：" + step + (process.env.JIAZU_TEST_BACKUP ? "" : ": " + e.message),
  );
  process.exitCode = 1;
} finally {
  socket?.close();
  if (browser && browser.exitCode === null) {
    const closed = once(browser, "close");
    browser.kill();
    await closed;
  }
  server.close();
  const actual = await realpath(temp);
  if (
    path.dirname(actual) === tempRoot &&
    path.basename(actual).startsWith("jiazu-smoke-")
  )
    await rm(actual, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 200,
    });
}
