import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

// Execute the real TS modules, injecting only external boundaries. No network/DB.
function modules(stubs = {}) {
  const cache = new Map();
  function load(path) {
    if (cache.has(path)) return cache.get(path);
    const filename = resolve(path);
    const nativeRequire = createRequire(filename);
    const output = { exports: {} };
    cache.set(path, output.exports);
    const source = ts.transpileModule(readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function("require", "module", "exports", source)(name => name in stubs ? stubs[name] : name.startsWith("@/") ? load(`${name.slice(2)}.ts`) : nativeRequire(name), output, output.exports);
    cache.set(path, output.exports);
    return output.exports;
  }
  return load;
}
const pure = modules()("lib/shop-chat.ts");
const input = (message, extra = {}) => ({ message, mode: "ai", consent: true, ...extra });

test("limita mensajes, filtros, consentimiento y campos inesperados", () => {
  assert.equal(pure.chatRequestSchema.safeParse(input("proteína")).success, true);
  for (const value of [input("x".repeat(301)), input(""), input("hola", {consent:false}), input("hola", {apiKey:"secret"}), input("hola", {previous:{terms:["a"], maxPrice:-1}})]) assert.equal(pure.chatRequestSchema.safeParse(value).success, false);
});

test("presupuesto MXN, alias y refinamiento de búsqueda sin IA", () => {
  const plan = pure.localSearchPlan(input("Busco proteína de chocolate por menos de $900"));
  assert.deepEqual(plan, {intent:"search",terms:["protein","chocolate"],maxPrice:900});
  assert.equal(pure.localSearchPlan(input("Creatina hasta $1,200")).maxPrice,1200);
  const followup = pure.localSearchPlan(input("y hasta $700",{previous:plan}));
  assert.deepEqual(followup,{intent:"search",terms:["protein","chocolate"],maxPrice:700});
  assert.deepEqual(pure.localSearchPlan(input("Creatina",{previous:plan})),{intent:"search",terms:["creatin"],maxPrice:null});
});

test("bloquea ejemplos de información personal y peticiones médicas antes del proveedor", () => {
  for (const text of ["mi correo es ejemplo@example.com", "mi teléfono es 5512345678", "mi domicilio es privado", "tengo diabetes", "qué dosis tomo", "soy alérgico", "tengo 15 años"]) {
    assert.equal(pure.restrictedChatInput(text),true,text);
    assert.equal(pure.localSearchPlan(input(text)).intent,"restricted");
  }
  assert.equal(pure.restrictedChatInput("DYM ISO 100 5 LBS"),false);
});

test("el límite compartido conserva 20 consultas diarias y cuatro por minuto", () => {
  const at = Date.parse("2026-12-01T10:00:00Z");
  let budget = {};
  for(let i=0;i<4;i++) budget = pure.nextChatBudget(budget,at);
  assert.equal(pure.nextChatBudget(budget,at),null);
  budget = pure.nextChatBudget(budget,at+60000);
  assert.equal(budget.dayCount,5);
  assert.equal(pure.nextChatBudget({...budget,dayCount:20},at+120000),null);
  assert.equal(pure.nextChatBudget({...budget,dayCount:20},at+86400000).dayCount,1);
});

test("Gemini usa solo filtros/texto de prueba, clave en cabecera, JSON validado y una llamada", async () => {
  process.env.GEMINI_API_KEY="dummy-test-key";
  process.env.GEMINI_MODEL="gemini-3.5-flash-lite";
  let calls=0;
  const {geminiSearchPlan} = modules()("lib/shop-chat-gemini.ts");
  const result = await geminiSearchPlan(input("proteína chocolate"), async (url, init) => {
    calls++;
    assert.equal(url.includes("dummy-test-key"),false);
    assert.equal(init.headers["x-goog-api-key"],"dummy-test-key");
    const body=JSON.parse(init.body);
    assert.equal(body.generationConfig.responseMimeType,"application/json");
    assert.equal(body.contents.length,1);
    assert.equal("tools" in body,false);
    return Response.json({candidates:[{finishReason:"STOP",content:{parts:[{text:JSON.stringify({intent:"search",terms:["protein","chocolate"],maxPrice:900})}]}}]});
  });
  assert.equal(calls,1); assert.equal(result.maxPrice,900);
});

test("respuestas truncadas, bloqueadas, inválidas y cuota agotada no se aceptan", async () => {
  const {geminiSearchPlan} = modules()("lib/shop-chat-gemini.ts");
  for(const data of [{candidates:[]},{candidates:[{finishReason:"MAX_TOKENS",content:{parts:[{text:"{}"}]}}]},{candidates:[{finishReason:"STOP",content:{parts:[{text:'{"intent":"search","terms":[],"maxPrice":-1}'}]}}]}]) {
    await assert.rejects(geminiSearchPlan(input("proteína"),async()=>Response.json(data)));
  }
  let calls=0;
  await assert.rejects(geminiSearchPlan(input("proteína"),async()=>{calls++;return new Response("quota",{status:429});}),/CHAT_AI_QUOTA/);
  assert.equal(calls,1);
  process.env.GEMINI_MODEL="../wrong?key=bad";
  await assert.rejects(geminiSearchPlan(input("proteína"),async()=>{throw new Error("must not call");}),/CHAT_AI_CONFIG/);
  process.env.GEMINI_MODEL="gemini-3.5-flash-lite";
});

test("la consulta al catálogo filtra publicación, categoría, variante, stock y precio; nunca expone costo", async () => {
  let query;
  const {chatCatalog} = modules({"@/lib/prisma":{prisma:{productVariant:{findMany:async args=>{query=args;return [{id:4,productId:8,sku:"TEST",flavor:"Chocolate",presentation:"5 LBS",price:"899.00",stock:3,unit:"Pieza",product:{name:"Producto de prueba",slug:"producto-prueba",category:{name:"PROTEINAS"},brand:{name:"Marca"},images:[{url:"https://example.com/other.jpg",variantId:5},{url:"https://example.com/correct.jpg",variantId:4}]}}];}}}}})("lib/shop-chat-catalog.ts");
  const products=await chatCatalog({intent:"search",terms:["proteína","chocolate"],maxPrice:900});
  assert.equal(query.where.product.status,"ACTIVE");
  assert.equal(query.where.product.category.active,true);
  assert.equal(query.where.active,true); assert.deepEqual(query.where.stock,{gt:0});
  assert.deepEqual(query.where.price,{gt:0,lte:900});
  assert.equal(query.where.AND.length,2); assert.equal(query.take,6);
  assert.equal(query.select.cost,undefined);
  assert.equal(products[0].price,899); assert.equal(products[0].imageUrl,"https://example.com/correct.jpg");
  assert.equal("cost" in products[0],false);
  assert.deepEqual(await chatCatalog({intent:"help",terms:[],maxPrice:null}),[]);
});

class ApiError extends Error { constructor(status,message){super(message);this.status=status;} }
function route(options={}) {
  const calls={ai:0,budget:0,catalog:0,auth:0};
  const load=modules({
    "@/lib/api":{ApiError},
    "@/lib/auth":{requireUser:async roles=>{calls.auth++;assert.deepEqual(roles,["ADMIN"]);if(options.denied)throw new ApiError(options.denied,"Acceso denegado");return {id:1,role:"ADMIN"};}},
    "@/lib/shop-chat-gemini":{geminiSearchPlan:async()=>{calls.ai++;if(options.aiError)throw new Error("private provider error");return {intent:"search",terms:["protein"],maxPrice:900};}},
    "@/lib/shop-chat-quota":{consumeChatBudget:async()=>{calls.budget++;return options.budget!==false;}},
    "@/lib/shop-chat-catalog":{chatCatalog:async plan=>{calls.catalog++;return plan.intent==="search"?[{productId:1,variantId:1,productName:"Prueba",stock:2,price:899}]:[];}},
  });
  return {POST:load("app/api/chatbot/route.ts").POST,calls};
}
function request(body,origin="http://localhost:3000") {
  return new Request("http://localhost:3000/api/chatbot",{method:"POST",headers:{"content-type":"application/json",origin},body:typeof body==="string"?body:JSON.stringify(body)});
}

test("la ruta rechaza acceso directo sin administrador, desactivación y origen ajeno", async () => {
  process.env.CHATBOT_ENABLED="true";
  for(const status of [401,403]) {
    const r=route({denied:status}); assert.equal((await r.POST(request(input("proteína")))).status,status);
    assert.equal(r.calls.ai,0);assert.equal(r.calls.catalog,0);
  }
  const r=route();
  assert.equal((await r.POST(request(input("proteína"),"https://otro.example"))).status,403);
  assert.equal(r.calls.ai,0);
  process.env.CHATBOT_ENABLED="false";
  assert.equal((await r.POST(request(input("proteína")))).status,404);
  process.env.CHATBOT_ENABLED="true";
});

test("la ruta rechaza JSON roto, cuerpo grande, falta de consentimiento y filtros manipulados", async () => {
  const r=route();
  for(const [body,status] of [["{",400],["x".repeat(4097),413],[input("hola",{consent:false}),422],[input("hola",{previous:{terms:["persona@example.com"],maxPrice:null}}),422]]) assert.equal((await r.POST(request(body))).status,status);
  assert.equal(r.calls.ai,0);assert.equal(r.calls.budget,0);
});

test("la ruta no envía información restringida y usa IA solo con consentimiento válido", async () => {
  const r=route();
  const restricted=await (await r.POST(request(input("tengo diabetes")))).json();
  assert.equal(restricted.data.plan.intent,"restricted");assert.equal(r.calls.ai,0);assert.equal(r.calls.budget,0);
  const success=await r.POST(request(input("proteína")));
  assert.match(success.headers.get("cache-control"),/no-store/);
  assert.equal((await success.json()).data.mode,"ai");assert.equal(r.calls.ai,1);
});

test("sin clave, con límite interno o error de Gemini la búsqueda local sigue funcionando", async () => {
  for(const options of [{budget:false},{aiError:true},{}]) {
    process.env.GEMINI_API_KEY=Object.keys(options).length?"dummy-test-key":"";
    const r=route(options);
    const payload=await (await r.POST(request(input("proteína de chocolate hasta $900")))).json();
    assert.equal(payload.data.mode,"guided");assert.ok(payload.data.notice);
    assert.deepEqual(payload.data.plan.terms,["protein","chocolate"]);assert.equal(payload.data.plan.maxPrice,900);
    if(!process.env.GEMINI_API_KEY)assert.equal(r.calls.budget,0);
    if(options.budget===false)assert.equal(r.calls.ai,0);
  }
});

test("modo guiado no consume cuota ni llama al proveedor", async () => {
  const r=route();
  const result=await (await r.POST(request(input("creatina",{mode:"guided"})))).json();
  assert.equal(result.data.mode,"guided");assert.equal(r.calls.ai,0);assert.equal(r.calls.budget,0);
});
