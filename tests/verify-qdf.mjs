// node tests/verify-qdf.mjs <directory containing the four official QDF files> <quadro-3D checkout>
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {previewQdf} from '../frontend/src/qdf-import.js';
import {usageFor,jointsFor,validatePlan} from '../frontend/src/model.js';
import {createLibrary} from '../frontend/src/viewport.js';

const [samples,reference]=process.argv.slice(2);
if (!samples || !reference) throw new Error('需要厂家 QDF 目录和 quadro-3D 源码目录。');
const {parseQDF}=await import(pathToFileURL(resolve(reference,'web/js/qdfimport.js')));
const catalog=JSON.parse(await readFile(resolve(reference,'data/parts.json'),'utf8'));
const expected=[
  ['B0050',104,30,0,0],['C0086',107,2,2037,0],
  ['C0136',284,24,0,0],['A0121',148,5,0,0],
];
const library=createLibrary();
try {
  for (const [name,items,fittings,inactive,issues] of expected) {
    const text=await readFile(resolve(samples,name+'.qdf'),'utf8');
    const parsed=previewQdf(text,name), plan=parsed.plan, other=parseQDF(text,catalog);
    assert.deepEqual([plan.items.length,plan.fittings.length,parsed.inactive,parsed.warnings.length],[items,fittings,inactive,issues],name);
    assert.deepEqual(parsed.skipped,[],name);
    assert.deepEqual(validatePlan(JSON.parse(JSON.stringify(plan))),plan);
    const counts=usageFor(plan.items,jointsFor(plan.items,plan.fittings),plan.accessories,plan.fittings);
    if (name==='A0121') assert.equal(counts.ringFabric,2);
    if (name==='B0050') for (const key of ['wheel','wheelLock','wheelBearing','doubleTube']) assert.equal(counts[key],2,key);
    if (name==='C0086' || name==='C0136') assert.equal(counts.slideRunOut,1);
    for (const f of plan.fittings) {
      const mesh=library.fitting(f);
      assert(mesh.children.length>0);
      mesh.updateMatrixWorld(true);
      mesh.traverse(o=>assert(o.matrixWorld.elements.every(Number.isFinite)));
    }
    assert.equal(plan.fittings.filter(f=>f.kind==='textil2').length,other.textiles.length);
    assert.equal(plan.fittings.filter(f=>f.kind==='clamp2').length,other.clamps.length);
    const compareKinds=new Set(['roof2','slide2','curved-slide2','slide-end2','multi-wheel2','bearing2','steering-lock2','textil-round2']);
    const candidates=plan.fittings.filter(f=>compareKinds.has(f.kind));
    for (const f of [...other.slides,...other.fittings].filter(f=>compareKinds.has(f.kind))) {
      const i=candidates.findIndex(c=>c.kind===f.kind && Math.hypot(...c.p.map((v,j)=>v-[f.x,f.y,f.z][j]))<.01 &&
        Math.abs(Math.abs(c.q.reduce((n,v,j)=>n+v*f.quat[j],0))-1)<.0001);
      assert(i>=0,name+' '+f.kind);
      candidates.splice(i,1);
    }
    assert.equal(candidates.length,0);
    console.log(name,{items,fittings,inactive,issues});
  }
} finally { library.dispose(); }
