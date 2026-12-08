import { createHash,randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir,open,readdir,rename,rm } from 'node:fs/promises';
import { join } from 'node:path';
import { validatePlan } from './frontend/src/model.js';

export const maxPlanBytes=2_000_000;
export const planIdPattern='[a-zA-Z0-9_-]{1,64}';
const planName=new RegExp('^('+planIdPattern+')\\.quadro\\.json$');

export class ApiError extends Error {
  constructor(status,code,message) {
    super(message);
    this.status=status;
    this.code=code;
  }
}

function checkedPlan(value) {
  try {
    return validatePlan(value);
  } catch (error) {
    throw new ApiError(422,'invalid_plan',error.message);
  }
}

export function createPlanStore(directory) {
  const ready=mkdir(directory,{recursive:true});
  let queue=Promise.resolve();
  const path=(id)=>join(directory,id+'.quadro.json');

  async function read(id) {
    await ready;
    let file;
    try {
      file=await open(path(id),constants.O_RDONLY|(constants.O_NOFOLLOW??0));
      const stat=await file.stat();
      if (!stat.isFile() || stat.size>maxPlanBytes) throw new Error('Invalid plan file.');
      const bytes=await file.readFile();
      const revision=createHash('sha256').update(bytes).digest('hex');
      const plan=validatePlan(JSON.parse(bytes));
      return {id,revision,updatedAt:stat.mtime.toISOString(),plan};
    } catch (error) {
      if (error.code==='ENOENT') throw new ApiError(404,'not_found','方案文件不存在。');
      throw new ApiError(422,'unreadable_plan','方案文件无法读取。');
    } finally {
      await file?.close();
    }
  }

  async function list() {
    await ready;
    const entries=await readdir(directory,{withFileTypes:true});
    const ids=entries.filter((entry)=>entry.isFile()).map((entry)=>entry.name.match(planName)?.[1]).filter(Boolean);
    const data=[];
    const unreadable=[];
    for (const id of ids) {
      try {
        const {updatedAt,plan}=await read(id);
        data.push({id,updatedAt,title:plan.title,partCount:plan.items.length});
      } catch {
        unreadable.push(id+'.quadro.json');
      }
    }
    data.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.title.localeCompare(b.title,'zh-CN'));
    return {data,unreadable};
  }

  async function write(id,plan) {
    const bytes=JSON.stringify(plan,null,2)+'\n';
    if (Buffer.byteLength(bytes)>maxPlanBytes) throw new ApiError(413,'plan_too_large','方案文件超过 2 MB。');
    const temp=join(directory,'.'+id+'-'+randomUUID()+'.tmp');
    try {
      const file=await open(temp,'wx',0o600);
      try { await file.writeFile(bytes,'utf8'); await file.sync(); }
      finally { await file.close(); }
      await rename(temp,path(id));
    } catch (error) {
      await rm(temp,{force:true}).catch(()=>{});
      throw error;
    }
    return read(id);
  }

  function exclusive(task) {
    const next=queue.then(task);
    queue=next.catch(()=>{});
    return next;
  }

  return {
    read,list,
    create(value) {
      return exclusive(async()=>{
        await ready;
        return write(randomUUID(),checkedPlan(value));
      });
    },
    save(id,revision,value) {
      return exclusive(async()=>{
        const current=await read(id);
        const next=checkedPlan(value);
        if (JSON.stringify(current.plan)===JSON.stringify(next)) return current;
        if (current.revision!==revision) throw new ApiError(412,'plan_conflict','方案文件已被其他窗口更新。可以另存副本。');
        return write(id,next);
      });
    },
  };
}
