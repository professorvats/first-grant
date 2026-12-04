import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { seedGuides } from "../src/data/guides";
import { attemptSchema, createAttemptStore } from "../src/lib/buffer-attempt-store";
import { bufferConnectionResponse, hostedDailyLimit } from "../src/lib/buffer-connection";
import type { Guide } from "../src/lib/types";

const origin = "https://firstgrant.invalid";
const id = "buffer-test";
const hostedKey = "fixture-dedicated-key";
const hostedConfig = "ac_fixture";
const personal = "fixture-personal-key";
const config = {id: hostedConfig, status: "ENABLED", name: "Personal Buffer", auth_scheme: "OAUTH2", is_composio_managed: false, toolkit: {slug: "buffer"}};
const guide: Guide = {...seedGuides[0], versionId: id, origin: "research", toolkitSlug: "buffer",
  steps: [{...seedGuides[0].steps[0], id: "authorize", owner: "Developer"}]};
const linkUrl = "https://connect.composio.dev/link/lk_fixture";
const consent = () => Response.json({
  connected_account_id: "ca_original", redirect_url: linkUrl, expires_at: new Date(Date.now() + 86_400_000).toISOString(),
}, {status: 201});
type Context = Parameters<typeof bufferConnectionResponse>[2];
function setup(changes: Partial<Context> = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(attemptSchema);
  let writes = 0;
  let reads = 0;
  let userId = "";
  let expectedConfig = hostedConfig;
  let accountStatus = "ACTIVE";
  const fetched: {url: string; key: string | null}[] = [];
  const fetcher: typeof fetch = async (target, options) => {
    const url = new URL(String(target));
    const key = new Headers(options?.headers).get("x-api-key");
    fetched.push({url: url.href, key});
    assert.equal(url.origin, "https://backend.composio.dev");
    if (url.pathname.endsWith("/auth_configs")) return Response.json({items: [config]});
    if (url.pathname.endsWith("/auth_configs/" + hostedConfig)) return Response.json(config);
    if (url.pathname.endsWith("/connected_accounts/link")) {
      writes++;
      const sent = JSON.parse(String(options?.body));
      userId = sent.user_id;
      assert.match(userId, /^first-grant-buffer-[a-f0-9-]{36}$/);
      return consent();
    }
    reads++;
    assert.equal(url.pathname, "/api/v3/connected_accounts/ca_original");
    return Response.json({id:"ca_original", user_id:userId, toolkit:{slug:"buffer"}, status:accountStatus,
      is_disabled:false, auth_config:{id:expectedConfig, is_disabled:false}, state:{authScheme:"OAUTH2"}});
  };
  const ctx: Context = {
    store:createAttemptStore(async (sql, params) => db.prepare(sql).get(...params) ?? null),
    getGuide: async version => version === id || version === id+"-other" ? {...guide,versionId:version} : null,
    fetcher, ...changes,
  };
  async function submit(body: object, version = id, headers: Record<string, string> = {}) {
    const req = new Request(origin+"/api/guides/"+version+"/buffer-connection", {
      method:"POST", headers:{origin, "content-type":"application/json", ...headers}, body:JSON.stringify(body),
    });
    const response = await bufferConnectionResponse(req,version,ctx);
    const raw = await response.text();
    for (const secret of [personal, hostedKey, userId, "ca_original"].filter(Boolean))
      assert.ok(!raw.includes(secret), "response exposes a private field");
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
    return {data:JSON.parse(raw), http:response.status};
  }
  return {
    ctx,db,submit,fetched, fetcher, get writes(){return writes;}, get reads(){return reads;},
    setConfig(value:string){expectedConfig=value;}, setStatus(value:string){accountStatus=value;},
  };
}
const newStart = (fields:object = {}) => ({action:"start", attemptId:crypto.randomUUID(), ...fields});
const check = (ticket:string, fields:object = {}) => ({action:"check",ticket,...fields});

test("a pinned hosted attempt replays its original link and bound receipt, including after expiry", async () => {
  let now = Date.now();
  const e = setup({hostedKey,hostedConfig,now:()=>now});
  const attempt = newStart();
  const {data:r} = await e.submit(attempt);
  assert.equal(r.status,"started"); assert.equal(r.mode,"hosted");
  assert.equal(r.redirectUrl,linkUrl); assert.match(r.ticket,/^h\./);
  assert.equal(Date.parse(r.expiresAt),now+30*60_000);
  assert.deepEqual((await e.submit(attempt)).data,r);
  assert.equal(e.writes,1); assert.equal(e.fetched.filter(hit=>hit.url.includes("auth_configs")).length,1);
  const row = e.db.prepare("SELECT * FROM first_grant_buffer_attempts").get();
  for (const value of [r.ticket,linkUrl,hostedKey,hostedConfig,"ca_original","first-grant-buffer-"])
    assert.ok(!JSON.stringify(row).includes(value));
  assert.equal((await e.submit(check(r.ticket))).data.status,"verified");
  assert.equal(e.reads,1);
  e.setConfig("ac_another");
  assert.equal((await e.submit(check(r.ticket))).data.status,"input");
  e.setConfig(hostedConfig); e.setStatus("REVOKED");
  assert.equal((await e.submit(check(r.ticket))).data.reason,"terminal");
  now=Date.parse(r.expiresAt);
  assert.equal((await e.submit(check(r.ticket))).data.reason,"expired");
  assert.equal((await e.submit(attempt)).data.reason,"expired");
  assert.equal(e.reads,3); assert.equal(e.writes,1);
});

test("tampering, wrong version, foreign key, replay into another mode, and raw account IDs never query account metadata", async () => {
  const e = setup({hostedKey, hostedConfig});
  const h = (await e.submit(newStart())).data.ticket;
  const p = (await e.submit(newStart({apiKey:personal}))).data.ticket;
  assert.match(p,/^p\./);
  for (const [ticket,fields,version] of [
    [h.slice(0,-1)+(h.endsWith("A") ? "B":"A"),{},id], [h.replace(/^h/,"p"),{apiKey:personal},id], [h,{apiKey:personal},id],
    [p,{},id], [p,{apiKey:"different-personal-key"},id], [p.replace(/^p/,"h"),{},id],
    [h,{userId:"override",accountId:"ca_other"},id], [h,{},id+"-other"],
  ] as const) assert.equal((await e.submit(check(ticket,fields),version)).data.status,"input");
  assert.equal(e.reads,0);
  assert.equal((await e.submit(check(p,{apiKey:personal}))).data.status,"verified");
  assert.equal(e.fetched.at(-1)?.key,personal);
  e.ctx.hostedConfig = "ac_changed";
  assert.equal((await e.submit(check(h))).data.status,"input"); assert.equal(e.reads,1);
});

test("optional hosted configuration needs both values; malformed inputs and ineligible requests cannot start links", async () => {
  const e = setup();
  const a = newStart();
  assert.equal((await e.submit(a)).data.status,"project");
  e.ctx.hostedKey = hostedKey;
  assert.equal((await e.submit(a)).data.status,"project");
  e.ctx.hostedConfig = hostedConfig;
  for (const extra of [{apiKey:""},{apiKey:hostedKey},{authConfigId:hostedConfig},{attemptId:"untrusted"},
    {accountId:"ca_other"},{userId:"other"},{redirectUrl:"https://example.org"},{mode:"hosted"}]) {
    assert.equal((await e.submit({...a,...extra})).data.status,"input");
  }
  assert.equal((await e.submit(a,id,{origin:"https://elsewhere.invalid"})).http,403);
  assert.equal((await e.submit(a,id,{"sec-fetch-site":"cross-site"})).http,403);
  assert.equal((await e.submit(a,id,{"content-length":"4097"})).http,413);
  assert.equal((await e.submit(a,id,{"content-type":"text/plain"})).http,400);
  assert.equal((await e.submit(a,"missing")).http,404);
  for (const unsupported of [{...guide,toolkitSlug:"linear"},{...guide,steps:[]},{...guide,origin:"library" as const}]) {
    e.ctx.getGuide=async()=>unsupported;
    assert.equal((await e.submit(a)).http,400);
  }
  assert.equal(e.fetched.length,0);
});

test("choose and failed personal preflight release the same attempt for a later explicit selection", async () => {
  const e = setup({hostedKey,hostedConfig});
  const attempt = newStart({apiKey:personal});
  let step = 0;
  e.ctx.fetcher=async (url, options)=>{
    if (step++ === 0) return new Response(null,{status:503});
    if (step === 2) return Response.json({items:[config,{...config,id:"ac_second",name:"Second"}]});
    return e.fetcher(url,options);
  };
  assert.equal((await e.submit(attempt)).data.status,"retry");
  const choice=(await e.submit(attempt)).data;
  assert.equal(choice.status,"choose");assert.equal(choice.configs.length,2);assert.equal(e.writes,0);
  const started=(await e.submit({...attempt,authConfigId:hostedConfig})).data;
  assert.equal(started.mode,"personal"); assert.equal(started.status,"started");
  assert.equal(e.writes,1);assert.ok(e.fetched.every(x=>x.key===personal));
});

test("simultaneous starts use one write; ambiguous POST results and confirmed rejections retain their spent attempts", async () => {
  const e = setup();
  const attempt = newStart({apiKey:personal});
  const pending = Promise.withResolvers<void>();
  const released = Promise.withResolvers<void>();
  let writes = 0;
  e.ctx.fetcher=async (url,options)=>{
    if (options?.method==="POST") {
      writes++; pending.resolve(); await released.promise;
      throw new Error("A dropped response with private fields");
    }
    return e.fetcher(url,options);
  };
  const first=e.submit(attempt);
  await pending.promise;
  assert.equal((await e.submit(attempt)).data.status,"retry");
  released.resolve();
  assert.equal((await first).data.status,"uncertain");
  assert.equal((await e.submit(attempt)).data.status,"uncertain"); assert.equal(writes,1);
  e.ctx.fetcher=async (url,options)=> {
    if (options?.method==="POST") {writes++; return new Response(null,{status:403});}
    return e.fetcher(url,options);
  };
  const rejected = newStart({apiKey:personal});
  const failed = (await e.submit(rejected)).data;
  assert.equal(failed.reason,"terminal");assert.deepEqual((await e.submit(rejected)).data,failed);
  assert.equal(writes,2);
});

test("hosted daily quota is atomic across guide versions, while personal projects remain independent", async () => {
  let now=Date.now();
  const e=setup({hostedKey,hostedConfig,now:()=>now});
  const results=await Promise.all(Array.from({length:hostedDailyLimit+4},(_,i)=>e.submit(newStart(),i%2 ? id:id+"-other")));
  assert.equal(e.writes,hostedDailyLimit);
  assert.equal(results.filter(r=>r.data.status==="project").length,4);
  assert.equal((await e.submit(newStart({apiKey:personal}))).data.mode,"personal");
  now+=86_400_000;
  assert.equal((await e.submit(newStart())).data.status,"started");
  assert.equal(e.writes,hostedDailyLimit+2);
});

test("a storage interruption after upstream creation cannot create a second account on replay", async()=>{
  let now=Date.now();
  const e=setup({now:()=>now});
  const attempt=newStart({apiKey:personal});
  e.ctx.store={...e.ctx.store,finish:async()=>{throw new Error("disk unavailable")}};
  assert.equal((await e.submit(attempt)).data.status,"uncertain");
  assert.equal((await e.submit(attempt)).data.status,"retry");
  now+=25_000;
  assert.equal((await e.submit(attempt)).data.status,"uncertain");assert.equal(e.writes,1);
});

test("the consent return uses only a configured canonical HTTPS origin", async () => {
  for (const configured of [undefined, "not-an-origin", "https://canonical.invalid/"]) {
    const e = setup({publicOrigin: configured});
    let sent: Record<string,unknown> | undefined;
    e.ctx.fetcher = async (target, options) => {
      if (options?.method === "POST") sent = JSON.parse(String(options.body));
      return e.fetcher(target, options);
    };
    const result = await e.submit(newStart({apiKey:personal}), id, {"x-forwarded-host":"untrusted.invalid"});
    assert.equal(result.data.status, "started");
    assert.ok(sent);
    assert.equal(sent.callback_url, configured?.startsWith("https:") ? "https://canonical.invalid/api/buffer-return" : undefined);
  }
});
