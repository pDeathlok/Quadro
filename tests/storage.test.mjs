import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPlanStore} from '../plan-store.mjs';
import {workshopInventory} from '../inventory-store.mjs';
import {emptyPlan} from '../frontend/src/model.js';

async function setup(t) {
  const directory=await mkdtemp(join(tmpdir(),'quadro-store-'));
  t.after(()=>rm(directory,{recursive:true,force:true}));
  const plans=createPlanStore(directory);
  return {directory,plans,stock:workshopInventory(directory,plans)};
}

test('concurrent edits preserve the first save and allow retries after a conflict', async t=>{
  const {plans,directory}=await setup(t);
  const {id,revision,plan}=await plans.create(emptyPlan('草稿'));
  const draft={...plan,title:'首个窗口',accessories:{wheel:2}};
  const first=plans.save(id,revision,draft);
  const second=plans.save(id,revision,{...plan,title:'另一个窗口'});
  await assert.rejects(second,{code:'plan_conflict'});
  const saved=await first;
  assert.deepEqual(await plans.save(id,revision,draft),saved);
  await assert.rejects(plans.save(id,saved.revision,{...draft,items:[null]}),{code:'invalid_plan'});
  assert.deepEqual((await plans.read(id)).plan,draft);
  assert.deepEqual(await readdir(directory),[id+'.quadro.json']);
});

test('shared stock retries are idempotent and stale changes cannot overwrite quantities',async t=>{
  const {stock}=await setup(t);
  const original=await stock.read();
  assert.deepEqual(original.value.kitInventory.quantities,{});
  const value={...original.value,inventory:{j5:7}};
  const saved=await stock.save(original.revision,value);
  assert.deepEqual(await stock.save(original.revision,value),saved);
  await assert.rejects(stock.save(original.revision,original.value),{code:'inventory_conflict'});
  assert.deepEqual(await stock.read(),saved);
});

test('migration keeps distinct plan inventories and reports unreadable files',async t=>{
  const {directory,plans,stock}=await setup(t);
  await plans.create(emptyPlan('A',{j5:1}));
  await plans.create(emptyPlan('B',{j5:2}));
  await writeFile(join(directory,'broken.quadro.json'),'{');
  const pending=await stock.read();
  assert.deepEqual(pending.unreadable,['broken.quadro.json']);
  assert.deepEqual(pending.options.map(o=>o.value.inventory.j5).sort(),[1,2]);
  const choice=pending.options[0].value;
  await stock.save(pending.revision,choice);
  assert.deepEqual((await stock.read()).value,choice);
});
