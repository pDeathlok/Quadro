const base='/api/v1/plans';
const activeKey='quadro-workshop-active-plan';

async function request(path,options) {
  const response=await fetch(path,{...options,headers:{Accept:'application/json',...options?.headers}});
  const result=await response.json();
  if (!response.ok) {
    const error=new Error(result?.error?.message??'工坊后端暂不可用。');
    error.code=result?.error?.code;
    throw error;
  }
  return result;
}

export const listPlans=()=>request(base);
export const loadPlan=(id)=>request(base+'/'+encodeURIComponent(id));
export const createPlan=(plan)=>request(base,{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(plan),
});
const savePlan=(id,revision,plan)=>request(base+'/'+encodeURIComponent(id),{
  method:'PUT',headers:{'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:JSON.stringify(plan),
});

export function lastActivePlan() {
  try {return localStorage.getItem(activeKey);}
  catch {return null;}
}

export function rememberPlan(id) {
  try {localStorage.setItem(activeKey,id);}
  catch { /* The plan itself is stored by the backend. */ }
}

export function fileAutosave(record,onStatus) {
  let saved=record.plan;
  let draft=saved;
  let revision=record.revision;
  let timer;
  let running;

  async function saveChanges() {
    while (saved!==draft) {
      const next=draft;
      onStatus('保存中…');
      try {
        const updated=await savePlan(record.id,revision,next);
        revision=updated.revision;
        saved=next;
      } catch (error) {
        onStatus(error.code==='plan_conflict'?'文件已被更新':'保存失败 · 点击重试');
        throw error;
      }
    }
    onStatus('已写入文件');
  }

  function flush() {
    clearTimeout(timer);
    if (!running) running=saveChanges().finally(()=>{running=null;});
    return running;
  }

  return {
    id:record.id,
    get dirty(){return saved!==draft;},
    stage(plan) {
      if (draft===plan) return;
      draft=plan;
      clearTimeout(timer);
      onStatus('待保存');
      timer=setTimeout(()=>{void flush().catch(()=>{});},350);
    },
    flush,
    dispose(){clearTimeout(timer);},
  };
}

export const loadInventory=()=>request('/api/v1/inventory');
export const saveInventory=(revision,value)=>request('/api/v1/inventory',{
  method:'PUT',headers:{'Content-Type':'application/json','If-Match':'"'+revision+'"'},body:JSON.stringify(value),
});
