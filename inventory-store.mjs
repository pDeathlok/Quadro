import {createHash,randomUUID} from 'node:crypto';
import {open,readFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {ApiError} from './plan-store.mjs';
import {readKitInventory,readLooseParts} from './frontend/src/kit-inventory.js';

function ordered(value) {
  if (!value || typeof value!=='object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,ordered(value[key])]));
}
const digest=value=>createHash('sha256').update(JSON.stringify(ordered(value))).digest('hex');
const inventoryOf=value=>({inventory:readLooseParts(value.inventory),kitInventory:readKitInventory(value.kitInventory)});

export function workshopInventory(directory,plans) {
  const path=join(directory,'inventory.json');
  let queue=Promise.resolve();
  function exclusive(fn) {
    const result=queue.then(fn);
    queue=result.catch(()=>{});
    return result;
  }
  async function write(value) {
    const temp=path+'.'+randomUUID()+'.tmp';
    try {
      const file=await open(temp,'wx',0o600);
      try {await file.writeFile(JSON.stringify(value,null,2)+'\n'); await file.sync();}
      finally {await file.close();}
      await rename(temp,path);
    } finally {await rm(temp,{force:true});}
    return {value,revision:digest(value)};
  }
  async function current() {
    try {
      const value=JSON.parse(await readFile(path,'utf8'));
      if (!value?.kitInventory || !value.inventory) throw new Error('Invalid inventory file');
      return {value,revision:digest(value)};
    } catch (error) {if (error.code!=='ENOENT') throw error;}
    const {data,unreadable}=await plans.list();
    const candidates=new Map();
    for (const row of data) {
      const value=inventoryOf((await plans.read(row.id)).plan);
      const key=digest(value);
      if (!candidates.has(key)) candidates.set(key,{titles:[],value});
      candidates.get(key).titles.push(row.title);
    }
    const options=[...candidates.values()];
    if (!unreadable.length && options.length<=1) return write(options[0]?.value??inventoryOf({}));
    if (!options.length) options.push({titles:['空库存'],value:inventoryOf({})});
    return {options,unreadable,revision:digest([...candidates.keys(),...unreadable].sort())};
  }
  return {
    read:()=>exclusive(current),
    save:(revision,raw)=>exclusive(async()=>{
      const record=await current();
      if (revision!==record.revision) throw new ApiError(412,'inventory_conflict','共享库存已更新，请核对最新数量后再修改。');
      if (!raw?.kitInventory || !raw?.inventory) throw new ApiError(422,'invalid_inventory','库存格式无效。');
      return write(inventoryOf(raw));
    }),
  };
}
