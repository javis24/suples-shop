import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./load-ts.mjs";
const policy = loadTs("lib/product-engagement.ts");
const service = loadTs("lib/product-reviews.ts");
const { engagementBody } = loadTs("lib/engagement-api.ts");

test("favoritos y comparador restauran solo IDs válidos, únicos y dentro del límite", () => {
  assert.deepEqual(policy.savedProductIds('[1,2,2,"3",null,-1,0,1.5,4]',3),[1,2,4]);
  for(const raw of ["bad",'{}',null]) assert.deepEqual(policy.savedProductIds(raw,100),[]);
  assert.deepEqual(policy.toggleProductId([1,2,3],4,3),[1,2,3]);
  assert.deepEqual(policy.toggleProductId([1,2,3],2,3),[1,3]);
  assert.deepEqual(policy.toggleProductId([1,2],3,3),[1,2,3]);
  assert.deepEqual(policy.toggleProductId([1,2],NaN,3),[1,2]);
});

test("consulta de selección evita IDs arbitrarios, demasiados productos y enteros inseguros",()=>{
  assert.deepEqual(policy.queryProductIds('1,2,2,3'),[1,2,3]);
  for(const value of [null,'','1 OR 1=1','0','-1','1.2','9007199254740992',Array.from({length:101},(_,i)=>i+1).join(',')]) assert.throws(()=>policy.queryProductIds(value));
});

test("reseñas requieren estrellas enteras, consentimiento, alias y comentario sin contacto",()=>{
  const valid={token:'a'.repeat(64),productId:1,rating:4,displayName:'Comprador',comment:'Buena presentación y entrega.',publishConsent:true};
  assert.equal(policy.productReviewSchema.safeParse(valid).success,true);
  for(const change of [{rating:0},{rating:6},{rating:2.5},{publishConsent:false},{comment:'corto'},{comment:'Mi correo es test@example.com'},{displayName:'5512345678'},{website:'spam'},{status:'APPROVED'},{token:'bad'}]) assert.equal(policy.productReviewSchema.safeParse({...valid,...change}).success,false,JSON.stringify(change));
});

test("solo pedidos pagados y entregados admiten enlaces vigentes no revocados",()=>{
  const order={status:'DELIVERED',paymentStatus:'PAID'};
  assert.equal(policy.reviewEligible(order),true);
  for(const change of [{status:'PENDING'},{status:'CANCELED'},{paymentStatus:'PENDING'},{paymentStatus:'REFUNDED'}]) assert.equal(policy.reviewEligible({...order,...change}),false);
  const invitation={order,expiresAt:new Date(2000),revokedAt:null};
  assert.equal(policy.reviewPermission(invitation,1000),true);
  assert.equal(policy.reviewPermission(invitation,2000),false);
  assert.equal(policy.reviewPermission({...invitation,revokedAt:new Date()},1000),false);
});

test("los cuerpos JSON rechazan origen ajeno y tamaño excesivo",async()=>{
  const make=(body,origin='http://localhost:3000')=>new Request('http://localhost:3000/api/product-reviews',{method:'POST',headers:{origin,'content-type':'application/json'},body});
  await assert.rejects(engagementBody(make('{}','https://outside.example'),policy.reviewAccessSchema),/Solicitud no permitida/);
  await assert.rejects(engagementBody(make('x'.repeat(10001)),policy.reviewAccessSchema),/demasiado grandes/);
  await assert.rejects(engagementBody(make('{'),policy.reviewAccessSchema),/no son válidos/);
});

function harness() {
  const state={order:{id:1,orderNumber:'SS-TEST-1',status:'DELIVERED',paymentStatus:'PAID'},invitation:null,reviews:[],active:true,purchased:true,locks:0};
  let queue=Promise.resolve();
  const invite=()=>state.invitation?{...state.invitation,order:{...state.order,items:[{variant:{product:{id:10,name:'Producto de prueba',slug:'prueba',status:state.active?'ACTIVE':'ARCHIVED'}}},{variant:{product:{id:10,name:'Producto de prueba',slug:'prueba',status:'ACTIVE'}}},{variant:null}]},reviews:state.reviews.map(r=>({productId:r.productId,status:r.status}))}:null;
  const fullReview=id=>{const r=state.reviews.find(r=>r.id===id);return r?{...r,invitation:invite(),product:{status:state.active?'ACTIVE':'ARCHIVED'}}:null;};
  const db={
    $transaction:operation=>{const work=queue.then(()=>operation(db));queue=work.catch(()=>{});return work;},
    $queryRaw:async()=>{state.locks++;return [{id:1}];},
    order:{findUnique:async()=>({...state.order}),findUniqueOrThrow:async()=>({...state.order})},
    reviewInvitation:{
      upsert:async({create,update})=>{state.invitation=state.invitation?{...state.invitation,...update}:{id:1,...create};return invite();},
      findUnique:async({where})=>state.invitation&&(where.id===state.invitation.id||where.tokenHash===state.invitation.tokenHash)?invite():null,
      updateMany:async({data})=>{if(state.invitation)Object.assign(state.invitation,data);return {count:state.invitation?1:0};},
    },
    orderItem:{findFirst:async({where})=>state.purchased&&state.active&&where.variant.is.productId===10?{id:1}:null},
    productReview:{
      findUnique:async({where})=>where.id?fullReview(where.id):state.reviews.find(r=>r.invitationId===where.invitationId_productId.invitationId&&r.productId===where.invitationId_productId.productId)??null,
      findUniqueOrThrow:async({where})=>fullReview(where.id),
      create:async({data})=>{const r={id:state.reviews.length+1,...data};state.reviews.push(r);return r;},
      update:async({where,data})=>{const r=state.reviews.find(r=>r.id===where.id);Object.assign(r,data);return r;},
    }
  };
  return {db,state};
}
async function issued(h) { const result=await service.issueReviewInvitation(h.db,'SS-TEST-1',1,'create');return result.path.split('#')[1]; }
const review=token=>({token,productId:10,rating:4,displayName:'Comprador',comment:'Buena presentación y entrega.',publishConsent:true});

test("invitaciones guardan digest, vencen y regenerar invalida el enlace anterior",async()=>{
  const h=harness(), first=await issued(h);
  assert.match(first,/^[a-f0-9]{64}$/);assert.notEqual(h.state.invitation.tokenHash,first);assert.equal(h.state.invitation.tokenHash,service.reviewTokenHash(first));
  const access=await service.reviewAccess(h.db,first);assert.equal(access.products.length,1);assert.equal('order' in access,false);assert.equal('tokenHash' in access,false);
  const second=await issued(h);assert.notEqual(second,first);
  await assert.rejects(service.reviewAccess(h.db,first),/no está disponible/);
  await service.issueReviewInvitation(h.db,'SS-TEST-1',1,'revoke');
  await assert.rejects(service.reviewAccess(h.db,second),/no está disponible/);
});

test("solo productos comprados pueden valorarse y todas las reseñas nacen pendientes",async()=>{
  const h=harness(), token=await issued(h);
  await assert.rejects(service.submitProductReview(h.db,{...review(token),productId:11}),/Solo puedes valorar/);
  const result=await service.submitProductReview(h.db,review(token));assert.equal(result.status,'PENDING');assert.equal(result.repeated,false);
  assert.equal(h.state.reviews.length,1);assert.equal('token' in h.state.reviews[0],false);assert.equal(h.state.locks>0,true);
});

test("reintentos concurrentes no duplican reseñas ni permiten cambiar una ya enviada",async()=>{
  const h=harness(), token=await issued(h);
  const results=await Promise.all([service.submitProductReview(h.db,review(token)),service.submitProductReview(h.db,review(token))]);
  assert.equal(h.state.reviews.length,1);assert.equal(results.filter(r=>r.repeated).length,1);
  await assert.rejects(service.submitProductReview(h.db,{...review(token),rating:1}),/Ya enviaste/);
});

test("cambios de pago/estado, vencimiento o revocación impiden enviar opiniones",async()=>{
  for(const change of [h=>h.state.order.status='CANCELED',h=>h.state.order.paymentStatus='REFUNDED',h=>h.state.invitation.expiresAt=new Date(0),h=>h.state.invitation.revokedAt=new Date()]) {
    const h=harness(), token=await issued(h);change(h);
    await assert.rejects(service.submitProductReview(h.db,review(token)),/no está disponible/);assert.equal(h.state.reviews.length,0);
  }
});

test("moderación registra actor y nota; no aprueba compras inválidas o productos archivados",async()=>{
  const h=harness(), token=await issued(h);const r=await service.submitProductReview(h.db,review(token));
  await service.moderateProductReview(h.db,r.id,'APPROVED','Verificada',7);
  assert.equal(h.state.reviews[0].status,'APPROVED');assert.equal(h.state.reviews[0].moderatedById,7);assert.equal(h.state.reviews[0].moderationNote,'Verificada');
  h.state.order.paymentStatus='REFUNDED';await assert.rejects(service.moderateProductReview(h.db,r.id,'APPROVED','',7),/pagado y entregado/);
  await service.moderateProductReview(h.db,r.id,'REJECTED','Oculta',7);assert.equal(h.state.reviews[0].status,'REJECTED');
  assert.equal(service.publicReviewWhere.status,'APPROVED');assert.equal(service.publicReviewWhere.invitation.order.paymentStatus,'PAID');assert.equal(service.publicReviewWhere.invitation.order.status,'DELIVERED');
});
