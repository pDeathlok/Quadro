import { fittingKey, roundTextileFolds } from './qdf-fittings.js';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  Box, Check, ChevronDown, ChevronUp, Crosshair, FilePlus2, Hand, List,
  Maximize, MousePointer2, Move3D, Package2, Pencil, Plus, Redo2, Save, Trash2, Undo2, X,
} from 'lucide-react';
import {
  angleMount, colors, common, emptyPlan, jointsFor, makePart, maxPlanRecords, mountBaseError, orientations, parts,
  checkImportedFittings, panelAxes, partPoints, placementError, replaceTube, tubeDirection, updateTube, usageFor, validatePlan,
} from './model.js';
import { Viewport } from './viewport.js';
import { KitManager } from './kit-manager.jsx';
import { InventoryAccessory } from './inventory-icons.jsx';
import { ChooseInventory } from './shared-inventory.jsx';
import { PlanLibrary } from './plan-library.jsx';
import { createPlan, fileAutosave, lastActivePlan, listPlans, loadPlan, loadInventory, saveInventory, rememberPlan } from './plan-files.js';
import { inventoryPartName, readKitInventory, shortageFor, summarizeInventory } from './kit-inventory.js';
import { inventoryNames } from './kit-catalog.js';
import { previewQdf } from './qdf-import.js';
import './style.css';

const tabs = [['all','全部'],['tube','管件'],['joint','接头'],['panel','面板']];
const views = [['top','上','俯视图'],['front','前','正视图'],['right','右','右视图']];
const axisLabels = {X:'X →','-X':'X ←',Y:'Y ↑','-Y':'Y ↓',Z:'Z 前','-Z':'Z 后'};
const planeLabels = {XZ:'水平 · X 长边',ZX:'水平 · Z 长边',XY:'正面 · X 长边',YX:'正面 · Y 长边',ZY:'侧面 · Z 长边',YZ:'侧面 · Y 长边'};
const buildColors = ['green','blue','yellow','red'];
const quickColors = [...buildColors,'graphite','white'];

function newPartColor(type) {
  const part=parts[type];
  if (part.external || !['tube','panel'].includes(part.group)) return part.color;
  return buildColors[Math.floor(Math.random()*buildColors.length)];
}
const pad = (value) => String(value).padStart(2,'0');
const installHeight = (piece) => Math.round(Math.min(...partPoints(piece).map((p)=>p[1]))*100)/100;
const formatPoint = (p) => p.map((value)=>Number(value.toFixed(2))).join(', ');

function downloadFile(name,content,type) {
  const link=document.createElement('a');
  const url=URL.createObjectURL(new Blob([content],{type}));
  link.href=url;
  link.download=name.replace(/[\\/:*?"<>|]/g,'-');
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function exportParts(title,rows) {
  const csv=(value)=>'"'+String(value??'').replaceAll('"','""')+'"';
  const lines=[['零件','用量','已知库存','缺件'],...rows.map(row=>[row.name,row.used,row.total,row.short??'待核对'])];
  downloadFile(title+'-物料清单.csv','\uFEFF'+lines.map(line=>line.map(csv).join(',')).join('\r\n'),'text/csv;charset=utf-8');
}

const historyFor=(record)=>({id:record.id,past:[],now:record.plan,future:[]});

function history(state, action) {
  if (action.type==='load') return historyFor(action.record);
  const {id,past,now,future} = state;
  if (action.type === 'undo') return past.length
    ? {id,past:past.slice(0,-1),now:past.at(-1),future:[now,...future]} : state;
  if (action.type === 'redo') return future.length
    ? {id,past:[...past,now],now:future[0],future:future.slice(1)} : state;
  return action.plan === now ? state : {id,past:[...past.slice(-79),now],now:action.plan,future:[]};
}

function IconButton({ icon: Icon, label, children, className='', ...props }) {
  return <button type="button" className={'button '+className} title={label} aria-label={label} {...props}>
    <Icon aria-hidden="true" />{children && <span>{children}</span>}
  </button>;
}

function Header({ plan, saveStatus, onTitle, onUndo, onRedo, canUndo, canRedo, onLibrary, onSave, busy }) {
  const [editing,setEditing] = useState(false);
  return <header className="topbar">
    <div className="brand"><Box size={39} strokeWidth={2.25} /><strong>QUADRO 搭建工坊</strong></div>
    <div className="divider title-divider" aria-hidden="true"></div>
    <div className="document">
      {editing ? <form className="rename" onSubmit={(event)=> {
        event.preventDefault();
        onTitle(event.currentTarget.elements.title.value);
        setEditing(false);
      }}><input name="title" aria-label="方案名称" maxLength={48} defaultValue={plan.title} autoFocus
        onFocus={(event)=>event.target.select()} onKeyDown={(event)=>{if(event.key==='Escape') setEditing(false);}}
        onBlur={(event)=>{onTitle(event.target.value); setEditing(false);}} /></form>
        : <button type="button" className="title-button" title="切换方案" aria-label={plan.title+'，切换方案'} disabled={busy} onClick={onLibrary}>
          <span>{plan.title}</span><ChevronDown size={16} />
        </button>}
      {!editing && <IconButton icon={Pencil} label="重命名方案" className="plain" disabled={busy} onClick={()=>setEditing(true)} />}
      <span role="status" className={'save-status'+(/失败|更新/.test(saveStatus)?' failed':'')}>{saveStatus}</span>
    </div>
    <div className="header-actions">
      <IconButton icon={Save} label="保存方案" title="保存方案（Ctrl+S / ⌘S）" aria-keyshortcuts="Control+S Meta+S" onClick={onSave} disabled={busy || saveStatus==='保存中…'}>保存</IconButton>
      <IconButton icon={Undo2} label="撤销" onClick={onUndo} disabled={busy||!canUndo} />
      <IconButton icon={Redo2} label="重做" onClick={onRedo} disabled={busy||!canRedo} />

    </div>
  </header>;
}

function Thumbnail({ type, thumbnails }) {
  return thumbnails[type]
    ? <img src={thumbnails[type]} alt="" draggable="false" />
    : <span className={'part-fallback '+parts[type].group} style={{'--part-color':colors[parts[type].color][1]}} aria-hidden="true"></span>;
}

function balanceLabel(stock,type,used) {
  if (parts[type].external) return '自有配件';
  const known=stock.total[type]??0;
  if (stock.incomplete || (!stock.boxCount && !Object.hasOwn(stock.total,type))) {
    return known>used?'至少可用 '+(known-used)+' 件':'数量待核对';
  }
  return known>=used?'可用 '+(known-used)+' 件':'缺 '+(used-known)+' 件';
}

function Catalog({ stock, counts, thumbnails, active, onPick, onNew, visible, onClose }) {
  const [tab,setTab] = useState('all');
  const [expanded,setExpanded] = useState(false);
  const listed = tab === 'all' ? (expanded ? Object.keys(parts) : common)
    : Object.keys(parts).filter((key)=>parts[key].group===tab);
  return <aside className={'side catalog'+(visible?' mobile-open':'')} aria-label="零件库">
    <div className="pane-head"><h2><Box />零件库</h2><IconButton icon={X} label="关闭零件库" className="mobile-only" onClick={onClose} /></div>
    <div className="segmented" aria-label="零件分类">
      {tabs.map(([key,name])=><button key={key} type="button" className={tab===key?'active':''}
        aria-pressed={tab===key} onClick={()=>setTab(key)}>{name}</button>)}
    </div>
    <div className="side-scroll">
      <h3>{tab==='all' ? (expanded?'所有零件':'常用零件') : tabs.find(([key])=>key===tab)[1]}</h3>
      <div className="catalog-grid">
        {listed.map((type)=><button type="button" className={'part-card'+(active===type?' chosen':'')} key={type}
          aria-pressed={active===type} onClick={()=>onPick(type)}>
          <Thumbnail type={type} thumbnails={thumbnails} /><span>{parts[type].name}</span>
          <small>{balanceLabel(stock,type,counts[type]??0)}</small>
        </button>)}
      </div>
      {tab==='all' && <IconButton icon={expanded?ChevronUp:ChevronDown} label={expanded?'收起零件':'更多零件'}
        className="more" onClick={()=>setExpanded(!expanded)}>{expanded?'收起':'更多零件'}</IconButton>}
    </div>
    <div className="catalog-footer"><IconButton icon={FilePlus2} label="新建空白方案" className="outline-green"
      onClick={onNew}>新建空白方案</IconButton></div>
  </aside>;
}

function InventoryInput({ type, value, onSave }) {
  const [draft,setDraft] = useState(value ?? '');
  useEffect(()=>setDraft(value ?? ''),[value]);
  function save() {
    const n = draft === '' ? null : Math.min(9999,Math.max(0,Math.trunc(Number(draft))));
    if (n === null || Number.isFinite(n)) onSave(type,n);
    setDraft(n ?? '');
  }
  return <input type="number" min="0" max="9999" inputMode="numeric" value={draft}
    aria-label={inventoryPartName(type)+'散件数量'} placeholder="—" onChange={(event)=>setDraft(event.target.value)}
    onBlur={save} onKeyDown={(event)=>{if(event.key==='Enter') event.currentTarget.blur();}} />;
}

function Swatches({value,onChange}) {
  return <div className="swatches" aria-label="零件颜色">{quickColors.map((key)=>
    <button key={key} type="button" style={{'--swatch':colors[key][1]}}
      aria-pressed={value===key} title={colors[key][0]} aria-label={colors[key][0]}
      onClick={()=>onChange(key)}>{value===key && <Check size={13} />}</button>)}</div>;
}

function Orientation({ type, value, onChange }) {
  const kind=parts[type].group;
  const groups=new Map();
  for (const option of orientations(type)) {
    if (type==='wedge45' && !option.startsWith('mount:') && option!==value) continue;
    const diag=kind==='tube' ? !Object.hasOwn(axisLabels,tubeDirection(option))
      : kind==='panel' ? option.includes('/') : option.split(',').some((key)=>!Object.hasOwn(axisLabels,key));
    const group=option.startsWith('mount:')?'带偏移的 45° 斜接件':option.startsWith('shop-roof:')?'旧版屋顶试配':diag?'45° 斜放':'直向';
    const label=kind==='tube' ? axisLabels[option]??tubeDirection(option) : kind==='panel' ? planeLabels[option]??panelAxes(option).join(' / ') : option.replace(/^mount:/,'').replaceAll(',',' / ');
    if (!groups.has(group)) groups.set(group,[]);
    groups.get(group).push([option,label]);
  }
  return <select value={value} aria-label="零件方向" onChange={(event)=>onChange(event.target.value)}>
    {[...groups].map(([label,options])=><optgroup key={label} label={label}>
      {options.map(([option,display])=><option key={option} value={option}>{display}</option>)}
    </optgroup>)}
  </select>;
}

function PositionFields({ defaultPosition, onSave, action, onCancel }) {
  return <form className="coords" onSubmit={(event)=>{
    event.preventDefault();
    const f=new FormData(event.currentTarget);
    onSave(['X','Y','Z'].map((axis)=>Number(f.get(axis))));
  }}>
    <div className="coords-fields">{['X','Y','Z'].map((axis,i)=><label key={axis}>
      {axis}<input name={axis} type="number" required min={axis==='Y'?0:-5000} max={5000} step="any" defaultValue={Number(defaultPosition[i].toFixed(4))} />
    </label>)}</div>
    <button type="submit" className="button primary">{action}</button>
    {onCancel && <button type="button" className="button" onClick={onCancel}>取消</button>}
  </form>;
}

function AngleMountTools({ mount, onAttach }) {
  const [type,setType]=useState('t35');
  const [adjustment,setAdjustment]=useState('0');
  return <div className="precision">
    <p>斜管插口 ({formatPoint(mount.socket)}) cm</p>
    <div className="check-actions">
      <select aria-label="斜管长度" value={type} onChange={event=>setType(event.target.value)}>
        {['t10','t15','t20','t25','t35','t52','t75'].map(key=><option key={key} value={key}>{parts[key].length} cm</option>)}
      </select>
      <label>模型补偿（cm）<input type="number" step="any" value={adjustment} onChange={e=>setAdjustment(e.target.value)} /></label>
      <button type="button" className="button" onClick={()=>onAttach(type,Number(adjustment))}>接入斜管</button>
    </div>
  </div>;
}

function Inspector({ selected, actions }) {
  if (!selected) return null;
  const mount=angleMount(selected);
  const isTube=parts[selected.type].group==='tube';
  const points=isTube?partPoints(selected):null;
  return <section className="inspector">
    <div className="inspect-title"><div><span>所选零件</span><h3>{parts[selected.type].name}</h3></div>
      <IconButton icon={X} label="取消选择" className="plain" onClick={actions.clear} /></div>
    {mount && <><p>基座 ({formatPoint(selected.p)}) cm</p>
      <AngleMountTools key={selected.id} mount={mount} onAttach={actions.attachSlope} /></>}
    {points && <p>管件标称 {parts[selected.type].length} cm{selected.lengthAdjustment ? ` · 模型补偿 ${formatPoint([selected.lengthAdjustment])} cm` : ''}<br />A ({formatPoint(points[0])}) · B ({formatPoint(points[1])}) cm</p>}
    {selected.id.startsWith('auto:') ? <p>由管端方向自动匹配。移动或删除直管时会重新计算。</p> : <>
      <Swatches value={selected.color} onChange={(color)=>actions.change({color})} />
      <details className="precision"><summary>精确调整</summary>
      <label className="orientation-field">方向 <Orientation type={selected.type} value={selected.o}
        onChange={(o)=>actions.change({o})} /></label>
      <PositionFields key={selected.p.join(',')} defaultPosition={selected.p} onSave={(p)=>actions.change({p})} action="应用坐标" /></details>
      <div className="inspect-actions">
        {parts[selected.type].group==='tube' && !['Y','-Y'].includes(tubeDirection(selected.o)) && <button className="button" onClick={()=>actions.endpoint('stand',1)}>立起</button>}
        <IconButton icon={Move3D} label="移动零件" onClick={actions.move}>移动</IconButton>
        <IconButton icon={Plus} label="复制零件" onClick={actions.copy}>复制</IconButton>
        <IconButton icon={Trash2} label="删除零件" className="danger" onClick={actions.remove}>删除</IconButton>
      </div>
    </>}
  </section>;
}

function ShopLayout() {
  return <section className="shop-layout" aria-label="前铺后架布局">
    <h3>前铺后架</h3>
    <div className="shop-layout-map">
      <div className="shop-layout-back"><span>后方攀爬架</span><small>20 → 40 → 60 cm</small></div>
      <div className="shop-layout-trampoline"><span>蹦床预留</span><small>2 × 2 格</small></div>
      <div className="shop-layout-front"><span>前方小卖铺</span><small>40 cm 柜台</small></div>
    </div>
    <p>示意图中的两处活动区独立布置。请按说明书为蹦床保留侧向和上方净空。</p>
    <p>条纹门头为装饰示意。台面与平台高度按中心网格标注。</p>
  </section>;
}

function PlanPanel({ loose, showOpen, onToggleOpen, focusEnd, plan, joints, counts, thumbs, selected, actions, visible, onClose, onInventory, stock, onKits, highlight, onHighlight, assembly, onAssembly }) {
  const [tab,setTab] = useState('usage');
  const [shortOnly,setShortOnly]=useState(false);
  const [accessory,setAccessory]=useState('tubeScrew');
  const folds=useMemo(()=>roundTextileFolds(plan.fittings??[]),[plan.fittings]);
  const fittingIssues=useMemo(()=>checkImportedFittings(plan),[plan]);
  const usedRows=Object.entries(counts).map(([type,used])=>{
    const external=Boolean(parts[type]?.external);
    const short=external?0:!stock.boxCount && !Object.hasOwn(stock.total,type)?null:shortageFor(type,used,stock);
    return {type,used,external,short,name:external?parts[type].name:inventoryPartName(type),
      total:external?'自有配件':stock.total[type]??(stock.boxCount && !stock.incomplete?0:undefined)};
  }).sort((a,b)=>(b.short??0)-(a.short??0));
  const shortageCount=usedRows.filter(row=>row.short>0).length;
  const unknownCount=usedRows.filter(row=>row.short===null).length;
  const stockKeys=[...new Set([...Object.keys(inventoryNames),...Object.keys(counts),...Object.keys(stock.total),...Object.keys(plan.accessories??{})])].filter(type=>!parts[type]?.external);
  const rows=tab==='usage' ? usedRows.filter(row=>!shortOnly||row.short>0) :
    stockKeys.map(type=>({type,name:inventoryPartName(type),total:stock.total[type]??(stock.boxCount&&!stock.incomplete?0:undefined)}));
  const openEnds = joints.reduce((sum,joint)=>sum+joint.open,0);
  return <aside className={'side plan'+(visible?' mobile-open':'')} aria-label="方案清单">
    <div className="pane-head"><h2><List />方案清单</h2><IconButton icon={X} label="关闭方案清单" className="mobile-only" onClick={onClose} /></div>
    <div className="segmented" aria-label="清单类型">
      <button type="button" className={tab==='usage'?'active':''} aria-pressed={tab==='usage'} onClick={()=>setTab('usage')}>用量清单</button>
      <button type="button" className={tab==='inventory'?'active':''} aria-pressed={tab==='inventory'} onClick={()=>setTab('inventory')}>我的库存</button>
    </div>
    <div className="side-scroll">
      {tab==='usage' && fittingIssues.length>0 && <details className="stock-summary"><summary>配件安装待核（{fittingIssues.length}）</summary>
        <ul>{fittingIssues.map((issue,i)=><li key={i}>{issue}</li>)}</ul></details>}
      {tab==='usage' && <Inspector selected={selected} actions={actions} />}
      {tab==='usage' && plan.layout==='shop-climb-2x2' && <ShopLayout />}
      {tab==='usage' && <details className="stock-summary"><summary>登记附加配件用量</summary>
        {!!plan.fittings?.length && <p>QDF 配件已计入用量。这里只填额外数量。</p>}
        <form className="check-actions" onSubmit={event=>{
          event.preventDefault();
          actions.setAccessory(accessory,Number(new FormData(event.currentTarget).get('quantity')));
        }}>
          <select aria-label="附加配件" value={accessory} onChange={e=>setAccessory(e.target.value)}>
            {stockKeys.filter(key=>!parts[key]).map(key=><option key={key} value={key}>{inventoryPartName(key)}</option>)}
          </select>
          <input key={accessory+':'+(plan.accessories?.[accessory]??0)} aria-label="方案用量" name="quantity" type="number" min="0" max="9999" required defaultValue={plan.accessories?.[accessory]??0}/>
          <button className="button">应用用量</button>
        </form></details>}
      {tab==='usage' && !!usedRows.length && <section className="stock-summary" aria-label="用量核对">
        <p>{shortageCount?shortageCount+' 种零件缺货':unknownCount?'库存待核对':'已登记库存覆盖当前用量'}
          {!!shortageCount && !!unknownCount && ' · '+unknownCount+' 种待核对'}</p>
        <div className="check-actions">
          <button className="button" type="button" aria-pressed={shortOnly} onClick={()=>setShortOnly(!shortOnly)}>只看缺件</button>
          <button className="button" type="button" onClick={()=>exportParts(plan.title,usedRows)}>导出 CSV</button>
        </div>
      </section>}
      {tab==='usage' && assembly.heights.length>0 && <section className="stock-summary" aria-label="分层搭建">
        <button className="button" type="button" aria-expanded={assembly.height!==null}
          onClick={()=>onAssembly(assembly.height===null?assembly.heights[0]:null)}>分层查看</button>
        {assembly.height!==null && <label className="assembly-layer">显示至
          <select aria-label="搭建层高度" value={assembly.height} onChange={event=>onAssembly(Number(event.target.value))}>
            {assembly.heights.map(height=><option key={height} value={height}>{height} cm</option>)}
          </select>
        </label>}
      </section>}
      {tab==='inventory' && <section className="stock-summary" aria-label="套装库存">
        <IconButton icon={Package2} label="套装管理" className="primary" onClick={onKits}>套装管理</IconButton>
        <p>{stock.boxCount ? '已登记 '+stock.boxCount+' 套，按配件规格自动汇总。' : '选择已购套装，自动填入配件库存。'}</p>
        {!!stock.incomplete && <p className="stock-pending">{stock.incomplete} 个已购型号的配件表待补齐。</p>}
        <p>所有方案共用这份库存。散件只填套装以外的数量。</p>
      </section>}
      {tab==='inventory' && <div className="stock-labels" aria-hidden="true"><span>配件</span><span>已知库存</span><span>散件</span></div>}
      {tab==='usage' && !rows.length && <p className="empty-note">{shortOnly?'暂无已确认的缺件。':'选一个零件放到画布上，用量会显示在这里。'}</p>}
      <ul className={'usage-list'+(tab==='inventory'?' inventory-rows':'')}>
        {rows.map(({type,used,external,short,name,total})=>{
          const inBox=stock.fromKits[type]??0;
          return <li key={type} aria-label={tab==='inventory'?name+'库存':undefined}>
            <div className="small-thumb">{parts[type] ? <Thumbnail type={type} thumbnails={thumbs} /> : <InventoryAccessory type={type} />}</div>
            {tab==='usage' && (parts[type] || plan.fittings?.some(f=>fittingKey(f,folds)===type))
              ? <button type="button" className="part-name usage-focus" aria-pressed={highlight===type}
                  onClick={()=>onHighlight(highlight===type?null:type)}>{name}</button>
              : <span className="part-name">{name}</span>}
            {tab==='usage'
              ? <div className="usage-count"><span>×{pad(used)}</span>
                {external?<span>自有配件</span>:(short===null || short>0) && <small>{short===null?'待核对':'缺 '+short}</small>}</div>
              : <><span className="stock-total" title={'套装提供 '+inBox+' 件'}>{total ?? '—'}</span>
                  <InventoryInput type={type} value={loose[type]} onSave={onInventory} /></>}
          </li>;
        })}
      </ul>
      {tab==='usage' && <div className="plan-notes">
        {openEnds>0 && <>
          <button className="button" aria-expanded={showOpen} onClick={onToggleOpen}>{showOpen?'收起开放端':'查看开放端'} · {openEnds}</button>
          {showOpen && <ul className="open-points">{joints.filter(j=>j.open).map((j,i)=><li key={j.id}>
            <button type="button" onClick={()=>focusEnd(j.p)}>定位端点 {i+1} · 高 {j.p[1]} cm</button>
          </li>)}</ul>}
        </>}
      </div>}
    </div>
  </aside>;
}

function CanvasPanel({ host, thumbs, error, mode, onMode, fit, pickView, build, setBuild, layer, setLayer,
  manual, setManual, place, hover, nodeChoice, setNodeChoice, message, setDrawer, available, tubeSelected, continuous, setContinuous, actions, extension, onExtend, selected }) {
  return <main className={'workspace mode-'+mode} aria-label="3D 搭建视图">
    <div className="canvas-host" ref={host}></div>
    <div className="view-heading"><h2><Box />3D 搭建视图</h2>
      <p className="desktop-hint">{mode==='move'?'点击新位置，或按 Esc 取消':mode==='pan'?'拖动画布平移 · 滚轮缩放':tubeSelected?'拖端点转向 · 点端点延伸 · 拖管身移动':'拖动旋转 · 滚轮缩放 · 右键平移'}</p>
      <p className="touch-hint">{tubeSelected?'拖端点转向 · 点端点延伸 · 拖管身移动':'拖动旋转 · 双指缩放'}</p></div>
    <div className="view-cube" aria-label="选择视角">
      {views.map(([key,label,name])=><button key={key} type="button" className={'cube-'+key} aria-label={name}
        title={name} onClick={()=>pickView(key)}>{label}</button>)}
    </div>
    {error && <div className="canvas-error" role="alert">当前浏览器无法开启 3D 画布。可以用「坐标放置」继续编辑方案。</div>}
    <div className="mobile-toggles">
      <IconButton icon={Box} label="打开零件库" onClick={()=>setDrawer('catalog')}>零件库</IconButton>
      <IconButton icon={List} label="打开方案清单" onClick={()=>setDrawer('plan')}>方案清单</IconButton>
    </div>
    <div className="bottom-controls">
      {message && <div className="toast" role="status" key={message.key}>{message.text}</div>}
      {extension && <div className="build-controls"><div className="build-title"><strong>从端点 {extension.end?'B':'A'} 延伸</strong>
        <IconButton icon={X} label="取消延伸" className="plain" onClick={()=>onExtend(null)} /></div>
        <div className="extend-directions">{extension.options.map(([o,label])=><button className="button" key={o} onClick={()=>onExtend(o)}>{label}</button>)}</div></div>}
      {mode==='select' && selected && parts[selected.type].group==='panel' && <div className="panel-height" role="group" aria-label="板件高度">
        <span>拖板面平移 · 拖 ↕ 升降</span>
        <span aria-live="polite">高度 {formatPoint([selected.p[1]])} cm</span>
        <button type="button" className="button" disabled={selected.p[1]<40} onClick={()=>actions.liftPanel(-40)}>↓ 降一格</button>
        <button type="button" className="button" onClick={()=>actions.liftPanel(40)}>↑ 升一格</button>
      </div>}
      {tubeSelected && !extension && <div className="mobile-part-actions">
        <strong>{parts[selected.type].name}</strong>
        {!['Y','-Y'].includes(tubeDirection(selected.o)) && <button onClick={()=>actions.endpoint('stand',1)}>立起</button>}
        <button onClick={actions.copy}>复制</button><button onClick={actions.remove}>删除</button>
      </div>}
      {['build','move'].includes(mode) && build && <div className="build-controls">
        <div className="build-title"><div className="mini-thumb"><Thumbnail type={build.type} thumbnails={thumbs} /></div>
          <strong>{mode==='move'?'移动 · ':''}{parts[build.type].name}</strong>
          <IconButton icon={X} label="结束放置" className="plain" onClick={()=>onMode('select')} /></div>
        <div className="build-fields">
          <Orientation type={build.type} value={build.o} onChange={(o)=>setBuild({...build,o})} />
          <Swatches value={build.color} onChange={(color)=>setBuild({...build,color})} />
        </div>
        <div className="build-fields lower">
          {mode==='build' && <label><input type="checkbox" checked={continuous} onChange={e=>setContinuous(e.target.checked)} />连续添加</label>}
          <label>放置层 <select value={layer} aria-label="放置层高度" onChange={(event)=>setLayer(Number(event.target.value))}>
            {[...new Set([layer,...Array.from({length:31},(_,i)=>i*5),160,180,200])].sort((a,b)=>a-b).map((n)=><option key={n} value={n}>{n} cm</option>)}
          </select></label>
          <button type="button" className="text-button" onClick={()=>setManual(!manual)} aria-expanded={manual}><Crosshair /> 坐标放置</button>
        </div>
        {parts[build.type].group==='tube' && available && <div className="node-placement">
          {nodeChoice ? <>
            {nodeChoice.points.length>1 ? <label>候选节点
              <select aria-label="候选节点" value={nodeChoice.index}
                onChange={event=>setNodeChoice({...nodeChoice,index:Number(event.target.value)})}>
                {nodeChoice.points.map((p,index)=><option key={p.join(',')} value={index}>
                  X {formatPoint([p[0]])} · Y {formatPoint([p[1]])} · Z {formatPoint([p[2]])}
                </option>)}
              </select>
            </label> : <span>已锁定节点 · X / Y / Z {formatPoint(nodeChoice.points[0])} cm</span>}
            <div className="node-actions">
              <button type="button" className="button primary" onClick={()=>place(nodeChoice.points[nodeChoice.index])}>放到此节点</button>
              <button type="button" className="button" onClick={()=>setNodeChoice(null)}>解锁</button>
            </div>
          </> : <span>{hover?'X / Y / Z '+formatPoint(hover)+' cm · ':''}点击端点锁定，切换视角核对前后位置</span>}
        </div>}
        {(manual || !available) && <PositionFields defaultPosition={[0,layer,0]} key={layer} onSave={place} action={mode==='move'?'确认移动':'添加零件'} />}
      </div>}
      <div className="toolbar" role="toolbar" aria-label="搭建工具">
        <IconButton icon={MousePointer2} label="选择" className={mode==='select'?'active':''} aria-pressed={mode==='select'} onClick={()=>onMode('select')}>选择</IconButton>
        <IconButton icon={Box} label="搭建" className={mode==='build'||mode==='move'?'active':''}
          aria-pressed={mode==='build'||mode==='move'} onClick={()=>onMode('build')}>搭建</IconButton>
        <IconButton icon={Hand} label="移动视图" className={mode==='pan'?'active':''} aria-pressed={mode==='pan'} onClick={()=>onMode('pan')}>移动视图</IconButton>
        <div className="divider" aria-hidden="true"></div>
        <IconButton icon={Maximize} label="适应视图" onClick={fit}>适应视图</IconButton>
      </div>
    </div>
    <p className="canvas-caption">布局预览 · 实物搭建请遵循 <a href="https://apps.quadroworld.com/sites/default/files/files/2025-04/Sicherheit_2025_compressed.pdf" target="_blank" rel="noreferrer">QUADRO 安全手册</a></p>
  </main>;
}

function App({initialRecord,initialInventory}) {
  const [doc,dispatch] = useReducer(history,initialRecord,historyFor);
  const plan=doc.now;
  const [thumbs,setThumbs] = useState({});
  const [error,setError] = useState(false);
  const [saveStatus,setSaveStatus] = useState('已写入文件');
  const [showLibrary,setShowLibrary] = useState(false);
  const [libraryError,setLibraryError] = useState('');
  const [qdfPreview,setQdfPreview]=useState(null);
  const [busy,setBusy] = useState(false);
  const changing=useRef(false);
  const saver=useRef(null);
  if (!saver.current) saver.current=fileAutosave(initialRecord,setSaveStatus);
  const [selectedId,setSelectedId] = useState(null);
  const [mode,setMode] = useState('select');
  const [build,setBuild] = useState(null);
  const [hover,setHover] = useState(null);
  const [nodeChoice,setNodeChoice]=useState(null);
  const lockedNode=nodeChoice?.points[nodeChoice.index]??null;
  const [layer,setLayer] = useState(0);
  const [manual,setManual] = useState(false);
  const [drawer,setDrawer] = useState(null);
  const [showKits,setShowKits] = useState(false);
  const [message,setMessage] = useState(null);
  const file=useRef(null);
  const host=useRef(null);
  const view=useRef(null);
  const callbacks=useRef({});
  const timer=useRef();
  const joints=useMemo(()=>jointsFor(plan.items,plan.fittings),[plan.items,plan.fittings]);
  const counts=useMemo(()=>usageFor(plan.items,joints,plan.accessories,plan.fittings),[plan.items,joints,plan.accessories,plan.fittings]);
  const [shared,setShared]=useState(initialInventory);
  const [stockBusy,setStockBusy]=useState(false);
  const [stockError,setStockError]=useState('');
  const inventoryLock=useRef(false);
  const pendingInventory=useRef(null);
  const [showOpen,setShowOpen]=useState(false);
  const [highlight,setHighlight]=useState(null);
  const [assemblyHeight,setAssemblyHeight]=useState(null);
  const assemblyHeights=useMemo(()=>[...new Set([...plan.items.map(installHeight),...(plan.fittings??[]).map(f=>Math.round(f.p[1]*100)/100)])].sort((a,b)=>a-b),[plan.items,plan.fittings]);
  const visibleHeight=assemblyHeight===null?null:assemblyHeights.findLast(height=>height<=assemblyHeight)??assemblyHeights[0]??null;
  const visibleItems=useMemo(()=>visibleHeight===null?plan.items:plan.items.filter(piece=>installHeight(piece)<=visibleHeight),[plan.items,visibleHeight]);
  const visibleFittings=useMemo(()=>visibleHeight===null?plan.fittings:plan.fittings?.filter(f=>Math.round(f.p[1]*100)/100<=visibleHeight),[plan.fittings,visibleHeight]);
  const visibleJoints=useMemo(()=>visibleHeight===null?joints:
    joints.filter(piece=>Math.round(piece.p[1]*100)/100<=visibleHeight),[joints,visibleHeight]);
  const [continuous,setContinuous]=useState(false);
  const [extension,setExtension]=useState(null);
  const loose=shared.value?.inventory??{};
  const kits=shared.value?.kitInventory??readKitInventory();
  const stock=useMemo(()=>summarizeInventory(kits,loose),[kits,loose]);

  async function changeStock(value) {
    if (inventoryLock.current) return;
    inventoryLock.current=true;
    setStockBusy(true); setStockError('');
    pendingInventory.current=value;
    try {
      setShared(await saveInventory(shared.revision,value));
      pendingInventory.current=null;
    } catch (error) {
      if (error.code==='inventory_conflict') {
        pendingInventory.current=null;
        try {setShared(await loadInventory());} catch {}
      }
      setStockError(error.message);
    } finally {inventoryLock.current=false;setStockBusy(false);}
  }
  useEffect(()=>{
    let active=true;
    const refresh=async()=>{
      if (inventoryLock.current || pendingInventory.current) return;
      try {
        const latest=await loadInventory();
        if (active && !inventoryLock.current && !pendingInventory.current)
          setShared(previous=>previous.revision===latest.revision?previous:latest);
      } catch {}
    };
    window.addEventListener('focus',refresh);
    return ()=>{active=false;window.removeEventListener('focus',refresh);};
  },[shared.revision]);
  const selected=plan.items.find((item)=>item.id===selectedId) ??
    joints.find((joint)=>joint.id===selectedId && joint.type) ?? null;
  const commit=(next)=>dispatch({type:'commit',plan:next});
  const announce=useCallback((text)=>{
    setMessage({text,key:Date.now()});
    clearTimeout(timer.current);
    timer.current=setTimeout(()=>setMessage(null),3200);
  },[]);

  function goMode(next) {
    setNodeChoice(null);
    if (next==='build' || next==='move') setAssemblyHeight(null);
    if (next==='build' && mode!=='build') {
      const draft=build && mode!=='move'?build:makePart('t35',[0,0,0]);
      setBuild({...draft,color:newPartColor(draft.type)});
    }
    setExtension(null);setMode(next); setHover(null); setDrawer(null);
    if (next!=='select') setSelectedId(null);
    if (next!=='build') setManual(false);
  }

  function pick(type) {
    setNodeChoice(null);
    setAssemblyHeight(null);
    setExtension(null);setBuild(makePart(type,[0,0,0],undefined,newPartColor(type)));
    setSelectedId(null); setMode('build'); setHover(null); setDrawer(null);
  }

  const capacityError=plan.items.length+(plan.fittings?.length??0)>=maxPlanRecords
    ? '方案已达 '+maxPlanRecords+' 条零件记录上限。' : '';

  function place(p) {
    if (!build || !p) return;
    const adding=mode!=='move';
    const piece={...build,p,id:adding?makePart(build.type,p).id:build.id};
    const invalid=(adding && capacityError) || placementError(piece,plan.items) || mountBaseError(piece,plan.items);
    if (invalid) return announce(invalid);
    const items=adding?(parts[piece.type].group==='tube'?updateTube(plan.items,null,piece):[...plan.items,piece])
      : parts[piece.type].group==='tube'?replaceTube(plan.items,piece)
      : plan.items.map((item)=>item.id===piece.id?piece:item);
    commit({...plan,items});
    setNodeChoice(null);setHover(null);
    if (!plan.items.length) requestAnimationFrame(()=>view.current?.fit('iso'));
    if (!adding || !continuous) {
      setMode('select'); setSelectedId(piece.id); setManual(false); setHover(null);
    } else if (build.id!=='copy') {
      setBuild({...build,color:newPartColor(build.type)});
    }
    announce(adding ? '已添加 '+parts[piece.type].name : '已移动零件');
  }

  function editSelected(changes, item=selected) {
    if (!item || item.id.startsWith('auto:')) return;
    const updated={...item,...changes};
    if (JSON.stringify(updated)===JSON.stringify(item)) return;
    const invalid=placementError(updated,plan.items) || mountBaseError(updated,plan.items);
    if (invalid) return announce(invalid);
    const items=parts[updated.type].group==='tube' && (changes.p || changes.o)
      ?replaceTube(plan.items,updated):plan.items.map((item)=>item.id===updated.id?updated:item);
    commit({...plan,items});
  }

  function removeSelected() {
    if (!selected || selected.id.startsWith('auto:')) return;
    commit({...plan,items:parts[selected.type].group==='tube'?updateTube(plan.items,selected,null):plan.items.filter(item=>item.id!==selected.id)});
    setSelectedId(null);
    announce('已删除零件');
  }

  function editHistory(type) {
    dispatch({type});
    goMode('select');
  }

  function rotate() {
    const piece=['build','move'].includes(mode) ? build : selected;
    if (!piece || piece.id.startsWith('auto:')) return;
    const options=orientations(piece.type).filter(o=>piece.type!=='wedge45' || o.startsWith('mount:'));
    const o=options[(options.indexOf(piece.o)+1)%options.length];
    if (mode==='select') editSelected({o});
    else setBuild({...piece,o});
  }

  function activate(record) {
    saver.current.dispose();
    saver.current=fileAutosave(record,setSaveStatus);
    rememberPlan(record.id);
    setSaveStatus('已写入文件');
    dispatch({type:'load',record});
    setBuild(null); setSelectedId(null); setHover(null); setDrawer(null); setLayer(0); setManual(false); setMode('select');
    setExtension(null);setShowOpen(false);setShowKits(false);setShowLibrary(false);
    setAssemblyHeight(null);setHighlight(null);setNodeChoice(null);
    requestAnimationFrame(()=>view.current?.fit('iso'));
  }

  function openLibrary() {
    setLibraryError('');setQdfPreview(null);
    setShowLibrary(true);
  }

  async function changeFile(action,{allowCopy=false}={}) {
    if (changing.current) return;
    changing.current=true;
    setBusy(true);
    setLibraryError('');
    try {
      try { await saver.current.flush(); }
      catch (error) { if (!allowCopy) throw error; }
      activate(await action());
    } catch (error) {
      const message=error.message||'暂时无法打开方案。';
      setLibraryError(message);
      announce(message);
    } finally {
      changing.current=false;
      setBusy(false);
    }
  }

  function newFile() {
    return changeFile(()=>createPlan(emptyPlan('未命名方案',loose,kits)));
  }

  function duplicateFile() {
    const title=plan.title.slice(0,43)+' · 副本';
    return changeFile(()=>createPlan({...plan,...shared.value,title}),{allowCopy:true});
  }

  function openFile(id) {
    if (id===doc.id) {setShowLibrary(false);return;}
    return changeFile(()=>loadPlan(id));
  }

  async function saveNow() {
    try {
      await saver.current.flush();
      announce('方案已保存');
    } catch (error) {
      announce(error.message);
    }
  }

  async function importFile(event) {
    const input=event.target, chosen=input.files?.[0];
    input.value='';
    if (!chosen) return;
    setQdfPreview(null);setLibraryError('');
    try {
      if (chosen.size>2_000_000) throw new Error('方案文件过大。');
      const contents=await chosen.text();
      if (/\.qdf$/i.test(chosen.name)) {
        setQdfPreview(previewQdf(contents,chosen.name.replace(/\.qdf$/i,'')));
        return;
      }
      let raw;
      try {raw=JSON.parse(contents);} catch {throw new Error('请选择搭建工坊的 JSON 或 QUADRO 的 QDF 文件。');}
      const imported=validatePlan(raw);
      await changeFile(()=>createPlan(imported));
    } catch (err) {
      setLibraryError(err.message);
      announce(err.message);
    }
  }

  async function exportPdf() {
    setBusy(true);
    setLibraryError('');
    try {
      const {makePlanPdf}=await import('./plan-pdf.js');
      const bytes=await makePlanPdf(plan);
      downloadFile(plan.title+'-多视角.pdf',bytes,'application/pdf');
    } catch (error) {
      setLibraryError('PDF 导出失败，请确认浏览器支持 WebGL 后重试。');
      console.error('PDF export failed',error);
    } finally {
      setBusy(false);
    }
  }

  function exportFile() {
    downloadFile(plan.title+'.quadro.json',JSON.stringify({...plan,...shared.value},null,2),'application/json');
    announce('已导出方案');
  }

  function endpoint(action,end) {
    if (!selected || parts[selected.type].group!=='tube') return;
    const points=partPoints(selected);
    if (action==='stand') {
      const pivot=points[1-end];
      const p=end?pivot:[pivot[0],pivot[1]+Math.hypot(...points[1].map((n,i)=>n-points[0][i])),pivot[2]];
      editSelected({p,o:end?'Y':'-Y'}); return;
    }
    const labels={X:'向右 +X','-X':'向左 −X',Y:'向上','-Y':'向下',Z:'向前 +Z','-Z':'向后 −Z'};
    const options=Object.entries(labels).filter(([o])=>!placementError(makePart(selected.type,points[end],o),plan.items));
    if (!options.length) return announce('这个端点没有可延伸的方向。');
    setExtension({id:selected.id,end,options});
  }
  function extend(o) {
    if (o && extension && selected?.id===extension.id) {
      const piece=makePart(selected.type,partPoints(selected)[extension.end],o,newPartColor(selected.type));
      const invalid=placementError(piece,plan.items);
      if (invalid || capacityError) return announce(invalid||capacityError);
      commit({...plan,items:updateTube(plan.items,null,piece)});
      setSelectedId(piece.id);
    }
    setExtension(null);
  }

  callbacks.current={endpoint,lockNodes:points=>setNodeChoice({points,index:0}),hover:(p)=>setHover((previous)=>previous?.join()===p?.join()?previous:p),place,select:(id)=>{
    setSelectedId(id);setExtension(null);
    if (id && matchMedia('(max-width: 740px)').matches) {
      const item=plan.items.find(part=>part.id===id);
      if (!item || !['panel','tube'].includes(parts[item.type].group)) setDrawer('plan');
    }
  },movePart:(id,changes)=>{
    const item=plan.items.find(part=>part.id===id);
    if (item) editSelected(changes,item);
  }};
  useLayoutEffect(()=>{
    if (!host.current) return;
    try {
      const viewport=new Viewport(host.current,{
        endpoint:(action,end)=>callbacks.current.endpoint(action,end),
        hover:(p)=>callbacks.current.hover(p),lockNodes:(points)=>callbacks.current.lockNodes(points),place:(p)=>callbacks.current.place(p),select:(id)=>callbacks.current.select(id),
        movePart:(id,p)=>callbacks.current.movePart(id,p),
      });
      view.current=viewport;
      setThumbs(viewport.thumbnails);
      return ()=>{viewport.dispose(); view.current=null;};
    } catch (err) {
      console.error('QUADRO 3D initialization failed',err);
      setError(true);
    }
  },[Boolean(shared.value)]);
  useLayoutEffect(()=>{
    view.current?.apply({fittings:visibleFittings,items:visibleItems,joints:visibleJoints,selected:selectedId,mode,layer,build,showOpen,lockedNode,layout:visibleHeight===null?plan.layout:null,highlight});
  },[visibleFittings,visibleItems,visibleJoints,plan.layout,visibleHeight,highlight,selectedId,mode,layer,build,showOpen,lockedNode,Boolean(shared.value)]);
  const previewPoint=lockedNode??hover;
  useLayoutEffect(()=>{
    const ghost=build && previewPoint && ['build','move'].includes(mode)
      ? {...build,p:previewPoint,id:mode==='move'?build.id:'preview'} : null;
    view.current?.ghost(ghost,Boolean(ghost && (placementError(ghost,plan.items) || mountBaseError(ghost,plan.items))),ghost?lockedNode:null);
  },[build,previewPoint,lockedNode,mode,plan.items]);
  useLayoutEffect(()=>{
    if (saver.current.id===doc.id) saver.current.stage(plan);
  },[doc.id,plan]);
  useEffect(()=>{
    const onLeave=(event)=>{
      if (!saver.current.dirty && !changing.current && !pendingInventory.current) return;
      event.preventDefault();
      event.returnValue=true;
    };
    window.addEventListener('beforeunload',onLeave);
    return ()=>{
      window.removeEventListener('beforeunload',onLeave);
      saver.current.dispose();
    };
  },[]);
  useEffect(()=>{
    const onKey=(event)=>{
      if (event.key.toLowerCase()==='s' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
        event.preventDefault();
        if (!shared.value || busy || showKits || showLibrary || changing.current || event.repeat || event.isComposing) return;
        if (event.target instanceof HTMLInputElement && event.target.closest('.rename')) {
          flushSync(()=>event.target.blur());
        }
        void saveNow();
        return;
      }
      if (showKits || showLibrary || changing.current) return;
      if (event.target instanceof HTMLElement && (event.target.matches('input,select,textarea') || event.target.isContentEditable)) return;
      const key=event.key.toLowerCase();
      if ((event.metaKey||event.ctrlKey) && (key==='z'||key==='y')) {
        event.preventDefault(); editHistory(key==='y'||event.shiftKey?'redo':'undo'); return;
      }
      if (event.metaKey||event.ctrlKey||event.altKey) return;
      if (key==='escape' && !view.current?.cancelPartDrag()) {goMode('select'); setSelectedId(null);}
      if (key==='delete'||key==='backspace') {event.preventDefault(); removeSelected();}
      if (key==='r') rotate();
      if (key==='f') view.current?.fit();
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  });
  useEffect(()=>()=>clearTimeout(timer.current),[]);

  const actions={
    setAccessory:(key,n)=>{
      if ((plan.accessories?.[key]??0)===n) return;
      const accessories={...plan.accessories,[key]:n};
      if (!n) delete accessories[key];
      commit({...plan,accessories});
    },
    endpoint,clear:()=>{setSelectedId(null);setExtension(null);},change:editSelected,remove:removeSelected,
    liftPanel:(delta)=>{
      const [x,y,z]=selected.p;
      setAssemblyHeight(null);
      editSelected({p:[x,y+delta,z]});
    },
    attachSlope:(type,adjustment)=>{
      const mount=selected && angleMount(selected);
      if (!mount) return;
      const piece=makePart(type,mount.socket,mount.slope,newPartColor(type));
      if (adjustment) piece.lengthAdjustment=adjustment;
      const invalid=placementError(piece,plan.items);
      if (invalid || capacityError) return announce(invalid||capacityError);
      setAssemblyHeight(null);
      commit({...plan,items:updateTube(plan.items,null,piece)});
      setSelectedId(piece.id);
    },
    move:()=>{setAssemblyHeight(null);setBuild(selected);setMode('move');setHover(null);setDrawer(null);},
    copy:()=>{setAssemblyHeight(null);setBuild({...selected,id:'copy'});setMode('build');setHover(null);setDrawer(null);setSelectedId(null);},
  };

  const stockAlert=stockError && <div role="alert" className="stock-error">{stockError}
    {pendingInventory.current && <button className="button" onClick={()=>changeStock(pendingInventory.current)}>重试保存库存</button>}</div>;
  if (!shared.value) return <>{stockAlert}<ChooseInventory unreadable={shared.unreadable} options={shared.options} busy={stockBusy} onChoose={changeStock} /></>;
  return <div className="app">{!showKits && stockAlert}
    <Header plan={plan} saveStatus={saveStatus}
      onTitle={(name)=>{const title=name.trim()||'未命名方案'; if(title!==plan.title) commit({...plan,title});}}
      onUndo={()=>editHistory('undo')} onRedo={()=>editHistory('redo')} canUndo={!!doc.past.length} canRedo={!!doc.future.length}
      onLibrary={openLibrary} onSave={saveNow} busy={busy} />
    <input type="file" ref={file} accept=".json,.qdf,application/json" onChange={importFile} hidden />
    <div className="editor" inert={busy||stockBusy}>
      <Catalog stock={stock} counts={counts} thumbnails={thumbs} active={['build','move'].includes(mode)?build?.type:null} onPick={pick}
        onNew={newFile}
        visible={drawer==='catalog'} onClose={()=>setDrawer(null)} />
      <CanvasPanel continuous={continuous} setContinuous={setContinuous} actions={actions} extension={extension?.id===selected?.id?extension:null} onExtend={extend} selected={selected} host={host} thumbs={thumbs} error={error} available={!error} mode={mode} onMode={goMode}
        fit={()=>view.current?.fit('iso')} pickView={(pose)=>view.current?.fit(pose)}
        build={build} setBuild={setBuild} layer={layer} setLayer={setLayer} place={place}
        manual={manual} setManual={setManual} hover={hover} nodeChoice={nodeChoice} setNodeChoice={setNodeChoice} message={message} setDrawer={setDrawer}  tubeSelected={mode==='select' && selected && parts[selected.type].group==='tube'}/>
      <PlanPanel highlight={highlight} onHighlight={setHighlight}
        assembly={{heights:assemblyHeights,height:visibleHeight}} onAssembly={height=>{
          goMode('select');setSelectedId(null);setAssemblyHeight(height);
          if (matchMedia('(max-width: 740px)').matches && height!==null) setDrawer('plan');
        }} loose={loose} showOpen={showOpen} onToggleOpen={()=>setShowOpen(!showOpen)}
        focusEnd={p=>{view.current?.focusPoint(p);setDrawer(null);}} plan={plan} joints={joints} counts={counts} thumbs={thumbs} selected={selected}
        actions={actions} visible={drawer==='plan'} onClose={()=>setDrawer(null)} stock={stock} onKits={()=>setShowKits(true)}
        onInventory={(type,n)=>{
          if ((loose[type]??null)===n) return;
          const next={...loose};
          if(n===null) delete next[type]; else next[type]=n;
          void changeStock({inventory:next,kitInventory:kits});
        }} />
      {drawer && <button type="button" className="mobile-scrim" aria-label="关闭侧栏" onClick={()=>setDrawer(null)} />}
    </div>
    {showLibrary && <PlanLibrary onExportPdf={exportPdf} onExport={exportFile} current={doc.id} plan={plan} busy={busy} error={libraryError}
      onOpen={openFile} onNew={newFile} onDuplicate={duplicateFile} onImport={()=>file.current.click()}
      qdfPreview={qdfPreview} onCancelQdf={()=>setQdfPreview(null)}
      onConfirmQdf={()=>changeFile(()=>createPlan(qdfPreview.plan))}
      onClose={()=>setShowLibrary(false)} />}
    {showKits && <KitManager busy={stockBusy} alert={stockAlert} state={kits} summary={stock} onClose={()=>setShowKits(false)}
      onChange={kitInventory=>changeStock({inventory:loose,kitInventory})} />}
  </div>;
}

function Workshop() {
  const [record,setRecord]=useState(null);
  const [failure,setFailure]=useState('');

  async function start() {
    setFailure('');
    try {
      const {data}=await listPlans();
      const id=lastActivePlan();
      const row=data.find((item)=>item.id===id) ?? data.find((item)=>item.id==='front-shop') ?? data[0];
      const opened=row ? await loadPlan(row.id) : await createPlan(emptyPlan('未命名方案'));
      rememberPlan(opened.id);
      setRecord({opened,inventory:await loadInventory()});
    } catch {
      setFailure('暂时无法读取方案库，请确认工坊后端正在运行。');
    }
  }

  useEffect(()=>{void start();},[]);
  if (record) return <App initialRecord={record.opened} initialInventory={record.inventory} />;
  return <main className="workshop-loading">
    <h1>QUADRO 搭建工坊</h1><p role={failure?'alert':'status'}>{failure || '正在打开方案库…'}</p>
    {failure && <button type="button" className="button primary" onClick={start}>重新连接</button>}
  </main>;
}

createRoot(document.getElementById('root')).render(<Workshop />);
