import React, { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, Box, ExternalLink, Minus, Package2, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { inventoryNames } from './kit-catalog.js';
import { MAX_KITS, customPartKey, inventoryPartName } from './kit-inventory.js';

const filters = [['all','全部'],['owned','已购'],['build','搭建'],['extension','扩展'],['bundle','组合'],['custom','自定义']];
const sum = (values) => values.reduce((a,b)=>a+b,0);
const cleanText = (text) => text.trim().toLowerCase();
const quantityOf = (state,id) => state.quantities[id] ?? 0;

function SmallButton({label, icon:Icon, children, className='', ...props}) {
  return <button type="button" className={'button '+className} aria-label={label} title={label} {...props}>
    {Icon && <Icon aria-hidden="true" />}{children}
  </button>;
}

function PurchaseQuantity({ kit, quantity, onQuantity }) {
  return <div className="kit-purchase">
    <label htmlFor="kit-quantity">已购套数</label>
    <SmallButton label="减少一套" icon={Minus} onClick={()=>onQuantity(kit.id,quantity-1)} disabled={!quantity} />
    <form key={kit.id+':'+quantity} onSubmit={(event)=>{
      event.preventDefault();
      onQuantity(kit.id,Number(new FormData(event.currentTarget).get('quantity')));
    }}>
      <input id="kit-quantity" name="quantity" type="number" inputMode="numeric" min="0" max={MAX_KITS} step="1"
        defaultValue={quantity} aria-label="已购套数" required />
      <button className="button" type="submit">更新</button>
    </form>
    <SmallButton label="增加一套" icon={Plus} onClick={()=>onQuantity(kit.id,quantity+1)} disabled={quantity>=MAX_KITS} />
  </div>;
}

function KitDetail({ kit, state, onQuantity, onEdit, onRestore, onDelete }) {
  const quantity=quantityOf(state,kit.id);
  const entries=Object.entries(kit.contents).filter(([,n])=>n>0);
  const overridden=Object.hasOwn(state.overrides,kit.id);
  return <>
    <div className="kit-detail-title">
      <div><h3>{kit.name}</h3><p>{[kit.variant,kit.sku].filter(Boolean).join(' · ') || '自定义套装'}</p></div>
      <SmallButton label="编辑配件表" icon={Pencil} onClick={onEdit}>{entries.length?'编辑':'录入配件'}</SmallButton>
    </div>
    <PurchaseQuantity kit={kit} quantity={quantity} onQuantity={onQuantity} />
    <div className="kit-source">
      <span className={kit.complete?'kit-status good':'kit-status pending'}>{!kit.complete?'待补齐':overridden||kit.category==='custom'?'已录入':'已核对'}</span>
      {kit.source && <a href={kit.source} target="_blank" rel="noreferrer">{overridden?'查看官方原表':'配件来源'}<ExternalLink size={13} /></a>}
      {overridden && <SmallButton label="恢复官方配件表" icon={RotateCcw} className="plain" onClick={onRestore}>恢复原表</SmallButton>}
    </div>
    {!kit.complete && <p className="kit-notice">配件表未填齐。已录入的项目会计入库存，缺件提示会等你核对后再计算。</p>}
    {kit.note && <p className="kit-note">{kit.note}</p>}
    <table className="kit-bom">
      <caption>配件清单</caption>
      <thead><tr><th scope="col">配件</th><th scope="col">每套</th><th scope="col">已购合计</th></tr></thead>
      <tbody>{entries.map(([key,n])=><tr key={key}><th scope="row">{inventoryPartName(key)}</th><td>{n}</td><td>{n*quantity}</td></tr>)}
      {!entries.length && <tr><td colSpan="3">这套配件表还未录入。</td></tr>}</tbody>
      {!!entries.length && <tfoot><tr><th scope="row">{kit.complete?'合计':'已列配件合计'}</th>
        <td>{sum(entries.map(([,n])=>n))}</td><td>{sum(entries.map(([,n])=>n))*quantity}</td></tr></tfoot>}
    </table>
    {kit.category==='custom' && <div className="kit-delete">
      <SmallButton label="删除自定义套装" icon={Trash2} className="danger" onClick={onDelete}>删除自定义套装</SmallButton>
    </div>}
  </>;
}

function KitEditor({kit,onSave,onCancel}) {
  const [name,setName]=useState(kit.name);
  const [sku,setSku]=useState(kit.sku);
  const [draft,setDraft]=useState({...kit.contents});
  const [complete,setComplete]=useState(kit.complete);
  const [newPart,setNewPart]=useState('');
  const [other,setOther]=useState('');
  const isCustom=kit.category==='custom';
  const nextKey=newPart==='other' ? customPartKey(other) : newPart;

  function save(event) {
    event.preventDefault();
    const contents=Object.fromEntries(Object.entries(draft).filter(([,number])=>number>0));
    if (isCustom && !name.trim()) return;
    onSave({...kit,name:name.trim(),sku:sku.trim(),contents,complete:complete && Object.keys(contents).length>0});
  }

  function addPart() {
    if (!nextKey || Object.hasOwn(draft,nextKey)) return;
    setDraft({...draft,[nextKey]:1}); setNewPart(''); setOther('');
  }

  return <form className="kit-edit" onSubmit={save}>
    <h3>{kit.name ? '编辑 '+kit.name : '新增自定义套装'}</h3>
    {isCustom && <div className="kit-name-fields">
      <label>套装名称<input value={name} onChange={(event)=>setName(event.target.value)} required maxLength={80} /></label>
      <label>货号（选填）<input value={sku} onChange={(event)=>setSku(event.target.value)} maxLength={40} /></label>
    </div>}
    <div className="bom-edit-rows">
      {Object.entries(draft).map(([key,n])=><div key={key} className="bom-edit-row">
        <label>{inventoryPartName(key)}<input type="number" required min="0" max="9999" step="1" inputMode="numeric"
          aria-label={inventoryPartName(key)+'每套数量'} value={n} onChange={(event)=>setDraft({...draft,[key]:event.target.value})} /></label>
        <SmallButton icon={X} className="plain" label={'移除 '+inventoryPartName(key)} onClick={()=>{
          const next={...draft};delete next[key];setDraft(next);
        }} />
      </div>)}
    </div>
    <div className="bom-add">
      <select value={newPart} onChange={(event)=>setNewPart(event.target.value)} aria-label="选择要添加的配件">
        <option value="">选择配件…</option>
        {Object.entries(inventoryNames).filter(([key])=>!Object.hasOwn(draft,key))
          .map(([key,name])=><option value={key} key={key}>{name}</option>)}
        <option value="other">自定义配件名称…</option>
      </select>
      {newPart==='other' && <input value={other} onChange={(event)=>setOther(event.target.value)}
        maxLength={60} placeholder="例如 地垫" aria-label="自定义配件名称" />}
      <SmallButton icon={Plus} label="添加配件" onClick={addPart} disabled={!nextKey||Object.hasOwn(draft,nextKey)}>添加配件</SmallButton>
    </div>
    <label className="kit-complete"><input type="checkbox" checked={complete} onChange={(event)=>setComplete(event.target.checked)} /> 配件表已填齐</label>
    <div className="kit-edit-actions">
      <button type="submit" className="button primary">保存配件表</button>
      <SmallButton label="取消编辑" onClick={onCancel}>取消</SmallButton>
    </div>
  </form>;
}

export function KitManager({ busy, alert, state, summary, onChange, onClose }) {
  const dialog=useRef(null);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState('all');
  const [id,setId]=useState(Object.keys(state.quantities)[0] ?? 'pyramid');
  const [draft,setDraft]=useState(null);
  const [showDetail,setShowDetail]=useState(false);
  const kit=summary.records[id];
  const matching=Object.values(summary.records).filter((record)=>{
    if (filter==='owned' && !quantityOf(state,record.id)) return false;
    if (!['all','owned'].includes(filter) && filter!==record.category) return false;
    const needle=cleanText(search);
    return !needle || cleanText([record.name,record.variant,record.sku].join(' ')).includes(needle);
  });

  useLayoutEffect(()=>{dialog.current.showModal();},[]);

  function onQuantity(id,value) {
    if (!Number.isInteger(value)||value<0||value>MAX_KITS||quantityOf(state,id)===value) return;
    const quantities={...state.quantities};
    if (value) quantities[id]=value; else delete quantities[id];
    onChange({...state,quantities});
  }

  function saveKit(record) {
    const contents=Object.fromEntries(Object.entries(record.contents).map(([key,n])=>[key,Number(n)]));
    const update={contents,complete:record.complete};
    if (record.category==='custom') {
      onChange({...state,custom:{...state.custom,[record.id]:{...record,...update}}});
      setId(record.id);setSearch('');
      if (filter!=='all') setFilter('custom');
    } else onChange({...state,overrides:{...state.overrides,[record.id]:update}});
    setDraft(null);
  }

  function deleteKit() {
    const custom={...state.custom};delete custom[id];
    const quantities={...state.quantities};delete quantities[id];
    onChange({...state,custom,quantities});
    setId('pyramid');setShowDetail(false);
  }

  function restoreKit() {
    const overrides={...state.overrides};delete overrides[id];
    onChange({...state,overrides});
  }

  function createKit() {
    const token=globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36);
    setDraft({id:'custom:'+token,category:'custom',name:'',sku:'',contents:{},complete:false});
    setShowDetail(true);
  }

  return <dialog ref={dialog} className="kit-dialog" aria-labelledby="kit-dialog-title"
    onCancel={(event)=>{event.preventDefault(); if(draft) setDraft(null); else onClose();}}>
    <header className="kit-header">
      <div><h2 id="kit-dialog-title"><Package2 /> 套装管理</h2><p>{summary.boxCount?('已登记 '+summary.boxCount+' 套 · '+sum(Object.values(summary.fromKits))+' 件已列配件'):'搜索型号，登记你已购买的套数。'}</p></div>
      <SmallButton icon={X} label="关闭套装管理" className="plain" onClick={onClose} />
    </header>
    {alert}
    <div inert={busy} className={'kit-layout'+(showDetail?' mobile-kit-detail':'')}>
      <nav className="kit-nav" aria-label="套装列表">
        <div className="kit-toolbar">
          <label className="kit-search"><Search size={16} /><input type="search" value={search}
            onChange={(event)=>setSearch(event.target.value)} placeholder="搜索套装名或货号" aria-label="搜索套装名或货号" /></label>
          <SmallButton label="新增自定义套装" icon={Plus} onClick={createKit}>新增</SmallButton>
        </div>
        <div className="kit-filters">{filters.map(([key,name])=><button key={key} type="button" onClick={()=>setFilter(key)}
          className={key===filter?'active':''} aria-pressed={key===filter}>{name}</button>)}</div>
        <ul className="kit-list">
          {matching.map((record)=><li key={record.id}><button type="button" className={id===record.id&&!draft?'active':''}
            aria-pressed={id===record.id&&!draft} onClick={()=>{setId(record.id);setDraft(null);setShowDetail(true);}}>
            <Box size={17} /><span><strong>{record.name}</strong><small>{[record.variant,record.sku].filter(Boolean).join(' · ')}</small></span>
            {!!quantityOf(state,record.id) && <b>{quantityOf(state,record.id)} 套</b>}
          </button></li>)}
          {!matching.length && <li className="kit-empty">没有匹配的套装。</li>}
        </ul>
      </nav>
      <section className="kit-detail" key={draft?.id ?? id ?? 'none'} aria-label="套装明细">
        <SmallButton label="返回套装列表" icon={ArrowLeft} className="kit-back" onClick={()=>{setDraft(null);setShowDetail(false);}}>套装列表</SmallButton>
        {draft ? <KitEditor kit={draft} onSave={saveKit} onCancel={()=>setDraft(null)} />
          : kit && <KitDetail kit={kit} state={state} onQuantity={onQuantity} onEdit={()=>setDraft(kit)}
            onRestore={restoreKit} onDelete={deleteKit} />}
      </section>
    </div>
    <footer className="kit-footer"><span>组合装已含子套装，登记时请避免重复。</span>
      <a href="https://quadroworld.com/en/designs" target="_blank" rel="noreferrer">QUADRO 官方目录 <ExternalLink size={12} /></a></footer>
  </dialog>;
}
