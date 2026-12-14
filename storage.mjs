import {randomUUID} from 'node:crypto';
import {open,rename,rm} from 'node:fs/promises';

export class ApiError extends Error {
  constructor(status,code,message) {
    super(message);
    this.status=status;
    this.code=code;
  }
}

// Each store owns its queue. A failed write must not block later retries.
export function createQueue() {
  let pending=Promise.resolve();
  return task=>{
    const result=pending.then(task);
    pending=result.catch(()=>{});
    return result;
  };
}

export async function writeJson(path,value,limit=Infinity) {
  const bytes=JSON.stringify(value,null,2)+'\n';
  if (Buffer.byteLength(bytes)>limit) throw new ApiError(413,'plan_too_large','方案文件超过 2 MB。');
  const temp=path+'.'+randomUUID()+'.tmp';
  const file=await open(temp,'wx',0o600);
  try {
    try {
      await file.writeFile(bytes,'utf8');
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temp,path);
  } catch (error) {
    await rm(temp,{force:true}).catch(()=>{});
    throw error;
  }
}
