import { fittingSpecs, fittingKey, roundTextileFolds, fittingWarnings, rotated } from './qdf-fittings.js';
import { readKitInventory, readLooseParts } from './kit-inventory.js';

import { colors, directions, opposite, orientations, panelAxes, parts, signature, tubeDirection } from './part-catalog.js';
export { colors, common, directions, orientations, panelAxes, parts, tubeDirection } from './part-catalog.js';

export const plus = (a, b, scale = 1) => a.map((n, i) => n + b[i] * scale);
export const maxPlanRecords=1500;
const epsilon=0.0001;
// QDF rounds independently computed socket positions to fractions of a millimetre.
const nodeGrid=0.001;
export const pointKey = (p) => p.map((value)=>Math.round(value/nodeGrid)*nodeGrid).join(',');
const diff=(a,b)=>a.map((n,i)=>n-b[i]);
const dot=(a,b)=>a.reduce((sum,n,i)=>sum+n*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const id = () => globalThis.crypto?.randomUUID?.() ?? 'part-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
const isPoint = (p) => Array.isArray(p) && p.length === 3 &&
  p.every((n)=>Number.isFinite(n) && Math.abs(n)<=5000+epsilon) && p[1]>=-epsilon;

export function makePart(type, p, o = orientations(type)[0], color = parts[type].color) {
  return {id:id(), type, p, o, color};
}

// Offset from the base connector to the diagonal tube start in official QDF model A0121.
export function angleMount(piece) {
  if (piece.type!=='wedge45' || !piece.o.startsWith('mount:')) return null;
  const [outward,slope]=piece.o.slice(6).split(',');
  const offset=plus(piece.p,directions[outward],20*(Math.SQRT2-1));
  const bend=directions[slope].map((n,i)=>Math.round(Math.SQRT2*n+directions[outward][i]));
  const socket=plus(offset,bend,2.5455844122716);
  return {outward,slope,socket};
}

export function partPoints(piece) {
  const part = parts[piece.type];
  const {p, o} = piece;
  if (part.group === 'joint') {
    const mount=angleMount(piece);
    return mount?[p,mount.socket]:[p];
  }
  if (part.group === 'tube') {
    const span=o.startsWith('shop-roof:') ? 20*Math.SQRT2 : part.length+5+(piece.lengthAdjustment??0);
    return [p,plus(p,directions[tubeDirection(o)],span)];
  }
  const [u,v]=panelAxes(o).map((axis)=>directions[axis]);
  const endU=plus(p,u,part.size[0]);
  return [p,endU,plus(p,v,part.size[1]),plus(endU,v,part.size[1])];
}

function tubesOverlap(piece,other) {
  const [p,q]=partPoints(piece);
  const [a,b]=partPoints(other);
  const u=directions[tubeDirection(piece.o)], v=directions[tubeDirection(other.o)];
  const d=diff(a,p), along=dot(u,v);
  if (Math.abs(along)>1-epsilon) {
    if (Math.hypot(...cross(d,u))>epsilon) return false;
    const ends=[dot(d,u),dot(diff(b,p),u)].sort((x,y)=>x-y);
    return Math.min(dot(diff(q,p),u),ends[1])-Math.max(0,ends[0])>epsilon;
  }
  // Preserve legacy orthogonal layouts, including crossings without a shared node.
  if (tubeDirection(piece.o).length<=2 && tubeDirection(other.o).length<=2) return false;
  const s=(dot(d,u)-along*dot(d,v))/(1-along*along);
  const t=along*s-dot(d,v);
  const length=dot(diff(q,p),u), otherLength=dot(diff(b,a),v);
  if (s < -epsilon || s > length+epsilon || t < -epsilon || t > otherLength+epsilon) return false;
  if (Math.hypot(...diff(plus(p,u,s),plus(a,v,t)))>epsilon) return false;
  const internal=(position,extent)=>position>epsilon && position<extent-epsilon;
  return internal(s,length)||internal(t,otherLength);
}

function panelsOverlap(piece,other) {
  const uv=panelAxes(piece.o).map((key)=>directions[key]);
  const otherUV=panelAxes(other.o).map((key)=>directions[key]);
  const normal=cross(...uv);
  if (Math.abs(dot(normal,cross(...otherUV)))<1-epsilon || Math.abs(dot(normal,diff(other.p,piece.p)))>epsilon) return false;
  const points=partPoints(piece), otherPoints=partPoints(other);
  return [...uv,...otherUV].every((axis)=>{
    const a=points.map((p)=>dot(p,axis)), b=otherPoints.map((p)=>dot(p,axis));
    return Math.min(Math.max(...a),Math.max(...b))-Math.max(Math.min(...a),Math.min(...b))>epsilon;
  });
}
const overlap = {
  tube:tubesOverlap, panel:panelsOverlap, joint:(a,b)=>Math.hypot(...diff(a.p,b.p))<epsilon,
};

function mountConflict(mountPiece,other) {
  const {outward,slope,socket}=angleMount(mountPiece);
  const same=(a,b)=>pointKey(a)===pointKey(b);
  if (parts[other.type].group==='tube') {
    const dir=tubeDirection(other.o);
    const ends=partPoints(other);
    const axis=directions[dir], length=dot(diff(ends[1],ends[0]),axis);
    for (const port of [socket,mountPiece.p]) {
      const distance=dot(diff(port,ends[0]),axis);
      if (distance>nodeGrid && distance<length-nodeGrid && same(plus(ends[0],axis,distance),port)) return true;
    }
    return ends.some((end,i)=>{
      const arm=i===0?dir:opposite(dir);
      return (same(end,socket) && arm!==slope) || (same(end,mountPiece.p) && arm===outward);
    });
  }
  if (parts[other.type].group!=='joint') return false;
  const next=angleMount(other);
  if (same(socket,other.p)) return true;
  if (next) return same(socket,next.socket) || same(mountPiece.p,next.socket)
    || (same(mountPiece.p,other.p) && outward===next.outward);
  return same(mountPiece.p,other.p) && !other.o.split(',').includes(outward);
}

export function placementError(piece, existing) {
  if (piece.lengthAdjustment!==undefined && (parts[piece.type].group!=='tube' || !Number.isFinite(piece.lengthAdjustment) ||
      parts[piece.type].length+piece.lengthAdjustment<=0 || piece.o.startsWith('shop-roof:'))) return '管长补偿无效。';
  if (!partPoints(piece).every(isPoint)) return '零件须放在地板以上及可编辑范围内。';
  const kind=parts[piece.type].group;
  const mount=angleMount(piece);
  for (const other of existing) {
    if (other.id===piece.id) continue;
    if (mount || angleMount(other)) {
      if (mount ? mountConflict(piece,other) : mountConflict(other,piece)) return '斜接件端口已占用或方向不匹配。';
    } else if (parts[other.type].group===kind && overlap[kind](piece,other)) return '该位置已有重叠零件。';
  }
  return '';
}

export function mountBaseError(piece,items) {
  const mount=angleMount(piece);
  if (!mount) return '';
  const joints=jointsFor([...items.filter(x=>x.id!==piece.id),piece]);
  const base=joints.find(j=>!angleMount(j) && pointKey(j.p)===pointKey(piece.p));
  if (!base?.type || base.open || !base.o.split(',').includes(mount.outward)) return '请选择已有接头的空接口或可匹配接头的管端。';
  return '';
}


const jointByPose=new Map();
for (const [type,part] of Object.entries(parts)) {
  if (part.group!=='joint' || type==='wedge45') continue;
  for (const pose of part.orientations) jointByPose.set(pose,type);
}

export function jointsFor(items,fittings=[]) {
  const nodes = new Map();
  const mounts=[];
  const node = (p) => {
    const key = pointKey(p);
    if (!nodes.has(key)) nodes.set(key, {p, arms:new Set(), manual:null});
    return nodes.get(key);
  };
  for (const item of items) {
    const part = parts[item.type];
    if (part.group === 'joint') {
      const mount=angleMount(item);
      if (mount) mounts.push({item,...mount});
      else node(item.p).manual = item;
    }
    if (part.group !== 'tube') continue;
    const [a,b] = partPoints(item);
    const dir=tubeDirection(item.o);
    node(a).arms.add(dir);
    node(b).arms.add(opposite(dir));
  }
  const mounted=mounts.map(({item,outward,slope,socket})=>{
    const base=node(item.p), port=node(socket);
    const arms=new Set([...base.arms,outward]);
    const supported=!base.arms.has(outward) && (base.manual
      ? [...arms].every(arm=>base.manual.o.split(',').includes(arm))
      : jointByPose.has(signature(arms)));
    if (supported) base.arms.add(outward);
    const occupied=port.arms.delete(slope);
    if (!port.arms.size && !port.manual) nodes.delete(pointKey(socket));
    if (!base.arms.size && !base.manual) nodes.delete(pointKey(item.p));
    return {...item,socket,manual:true,open:Number(!supported)+Number(!occupied)};
  });
  for (const f of fittings) if (f.kind==='connector3' && !nodes.get(pointKey(f.p))?.manual) nodes.delete(pointKey(f.p));
  return [...nodes.values()].map(({p,arms,manual}) => {
    const pose = signature(arms);
    const type = manual?.type ?? jointByPose.get(pose);
    const o = manual?.o ?? pose;
    return {id:manual?.id ?? 'auto:' + pointKey(p), p, o, type, color:manual?.color ?? 'graphite',
      manual:Boolean(manual), open:type ? [...arms].filter((arm) => !o.split(',').includes(arm)).length : arms.size};
  }).concat(mounted);
}

export function updateTube(items, previous, tube) {
  const replaced=previous
    ? (tube ? items.map(item=>item.id===previous.id?tube:item) : items.filter(item=>item.id!==previous.id))
    : [...items,tube];
  const affected=new Set([...(previous?partPoints(previous):[]),...(tube?partPoints(tube):[])].map(pointKey));
  const manualAtEnds=replaced.filter((item)=>parts[item.type].group==='joint' && !angleMount(item) && affected.has(pointKey(item.p)));
  if (!manualAtEnds.length) return replaced;

  const candidates=new Set(manualAtEnds.map((item)=>item.id));
  const derived=jointsFor(replaced.filter((item)=>!candidates.has(item.id)));
  const jointsByPoint=new Map(derived.filter(j=>!angleMount(j)).map((joint)=>[pointKey(joint.p),joint]));
  return replaced.filter((item)=>{
    if (!candidates.has(item.id)) return true;
    const node=jointsByPoint.get(pointKey(item.p));
    // A real connector may have unused arms. Keep it while every required arm fits.
    return !node || node.o.split(',').every(arm=>item.o.split(',').includes(arm));
  });
}

export function replaceTube(items,tube) {
  return updateTube(items,items.find(item=>item.id===tube.id),tube);
}

export function usageFor(items, joints, accessories={}, fittings=[]) {
  const counts = {...accessories};
  const folds=roundTextileFolds(fittings), counted=new Set();
  for (const f of fittings) {
    if (counted.has(f)) continue;
    if (folds.has(f)) counted.add(folds.get(f).partner);
    const key=fittingKey(f,folds);
    counts[key]=(counts[key]??0)+1;
  }
  for (const item of [...items.filter((item) => parts[item.type].group !== 'joint'), ...joints.filter((joint) => joint.type)]) {
    counts[item.type] = (counts[item.type] ?? 0) + 1;
  }
  return counts;
}

export function checkImportedFittings(plan) {
  if (!plan.fittings?.length) return [];
  const nodes=plan.items.filter(i=>parts[i.type].group==='joint' && i.type!=='wedge45').map(i=>i.p);
  const tubes=plan.items.filter(i=>parts[i.type].group==='tube').map(i=>{
    const [a,b]=partPoints(i);
    return {a,b,length:parts[i.type].length};
  });
  for (const f of plan.fittings) {
    if (f.kind==='connector3') nodes.push(f.p);
    if (f.kind==='tube2') tubes.push({a:f.p,b:plus(f.p,rotated(f.q,[f.length+f.adjustment+5,0,0])),length:f.length});
  }
  return fittingWarnings(plan.fittings,nodes,tubes);
}

export function modelBounds(items) {
  if (!items.length) return {min:[0,0,0], max:[0,0,0]};
  const points = items.flatMap(partPoints);
  return {
    min:points[0].map((_,i) => points.reduce((min,p) => Math.min(min,p[i]), Infinity)),
    max:points[0].map((_,i) => points.reduce((max,p) => Math.max(max,p[i]), -Infinity)),
  };
}

export function emptyPlan(title = '未命名方案', inventory = {}, kitInventory = readKitInventory()) {
  return {format:'quadro-workshop', version:1, title, items:[], inventory, kitInventory};
}

export function demoPlan() {
  const items = [];
  const visited = new Set();
  const addBay = (x,y) => {
    const corners = Array.from({length:8}, (_,i) => [x+(i&1)*40,y+((i>>1)&1)*40,((i>>2)&1)*40]);
    for (let i=0; i<8; i++) {
      for (const [bit, orientation] of [[1,'X'],[2,'Y'],[4,'Z']]) {
        if (i&bit) continue;
        const p = corners[i];
        const key = pointKey(p) + orientation;
        if (visited.has(key)) continue;
        visited.add(key);
        const color = orientation === 'Y' ? (p[2] ? (p[0] === 80 ? 'green' : 'blue') : 'green')
          : orientation === 'Z' ? 'yellow' : (y === 80 || (x === 40 && p[1] === 40) ? 'yellow' : 'red');
        items.push(makePart('t35',p,orientation,color));
      }
    }
  };
  addBay(0,0);
  addBay(0,40);
  addBay(40,0);
  items.filter((item) => item.p[1] === 80 && item.o !== 'Y').forEach((item) => {item.color='yellow';});
  items.push(makePart('p40',[0,80,0],'XZ','yellow'), makePart('p40',[40,40,0],'XZ','blue'),
    makePart('p40',[0,40,40],'XY','red'));
  return {...emptyPlan('我的攀爬架'), items};
}

export function validatePlan(raw) {
  if (!raw || raw.format !== 'quadro-workshop' || raw.version !== 1 || !Array.isArray(raw.items) ||
      raw.items.length > maxPlanRecords || typeof raw.title !== 'string') throw new Error('请选择有效的搭建工坊 JSON 方案。');
  const plan = emptyPlan(raw.title.trim().slice(0, 48) || '未命名方案');
  const ids = new Set();
  for (const item of raw.items) {
    if (!item || !Object.hasOwn(parts,item.type) || !Object.hasOwn(colors,item.color) ||
        typeof item.id !== 'string' || !item.id || item.id.startsWith('auto:') || item.id.length > 80 ||
        ids.has(item.id) || !isPoint(item.p) || !orientations(item.type).includes(item.o) || placementError(item, plan.items)) {
      throw new Error('方案中有无效或重复的零件。');
    }
    ids.add(item.id);
    plan.items.push({id:item.id,type:item.type,p:item.p,o:item.o,color:item.color,...(item.lengthAdjustment?{lengthAdjustment:item.lengthAdjustment}:{})});
  }
  if (raw.fittings!==undefined) {
    if (!Array.isArray(raw.fittings) || raw.fittings.length+raw.items.length>maxPlanRecords) throw new Error('导入配件数量无效。');
    plan.fittings=raw.fittings.map(f=>{
      if (!f || !Object.hasOwn(fittingSpecs,f.kind) || !isPoint(f.p) || !Object.hasOwn(colors,f.color) ||
          !Array.isArray(f.q) || f.q.length!==4 || !f.q.every(Number.isFinite) || Math.abs(Math.hypot(...f.q)-1)>.00001 ||
          (['tube2','round-tube2','alu2','alu-connector2'].includes(f.kind) && !(Number.isFinite(f.length) && f.length>0 && f.length<=500 &&
            Number.isFinite(f.adjustment) && Math.abs(f.adjustment)<=50 && f.length+f.adjustment>0)) ||
          (f.kind==='textil-round2' && ![0,1].includes(f.variant)) ||
          (f.kind==='connector3' && !(Number.isInteger(f.mask) && f.mask>0 && f.mask<=63)) ||
          (['textil2','panel2'].includes(f.kind) && !(Array.isArray(f.size) && f.size.length===2 && f.size.every(n=>Number.isFinite(n)&&n>0&&n<=5000)))) throw new Error('导入配件的位置、方向或尺寸无效。');
      return {kind:f.kind,p:f.p,q:f.q,color:f.color,...(['textil2','panel2'].includes(f.kind)?{size:f.size}:{}),
        ...(f.kind==='textil-round2'?{variant:f.variant}:{}),
        ...(f.kind==='connector3'?{mask:f.mask}:{}),
        ...(['tube2','round-tube2','alu2','alu-connector2'].includes(f.kind)?{length:f.length,adjustment:f.adjustment}:{})};
    });
  }
  if (typeof raw.layout==='string' && raw.layout.length<=80) plan.layout=raw.layout;
  if (raw.accessories!==undefined) {
    const accessories=readLooseParts(raw.accessories);
    if (!raw.accessories || typeof raw.accessories!=='object' || Array.isArray(raw.accessories) ||
        Object.keys(accessories).length!==Object.keys(raw.accessories).length ||
        Object.keys(accessories).some(key=>Object.hasOwn(parts,key))) throw new Error('附加配件用量无效。');
    plan.accessories=accessories;
  }
  plan.inventory=readLooseParts(raw.inventory);
  plan.kitInventory=readKitInventory(raw.kitInventory);
  return plan;
}
