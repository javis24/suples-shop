import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

function loader(stubs) {
  const cache=new Map();
  function load(path) {
    if(cache.has(path))return cache.get(path);
    const file=resolve(path),native=createRequire(file),loaded={exports:{}};
    const source=ts.transpileModule(readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    new Function('require','module','exports',source)(name=>name in stubs?stubs[name]:name.startsWith('@/')?load(name.slice(2)+'.ts'):native(name),loaded,loaded.exports);
    cache.set(path,loaded.exports);return loaded.exports;
  }
  return load;
}
const base='http://localhost:3000';

test("reseñas desactivadas no consultan tablas nuevas ni bloquean el catálogo",async()=>{
  process.env.PRODUCT_REVIEWS_ENABLED='false';let calls=0;
  const load=loader({'@/lib/prisma':{prisma:{productReview:{groupBy:async()=>{calls++;},findMany:async()=>{calls++;},aggregate:async()=>{calls++;}}}}});
  const ratings=await load('app/api/product-ratings/route.ts').GET(new Request(base+'/api/product-ratings?ids=1,2'));
  assert.equal(ratings.status,200);assert.equal((await ratings.json()).data.enabled,false);
  const reviews=await load('app/api/product-reviews/route.ts').GET(new Request(base+'/api/product-reviews?productId=1'));
  assert.equal(reviews.status,200);assert.equal((await reviews.json()).data.enabled,false);assert.equal(calls,0);
});

test("agregados públicos filtran aprobadas, producto publicado y compra pagada/entregada",async()=>{
  process.env.PRODUCT_REVIEWS_ENABLED='true';let args;
  const load=loader({'@/lib/prisma':{prisma:{productReview:{groupBy:async query=>{args=query;return [{productId:1,_avg:{rating:4},_count:{_all:2}}];}}}}});
  const response=await load('app/api/product-ratings/route.ts').GET(new Request(base+'/api/product-ratings?ids=1,2'));
  assert.deepEqual((await response.json()).data.ratings,[{productId:1,count:2,average:4},{productId:2,count:0,average:null}]);
  assert.equal(args.where.status,'APPROVED');assert.equal(args.where.product.status,'ACTIVE');assert.equal(args.where.invitation.order.status,'DELIVERED');assert.equal(args.where.invitation.order.paymentStatus,'PAID');
});

test("paginación pública conserva promedio global y no selecciona datos privados",async()=>{
  process.env.PRODUCT_REVIEWS_ENABLED='true';let list,aggregate;
  const load=loader({'@/lib/prisma':{prisma:{productReview:{findMany:async query=>{list=query;return [];},aggregate:async query=>{aggregate=query;return {_count:{_all:12},_avg:{rating:4}};}}}}});
  const response=await load('app/api/product-reviews/route.ts').GET(new Request(base+'/api/product-reviews?productId=1&page=2'));
  const data=(await response.json()).data;assert.equal(data.count,12);assert.equal(data.average,4);assert.equal(data.hasMore,false);assert.equal(list.skip,10);assert.equal(list.take,10);assert.equal('skip' in aggregate,false);
  for(const key of ['tokenHash','invitation','order','moderationNote'])assert.equal(key in list.select,false);
});

test("administración exige ADMIN antes de crear enlaces, listar o moderar",async()=>{
  process.env.PRODUCT_REVIEWS_ENABLED='true';
  const stubs={'@/lib/prisma':{prisma:{}},'@/lib/auth':{}};const load=loader(stubs);const {ApiError}=load('lib/api.ts');
  stubs['@/lib/auth'].requireUser=async roles=>{assert.deepEqual(roles,['ADMIN']);throw new ApiError(401,'Debes iniciar sesión');};
  assert.equal((await load('app/api/admin/product-reviews/route.ts').GET(new Request(base+'/api/admin/product-reviews'))).status,401);
  assert.equal((await load('app/api/admin/review-invitations/route.ts').POST(new Request(base+'/api/admin/review-invitations',{method:'POST'}))).status,401);
  assert.equal((await load('app/api/admin/product-reviews/[id]/route.ts').PATCH(new Request(base+'/api/admin/product-reviews/1',{method:'PATCH'}),{params:Promise.resolve({id:'1'})})).status,401);
});

test("selección pública devuelve solo campos comerciales de productos publicados",async()=>{
  let args;const load=loader({'@/lib/prisma':{prisma:{product:{findMany:async query=>{args=query;return [{id:1,variants:[{price:'90.50',stock:1}]}];}}}}});
  const response=await load('app/api/product-selection/route.ts').GET(new Request(base+'/api/product-selection?ids=1,2'));
  assert.equal(response.status,200);assert.equal((await response.json()).data[0].variants[0].price,90.5);
  assert.equal(args.where.status,'ACTIVE');assert.equal(args.where.category.active,true);assert.equal(args.where.variants.some.active,true);assert.equal(args.select.variants.where.active,true);assert.equal('cost' in args.select.variants.select,false);
});
