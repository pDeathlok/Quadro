import test from 'node:test';
import assert from 'node:assert/strict';
import { makePart, orientations, parts, directions, partPoints, placementError, jointsFor, updateTube, usageFor, angleMount, mountBaseError, pointKey, validatePlan, emptyPlan } from '../frontend/src/model.js';
import { opposite } from '../frontend/src/part-catalog.js';
import { inventoryNames, kitCatalog } from '../frontend/src/kit-catalog.js';
import { previewQdf } from '../frontend/src/qdf-import.js';

const origin=[0,200,0];
const plan=items=>({...emptyPlan('测试'),items});
test('every catalog pose survives file validation and counts once',()=>{
  for (const type of Object.keys(parts)) for (const o of orientations(type)) {
    const item=makePart(type,origin,o);
    const restored=validatePlan(plan([item])).items;
    assert.deepEqual(restored,[item]);
    assert(partPoints(item).every(p=>p.every(Number.isFinite)));
    assert.equal(usageFor(restored,jointsFor(restored))[type],1);
    if (parts[type].group==='joint' && type!=='wedge45') {
      const tubes=o.split(',').map(dir=>makePart('t35',origin,dir));
      assert.equal(jointsFor(tubes).find(j=>pointKey(j.p)===pointKey(origin)).type,type);
    }
  }
});
test('mounts reserve the base arm and a single directed socket',()=>{
  for (const o of orientations('wedge45').filter(o=>o.startsWith('mount:'))) {
    const mount=makePart('wedge45',origin,o), {socket,slope,outward}=angleMount(mount);
    const base=makePart('t35',origin,opposite(outward));
    assert(mountBaseError(mount,[]));
    assert.equal(mountBaseError(mount,[base]),'');
    const manual=makePart('j2straight',origin,[opposite(outward),outward].sort().join(','));
    assert.equal(placementError(mount,[manual]),'');
    assert.equal(mountBaseError(mount,[manual]),'');
    assert(placementError(mount,[makePart('t35',origin,outward)]));
    for (const type of Object.keys(parts).filter(t=>parts[t].group==='tube')) {
      const forward=makePart(type,socket,slope);
      for (const tube of [forward,makePart(type,partPoints(forward)[1],opposite(slope))]) {
        const items=[tube,base,mount];
        validatePlan(plan(items));
        const joints=jointsFor(items);
        assert.equal(joints.find(j=>j.id===mount.id).open,0);
        assert(!joints.some(j=>pointKey(j.p)===pointKey(socket)));
        assert.equal(usageFor(items,joints).wedge45,1);
      }
    }
    for (const dir of Object.keys(directions).filter(dir=>dir!==slope)) {
      const wrong=makePart('t15',socket,dir);
      assert(placementError(wrong,[mount]));
      assert(placementError(mount,[wrong]));
    }
    assert(placementError(makePart('j3',socket),[mount]));
  }
});
test('QDF roof socket and compensated endpoint match the A0121 sample',()=>{
  const sample=['0, 0;', 'material3{1,"black",1}', 'material3{4,"blue",1}',
    'connector45_2{1,{4,0,0,0,400,1600,-400},1,0,0}',
    'tube2{4,{0.585786437627,0,0,3.414213562373,482.844155877284,1625.455844122716,-400},0,350,12.133054733276,0}'].join('\n');
  const {plan:record,skipped}=previewQdf(sample,'A0121');
  assert.deepEqual(skipped,[]);
  const [mount,tube]=record.items;
  assert.equal(pointKey(angleMount(mount).socket),pointKey(tube.p));
  assert.equal(pointKey(partPoints(tube)[1]),pointKey([19.1422077938654,191.6877922061358,-40]));
  assert.deepEqual(validatePlan(JSON.parse(JSON.stringify(record))),record);
});
test('every inventory accessory can be recorded without double counting a modeled part',()=>{
  const accessories=Object.fromEntries(Object.keys(inventoryNames).filter(k=>!parts[k]).map(k=>[k,2]));
  for (const kit of Object.values(kitCatalog)) for (const key of Object.keys(kit.contents)) assert(Object.hasOwn(inventoryNames,key));
  const restored=validatePlan({...plan([]),accessories});
  assert.deepEqual(usageFor([],[],restored.accessories),accessories);
  assert.throws(()=>validatePlan({...plan([]),accessories:{t35:1}}));
});
test('coincident 135 degree tube arms alone cannot create a physical offset adapter',()=>{
  const pipes=['-Y','Y+Z'].map(dir=>makePart('t35',origin,dir));
  const joints=jointsFor(pipes);
  assert.equal(usageFor(pipes,joints).wedge45,undefined);
  assert.equal(joints.find(j=>pointKey(j.p)===pointKey(origin)).open,2);
});
test('QDF connector arm masks retain unused sockets and distinguish flat and spatial hubs',()=>{
  for (const [mask,type] of [[3,'j2straight'],[5,'j2corner'],[13,'j3flat'],[21,'j3'],[15,'j4flat'],[23,'j4'],[31,'j5'],[63,'j6']]) {
    const qdf='0, 0;\nmaterial3{1,"black",1}\n'+
      'connector3{1,{2,0,2,0,0,0,0},1,0,'+mask+','+(63-mask)+',4095,0}';
    const {plan,skipped}=previewQdf(qdf,'test');
    assert.deepEqual(skipped,[]);
    assert.equal(plan.items[0].type,type);
    if (mask===3) assert.equal(plan.items[0].o,'-Z,Z');
  }
});
test('all catalog orientations produce finite visible 3D geometry',async()=>{
  const {createLibrary}=await import('../frontend/src/viewport.js');
  const library=createLibrary();
  try {
    for (const type of Object.keys(parts)) for (const o of orientations(type)) {
      const mesh=library.make(makePart(type,origin,o));
      mesh.updateMatrixWorld(true);
      let vertices=0;
      mesh.traverse(object=>{
        assert(object.matrixWorld.elements.every(Number.isFinite));
        if (!object.geometry) return;
        const positions=object.geometry.getAttribute('position');
        vertices+=positions.count;
        assert(positions.array.every(Number.isFinite));
      });
      assert(vertices>0,type+' '+o);
    }
  } finally { library.dispose(); }
});

test('QDF history uses birth inclusive and death exclusive bounds',()=>{
  const lines=['2, 2;','roof2{0,{4,0,0,0,10,0,0},0,0,2}',
    'roof2{0,{4,0,0,0,20,0,0},0,2,3}','roof2{0,{4,0,0,0,30,0,0},0,3}',
    'roof2{0,{4,0,0,0,40,0,0},0,-1}'];
  const r=previewQdf(lines.join('\n'),'history');
  assert.equal(r.inactive,2);
  assert.deepEqual(r.skipped,[['roof2',1]]);
  assert.deepEqual(r.plan.fittings.map(f=>f.p),[[2,0,0]]);
  assert.deepEqual(validatePlan(JSON.parse(JSON.stringify(r.plan))),r.plan);
  assert.equal(usageFor([],[],{},r.plan.fittings).roofFabric,1);
  assert.throws(()=>validatePlan({...r.plan,fittings:[{...r.plan.fittings[0],q:[0,0,0,0]}]}));
});

test('wheel bearings require a carrier, correct axle and individual matching parts',async()=>{
  const {fittingWarnings}=await import('../frontend/src/qdf-fittings.js');
  const f=(kind,p,q=[0,0,0,1])=>({kind,p,q});
  const bearing=f('bearing2',[0,40,0]), lock=f('steering-lock2',bearing.p);
  const wheel=f('multi-wheel2',[5,40,0],[1,0,0,0]);
  const run=(items)=>fittingWarnings(items,[bearing.p]);
  assert.deepEqual(run([bearing,lock,wheel]),[]);
  assert(run([bearing,wheel]).some(s=>s.includes('轮锁')));
  assert(run([bearing,lock,{...wheel,q:[0,1,0,0]}]).some(s=>s.includes('朝向')));
  assert(run([bearing,lock,{...wheel,p:[4,40,0]}]).length);
  assert(run([bearing,bearing,lock,wheel]).length);
  assert(fittingWarnings([bearing,lock,wheel]).some(s=>s.includes('框架')));
});

test('slide exit rotation, missing support and textile anchors are checked independently',async()=>{
  const {fittingWarnings}=await import('../frontend/src/qdf-fittings.js');
  const q=[0,0,0,1], slide={kind:'curved-slide2',p:[0,80,0],q};
  const end={kind:'slide-end2',p:[60,0,60],q:[0,Math.SQRT1_2,0,Math.SQRT1_2]};
  const tubes=[{a:[-20,80,0],b:[20,80,0],length:35},...[-20,20].map(x=>({a:[x,100,0],b:[x,80,0],length:15}))];
  assert.deepEqual(fittingWarnings([slide,end],[],tubes),[]);
  assert(fittingWarnings([slide,{...end,q}],[],tubes).some(w=>w.includes('出口')));
  assert(fittingWarnings([slide,end],[],tubes.slice(1)).some(w=>w.includes('支撑')));
  const cloth={kind:'textil2',size:[35,75],p:[0,20,0],q};
  const corners=[[-40,0,0],[40,0,0],[-40,40,0],[40,40,0]];
  assert.deepEqual(fittingWarnings([cloth],corners),[]);
  assert.match(fittingWarnings([cloth],corners.slice(1))[0],/1 个预期固定点/);
});

test('double-tube clamp requires both parallel tubes with the correct lateral offset',async()=>{
  const {fittingWarnings}=await import('../frontend/src/qdf-fittings.js');
  const clamp={kind:'clamp2',p:[10,20,0],q:[0,0,0,1]};
  const rail=z=>({a:[0,20,z],b:[40,20,z],length:35});
  assert.deepEqual(fittingWarnings([clamp],[],[rail(0),rail(-5)]),[]);
  assert.match(fittingWarnings([clamp],[],[rail(0),rail(5)])[0],/平行管/);
});

test('A0121 folded textile counts once and still detects missing or displaced rails', async()=>{
  const {fittingWarnings,roundTextileFolds}=await import('../frontend/src/qdf-fittings.js');
  const face=(p,q)=>({kind:'textil2',size:[38,75],color:'green',p,q});
  const pair=[face([-40,40,-61.5],[-.5,-.5,.5,.5]),face([-21.5,40,-80],[0,0,Math.SQRT1_2,Math.SQRT1_2])];
  const rails=[0,80].flatMap(y=>[
    {a:[-40,y,-40],b:[-40,y,-80],length:35},
    {a:[0,y,-80],b:[-40,y,-80],length:35},
  ]);
  const nodes=rails.flatMap(t=>[t.a,t.b]);
  assert.equal(roundTextileFolds(pair).size,2);
  assert.deepEqual(usageFor([],[],{},pair),{ringFabric:1});
  assert.deepEqual(fittingWarnings(pair,nodes,rails),[]);
  assert.equal(fittingWarnings(pair,nodes,rails.slice(1)).length,1);
  const moved=[{...rails[0],a:[-40,0,-43]},...rails.slice(1)];
  assert.equal(fittingWarnings(pair,nodes,moved).length,1);
  assert.equal(roundTextileFolds([pair[0],{...pair[1],p:[-21.5,40,-83]}]).size,0);
  assert.equal(roundTextileFolds([pair[0]]).size,0);
});

test('removing the last tube preserves a manually placed hub and clears derived hubs',()=>{
  const hub=makePart('j5',origin);
  const tube=makePart('t35',origin,hub.o.split(',')[0]);
  assert.deepEqual(updateTube([hub,tube],tube,null),[hub]);
  assert.deepEqual(jointsFor(updateTube([tube],tube,null)),[]);
});
