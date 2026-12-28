import test from 'node:test';
import assert from 'node:assert/strict';
import {regionalObservations} from '../src/regional-observations';
const proto={latitude:-6,longitude:-77,altitude_m:900,sampled_on:'2026-10-01',validated_parameters:[{code:'sample_crop',label:'Cultivo',value:'Café',unit:'texto',kind:'reported' as const,table:'prueba'},{code:'ph',label:'pH',value:5.2,unit:'pH',kind:'reported' as const,table:'prueba'}]};
test('regional data uses only nearby dated crop readings without imputing missing values or recommending doses',()=>{
 const rows=[proto,{...proto,altitude_m:null,validated_parameters:[...proto.validated_parameters.slice(0,1),{...proto.validated_parameters[1],value:5.8}]},{...proto,latitude:-7},{...proto,sampled_on:'2023-01-01'},{...proto,sampled_on:null},{...proto,altitude_m:1200}];
 const summary=regionalObservations({latitude:-6,longitude:-77,altitude_m:900},rows,'2026-12-28');
 assert.deepEqual(summary,{sampleCount:2,radiusKm:15,altitudeIncomplete:true,ranges:[{label:'pH',unit:'pH',min:5.2,max:5.8,count:2}],kind:'descriptive_only'});
 assert.equal(regionalObservations({latitude:-8,longitude:-77,altitude_m:null},rows,'2026-12-28'),null);
 assert.equal(regionalObservations({latitude:-6,longitude:-77,altitude_m:900},[{...proto,validated_parameters:[proto.validated_parameters[0]]}],'2026-12-28'),null);
});
