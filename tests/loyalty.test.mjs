import test from 'node:test';
import assert from 'node:assert/strict';
import {loadTs} from './load-ts.mjs';
const p=loadTs('lib/loyalty-policy.ts');
const {buildOrderWhatsApp}=loadTs('lib/order-whatsapp.ts');
test('normaliza números de México sin identificar por nombre ni correo',()=>{
 assert.equal(p.loyaltyPhone('(55) 1111-1111'),'525511111111');assert.equal(p.loyaltyPhone('+52 55 1111 1111'),'525511111111');
 for(const phone of [null,'no proporcionado','123'])assert.equal(p.loyaltyPhone(phone),null);
});
test('periodo de 90 días exactos y regla de tres compras',()=>{const now=new Date('2026-12-07T18:00:00Z');assert.equal(now-p.loyaltySince(now),90*86400000);assert.equal(p.LOYALTY_PURCHASES,3);});
test('descuenta 50 por unidad seleccionada sin descontar otros productos',()=>{
 const lines=[{variantId:1,quantity:2,unitPrice:899,lineTotal:1798},{variantId:2,quantity:1,unitPrice:300,lineTotal:300}];
 assert.equal(p.loyaltyDiscount(lines,[1]),100);assert.equal(p.loyaltyDiscount(lines,[1,2]),150);
 assert.equal(p.promotionTotal(2098,100,80),2078);
});
test('rechaza productos ajenos, selección vacía, precios inferiores a 50 e importes negativos',()=>{
 assert.throws(()=>p.loyaltyDiscount([],[]));assert.throws(()=>p.loyaltyDiscount([],[3]));
 assert.throws(()=>p.loyaltyDiscount([{variantId:1,quantity:1,unitPrice:49,lineTotal:49}],[1]));
 assert.throws(()=>p.promotionTotal(40,50,0));assert.throws(()=>p.promotionTotal(100,50,-1));
});
test('bloquea pedidos pagados, reembolsados, enviados, conciliados o con liga de cobro',()=>{
 const order={status:'PENDING',paymentStatus:'PENDING',paymentMethod:'TO_CONFIRM',microsipIncludedAt:null,paymentPreferenceId:null,paymentReference:null};
 assert.equal(p.promotionEditable(order),true);
 for(const patch of [{status:'CANCELED'},{status:'SHIPPED'},{status:'DELIVERED'},{paymentStatus:'PAID'},{paymentStatus:'REFUNDED'},{paymentMethod:'ONLINE'},{microsipIncludedAt:new Date()},{paymentPreferenceId:'link'},{paymentReference:'payment'}])assert.equal(p.promotionEditable({...order,...patch}),false);
});
test('el navegador no puede imponer monto, repetir IDs ni omitir revisión de versión',()=>{
 const input={action:'apply',variantIds:[1],verifiedCustomer:true,expectedUpdatedAt:new Date().toISOString(),note:'Cliente verificado'};
 assert.equal(p.loyaltyApplySchema.safeParse(input).success,true);
 for(const change of [{discount:500},{variantIds:[1,1]},{variantIds:[-1]},{expectedUpdatedAt:'ayer'},{note:'x'}])assert.equal(p.loyaltyApplySchema.safeParse({...input,...change}).success,false);
});
test('WhatsApp muestra subtotal, descuento y total correcto sin enviar mensajes',()=>{
 const result=buildOrderWhatsApp({orderNumber:'TEST',customerName:'Prueba',customerEmail:null,customerPhone:'5511111111',notes:null,paymentMethod:'TO_CONFIRM',subtotal:1000,discount:100,total:900,shippingQuoted:false,shippingAddress:{},items:[]},{businessPhone:'5511111111'});
 assert.match(result.message,/Subtotal de productos:.*1,000/);assert.match(result.message,/Descuento autorizado:.*100/);assert.match(result.message,/TOTAL DE PRODUCTOS:.*900/);
});
test('WhatsApp desglosa el descuento solo en las presentaciones seleccionadas',()=>{
 const result=buildOrderWhatsApp({orderNumber:'TEST',customerName:'Prueba',customerEmail:null,customerPhone:'5511111111',notes:null,paymentMethod:'TO_CONFIRM',subtotal:1800,discount:100,total:1700,shippingQuoted:false,shippingAddress:{},promotion:{active:true,variantIds:[1]},items:[{variantId:1,productName:'Proteina',variantName:null,quantity:2,unitPrice:900,lineTotal:1800}]},{businessPhone:'5511111111'});
 assert.match(result.message,/Cliente frecuente:.*50.*por unidad.*100/);
});
