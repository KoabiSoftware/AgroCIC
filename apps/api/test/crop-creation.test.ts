import 'reflect-metadata';
import test from 'node:test';
import assert from 'node:assert/strict';
const {DomainService}=require('../dist/domain');

const owner='a0000000-0000-4000-a000-000000000001';
const cropType='00000000-0000-4000-a000-000000000001';

function fixture(insertError:any=null) {
 let inserted:any;
 const calls:string[]=[];
 const db={from:(table:string)=>{
  assert.equal(table,'crops');
  return {
   insert:async(value:any)=>{calls.push('insert');inserted=value;return {data:null,error:insertError};},
   select:(projection:string)=>{
    calls.push('select');assert.match(projection,/crop_types/);
    return {eq:(column:string,id:string)=>{
     assert.equal(column,'id');assert.equal(id,inserted.id);
     return {single:async()=>({data:{...inserted,crop_type:{id:cropType,name:'Cacao'}},error:null})};
    }};
   }
  };
 }};
 return {service:new DomainService({}),context:{user:{id:owner},db},calls,get inserted(){return inserted;}};
}

test('crop creation commits a minimal insert before fetching its representation with the same RLS client',async()=>{
 const f=fixture();
 const result=await f.service.createCrop(f.context,{crop_type_id:cropType,name:'Parcela propia',latitude:-8,longitude:-79});
 assert.deepEqual(f.calls,['insert','select']);
 assert.match(result.id,/^[0-9a-f-]{36}$/);
 assert.equal(result.owner_id,owner);
 assert.equal(result.crop_type.id,cropType);
});

test('crop creation cannot accept a foreign owner or a caller-chosen identifier',async()=>{
 const f=fixture();
 const result=await f.service.createCrop(f.context,{crop_type_id:cropType,name:'Parcela propia',owner_id:'foreign-owner',id:'caller-id'});
 assert.equal(result.owner_id,owner);
 assert.notEqual(result.id,'caller-id');
});

test('a rejected insert is not followed by a read or an elevated-client retry',async()=>{
 const f=fixture({code:'42501',message:'RLS rejected'});
 await assert.rejects(f.service.createCrop(f.context,{crop_type_id:cropType,name:'Parcela propia'}),(error:any)=>error.status===403);
 assert.deepEqual(f.calls,['insert']);
});

test('coordinate validation happens before inserting any crop',async()=>{
 const f=fixture();
 await assert.rejects(f.service.createCrop(f.context,{crop_type_id:cropType,name:'Parcela propia',latitude:-8}),(error:any)=>error.status===400);
 assert.deepEqual(f.calls,[]);
});

test('parcel deletion scopes even an elevated database client to the authenticated owner',async()=>{
 const cropId='b0000000-0000-4000-a000-000000000001';
 const filters=new Map<string,string>();
 let storedOwner='another-owner';
 const query={
  eq(column:string,value:string){filters.set(column,value);return query;},
  select(column:string){assert.equal(column,'id');return query;},
  async maybeSingle(){
   assert.deepEqual([...filters],[['id',cropId],['owner_id',owner]]);
   return {data:storedOwner===owner ? {id:cropId} : null,error:null};
  },
 };
 const service=new DomainService({admin:()=>({from(table:string){
  assert.equal(table,'crops');return {delete:()=>query};
 }})});
 const ctx={user:{id:owner},role:'admin'};
 await assert.rejects(service.deleteCrop(ctx,cropId),(error:any)=>error.status===404);
 storedOwner=owner;
 assert.deepEqual(await service.deleteCrop(ctx,cropId),{deleted:true});
});
