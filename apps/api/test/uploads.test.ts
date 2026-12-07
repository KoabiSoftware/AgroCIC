import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const {DomainService}=require('../dist/domain');

test('Uploaded photo becomes a metadata-free WebP with bounded dimensions in private Storage',async()=>{
 const source=await sharp({create:{width:3200,height:2400,channels:3,background:'#6a8e37'}}).jpeg().withMetadata({orientation:6}).toBuffer();
 let stored:Buffer|undefined,path='',metadata:any,options:any,ttl=0;
 const bucket={
  upload:async(p:string,bytes:Buffer,o:any)=>{path=p;stored=bytes;options=o;return {error:null};},
  createSignedUrl:async(p:string,seconds:number)=>{ttl=seconds;return {data:{signedUrl:`https://test.invalid/signed/${p}`},error:null};},
  remove:async()=>({error:null}),
 };
 const ctx:any={
  user:{id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'},
  db:{
   storage:{from:(name:string)=>{assert.equal(name,'agrocic-media');return bucket;}},
   from:(name:string)=>{
    assert.equal(name,'media_files');
    return {insert:async(row:any)=>{metadata=row;return {data:null,error:null};}};
   }
  }
 };
 const result=await new DomainService({}).upload(ctx,{buffer:source,mimetype:'image/jpeg'});
 assert.match(path,/^aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa\/[0-9a-f-]{36}\.webp$/);
 assert.ok(stored);
 const image=await sharp(stored).metadata();
 assert.equal(image.format,'webp');assert.equal(image.width,1440);assert.equal(image.height,1920);
 assert.equal(image.orientation,undefined);assert.equal(image.exif,undefined);
 assert.equal(options.contentType,'image/webp');assert.equal(options.upsert,false);
 assert.equal(metadata.owner_id,ctx.user.id);assert.equal(metadata.crop_id,null);assert.equal(metadata.size_bytes,stored.length);
 assert.equal(ttl,600);assert.equal(result.path,path);assert.ok(result.signed_url.includes('/signed/'));
});

test('Failed media metadata insert cleans up the unreferenced Storage object',async()=>{
 const source=await sharp({create:{width:16,height:16,channels:3,background:'#6a8e37'}}).png().toBuffer();
 let removed:string[]=[];
 const ctx:any={user:{id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'},db:{storage:{from:()=>({upload:async()=>({error:null}),remove:async(paths:string[])=>{removed=paths;return {error:null};}})},from:()=>({insert:async()=>({data:null,error:{code:'42501',message:'denied'}})})}};
 await assert.rejects(new DomainService({}).upload(ctx,{buffer:source,mimetype:'image/png'}));
 assert.equal(removed.length,1);assert.ok(removed[0].endsWith('.webp'));
});

test('Report photo uploads use insert-only permissions and tolerate a concurrent retry',async()=>{
 const source=await sharp({create:{width:16,height:16,channels:3,background:'#6a8e37'}}).png().toBuffer();
 const owner='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
 const photoId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
 const path=`${owner}/${photoId}.webp`;
 let uploads=0;
 let inserts=0;
 const ctx={user:{id:owner},db:{
  storage:{from:()=>({
   upload:async(storedPath:string)=>{
    assert.equal(storedPath,path);
    return {error:++uploads===1 ? null : {statusCode:'409'}};
   },
  })},
  from:(table:string)=>{
   assert.equal(table,'media_files');
   return {insert:async(row:{path:string})=>{
    assert.equal(row.path,path);
    return {error:++inserts===1 ? null : {code:'23505',message:'duplicate path'}};
   }};
  },
 }};
 const service=new DomainService({});
 const file={buffer:source,mimetype:'image/png'};
 assert.deepEqual(await service.upload(ctx,file,undefined,photoId),{path});
 assert.deepEqual(await service.upload(ctx,file,undefined,photoId),{path});
 assert.equal(inserts,2);
});
