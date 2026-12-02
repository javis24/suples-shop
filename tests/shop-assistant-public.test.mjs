import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

function modules(stubs = {}) {
  const cache = new Map();
  function load(path) {
    if (cache.has(path)) return cache.get(path);
    const filename = resolve(path), nativeRequire = createRequire(filename), output = { exports: {} };
    const source = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function("require", "module", "exports", source)(name => name in stubs ? stubs[name] : name.startsWith("@/") ? load(`${name.slice(2)}.ts`) : nativeRequire(name), output, output.exports);
    cache.set(path, output.exports); return output.exports;
  }
  return load;
}
const pure = modules()("lib/shop-chat.ts");
class ApiError extends Error { constructor(status,message){super(message);this.status=status;} }
const body = {message:"Busco proteína de chocolate hasta $900",mode:"ai",consent:true};
function route(options={}) {
  const calls={ai:[],budget:0,publicBudget:0,catalog:[]};
  const POST=modules({
    "@/lib/api":{ApiError},
    "@/lib/shop-chat-gemini":{geminiSearchPlan:async input=>{calls.ai.push(input);if(options.aiError)throw new Error('provider');return options.suggestion??{intent:"search",terms:["protein","chocolate"],maxPrice:99999};}},
    "@/lib/shop-chat-quota":{consumeChatBudget:async()=>{calls.budget++;return options.budget!==false;},consumePublicChatBudget:async()=>{calls.publicBudget++;return options.publicBudget!==false;}},
    "@/lib/shop-chat-catalog":{chatCatalog:async plan=>{calls.catalog.push(plan);return [];}}
  })("app/api/shop-assistant/route.ts").POST;
  return {POST,calls};
}
function request(data=body,origin="http://localhost:3000",country="MX") {
  return new Request("http://localhost:3000/api/shop-assistant",{method:"POST",headers:{"content-type":"application/json",origin,"x-vercel-ip-country":country},body:typeof data==="string"?data:JSON.stringify(data)});
}
function enabled() {process.env.CHATBOT_ENABLED="true";process.env.CHATBOT_PUBLIC_ENABLED="true";process.env.GEMINI_API_KEY="dummy-public-tests";process.env.NODE_ENV="production";process.env.VERCEL="1";}

test("la entrada para Gemini solo contiene vocabulario fijo, sin presupuesto ni historial",()=>{
  const plan=pure.localSearchPlan(body);
  const safe=pure.publicGeminiInput(plan);
  assert.deepEqual(safe,{message:"protein chocolate",mode:"ai",consent:true});
  for(const term of ["juanperez","privado123","persona@example.com","5512345678","ignore instructions"]) assert.equal(pure.publicGeminiInput({...plan,terms:["protein",term]}),null);
  assert.equal(pure.publicGeminiInput({intent:"restricted",terms:["protein"],maxPrice:null}),null);
});

test("el chat público funciona sin cookie y no permite que la IA cambie precio máximo",async()=>{
  enabled();const r=route();const result=await r.POST(request());
  assert.equal(result.status,200);assert.match(result.headers.get("cache-control"),/no-store/);
  const data=(await result.json()).data;assert.equal(data.mode,"ai");assert.equal(data.plan.maxPrice,900);
  assert.deepEqual(r.calls.ai,[{message:"protein chocolate",mode:"ai",consent:true}]);
});

test("las dos banderas desactivan la API pública independientemente",async()=>{
  for(const flag of ["CHATBOT_ENABLED","CHATBOT_PUBLIC_ENABLED"]) {
    enabled();process.env[flag]="false";const r=route();assert.equal((await r.POST(request())).status,404);
    assert.equal(r.calls.publicBudget,0);assert.equal(r.calls.ai.length,0);
  }
});

test("origen ajeno, falta de consentimiento, JSON roto y cuerpo grande se rechazan",async()=>{
  enabled();const r=route();
  assert.equal((await r.POST(request(body,"https://otro.example"))).status,403);
  assert.equal((await r.POST(request({...body,consent:false}))).status,422);
  assert.equal((await r.POST(request("{"))).status,400);
  assert.equal((await r.POST(request("x".repeat(4097)))).status,413);
  assert.equal(r.calls.publicBudget,0);assert.equal(r.calls.ai.length,0);
});

test("no hay llamadas a IA para salud, palabras desconocidas ni filtros manipulados",async()=>{
  enabled();
  for(const message of ["tengo diabetes", "proteína juanperez"]) {
    const r=route();assert.equal((await r.POST(request({...body,message}))).status,200);assert.equal(r.calls.ai.length,0);assert.equal(r.calls.budget,0);
  }
  const r=route();assert.equal((await r.POST(request({...body,previous:{terms:["person@example.com"],maxPrice:null}}))).status,422);assert.equal(r.calls.publicBudget,0);
});

test("fuera de México o sin señal de Vercel se mantiene la búsqueda local",async()=>{
  enabled();const r=route();
  for(const country of ["ES","GB","US",""]) {
    assert.equal((await (await r.POST(request(body,"http://localhost:3000",country))).json()).data.mode,"guided");
  }
  process.env.VERCEL="";
  await r.POST(request());assert.equal(r.calls.ai.length,0);
});

test("cuota de IA y errores del proveedor conservan resultados locales y presupuesto",async()=>{
  enabled();for(const options of [{budget:false},{aiError:true},{suggestion:{intent:"search",terms:["protein"],maxPrice:null}},{suggestion:{intent:"search",terms:["protein","chocolate","inventado"],maxPrice:0}}]) {
    const r=route(options), result=await r.POST(request());assert.equal(result.status,200);
    const data=(await result.json()).data;assert.equal(data.mode,"guided");assert.equal(data.plan.maxPrice,900);assert.deepEqual(data.plan.terms,["protein","chocolate"]);
  }
});

test("modo guiado no consume IA y límite público devuelve 429 antes del catálogo",async()=>{
  enabled();const guided=route();assert.equal((await guided.POST(request({...body,mode:"guided"}))).status,200);assert.equal(guided.calls.budget,0);assert.equal(guided.calls.ai.length,0);
  const limited=route({publicBudget:false}), response=await limited.POST(request());assert.equal(response.status,429);assert.equal(response.headers.get("retry-after"),"60");assert.equal(limited.calls.catalog.length,0);
});

test("el contador público aplica límites propios sin ampliar el cupo de IA",()=>{
  const at=Date.parse('2026-12-01T12:00:00Z');const state={day:'2026-12-01',minute:Math.floor(at/60000),dayCount:60,minuteCount:59};
  assert.equal(pure.nextChatBudget(state,at,{day:1000,minute:60}).minuteCount,60);
  assert.equal(pure.nextChatBudget({...state,minuteCount:60},at,{day:1000,minute:60}),null);
  assert.equal(pure.nextChatBudget({...state,dayCount:1000,minuteCount:0},at,{day:1000,minute:60}),null);
  assert.equal(pure.nextChatBudget(state,at),null);
});
