import { fittingCount } from './qdf-fittings.js';
import React, { useEffect, useRef, useState } from 'react';
import { Copy,Download,FileBox,FilePlus2,FolderOpen,Upload,X } from 'lucide-react';
import { listPlans } from './plan-files.js';

const date=new Intl.DateTimeFormat('zh-CN',{dateStyle:'short',timeStyle:'short'});

export function PlanLibrary({ current, plan, busy, error, onClose, onOpen, onNew, onDuplicate, onImport, onExport, onExportPdf, qdfPreview, onCancelQdf, onConfirmQdf }) {
  const [files,setFiles]=useState(null);
  const [loadError,setLoadError]=useState('');
  const dialog=useRef(null);

  function refresh(signal) {
    setLoadError('');
    listPlans().then((data)=>{
      if (!signal?.aborted) setFiles(data);
    }).catch(()=>{
      if (!signal?.aborted) setLoadError('暂时无法读取方案库。');
    });
  }

  useEffect(()=>{
    dialog.current.showModal();
    const controller=new AbortController();
    refresh(controller.signal);
    return ()=>controller.abort();
  },[]);

  return <dialog ref={dialog} className="plan-library" aria-labelledby="plan-library-title"
    onCancel={(event)=>{event.preventDefault(); if (!busy) onClose();}}>
    <header className="plan-library-header">
      <div><h2 id="plan-library-title"><FolderOpen aria-hidden="true" />方案库</h2><p>本机 plans 文件夹</p></div>
      <button type="button" className="button plain" aria-label="关闭方案库" disabled={busy} onClick={onClose}><X /></button>
    </header>
    <div className="plan-library-tools">
      <button type="button" className="button primary" disabled={busy} onClick={onNew}><FilePlus2 />新建空白</button>
      <button type="button" className="button" disabled={busy} onClick={onDuplicate}><Copy />另存副本</button>
      <button type="button" className="button" disabled={busy} onClick={onImport}><Upload />导入 JSON / QDF</button>
      <button type="button" className="button" disabled={busy} onClick={onExport}><Download />导出当前方案</button>
      <button type="button" className="button" disabled={busy || (!plan.items.length && !plan.fittings?.length)} onClick={onExportPdf}><Download />导出多视角 PDF</button>
    </div>
    {(error || loadError) && <p role="alert" className="plan-library-alert">{error || loadError}
      {loadError && <button type="button" className="button plain" onClick={()=>refresh()}>重试</button>}</p>}
    {qdfPreview && <section className="stock-summary qdf-preview" aria-label="QDF 转换预览">
      <h3>{qdfPreview.plan.title}</h3>
      <p>可转换 {qdfPreview.plan.items.length} 个可建模零件。</p>
      {!!qdfPreview.plan.fittings?.length && <p>另保留 {fittingCount(qdfPreview.plan.fittings)} 件配件的安装位置、方向和用量。管件、面板、轮子、矩形织物和滑梯主体显示示意形状，顶篷等配件显示安装点。</p>}
      {!!qdfPreview.inactive && <p>已排除 {qdfPreview.inactive} 条历史记录。</p>}
      {qdfPreview.warnings.map((warning,i)=><p key={i}>{warning}</p>)}
      {qdfPreview.skipped.length>0 && <p>这些记录将跳过：{qdfPreview.skipped.map(([kind,count])=>kind+' × '+count).join('、')}。</p>}
      <div className="check-actions">
        <button type="button" className="button primary" disabled={busy} onClick={onConfirmQdf}>另存为新方案</button>
        <button type="button" className="button" disabled={busy} onClick={onCancelQdf}>取消导入</button>
      </div>
    </section>}
    {files?.unreadable.length>0 && <p className="plan-library-alert">有 {files.unreadable.length} 个文件需要核查。</p>}
    <ul aria-label="已保存方案" className="plan-library-files">
      {files?.data.map((item)=>{
        const active=item.id===current;
        return <li key={item.id}>
          <button type="button" className={'plan-library-file'+(active?' active':'')} disabled={busy} onClick={()=>onOpen(item.id)}>
            <FileBox size={22} aria-hidden="true" />
            <span><strong>{active?plan.title:item.title}</strong>
              <small>{active?plan.items.length+fittingCount(plan.fittings):item.partCount} 个零件 · {date.format(new Date(item.updatedAt))}</small></span>
            <b>{active?'当前方案':'打开'}</b>
          </button>
        </li>;
      })}
      {!files && !loadError && <li className="plan-library-empty">正在读取方案…</li>}
      {files?.data.length===0 && <li className="plan-library-empty">还没有保存的方案。</li>}
    </ul>
  </dialog>;
}
