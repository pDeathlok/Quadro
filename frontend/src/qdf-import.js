import { fittingSpecs } from './qdf-fittings.js';
import { checkImportedFittings, colors, directions, emptyPlan, makePart, maxPlanRecords, orientations, panelAxes, partPoints, parts, plus, validatePlan } from './model.js';

const materialColors={black:'graphite',red:'red',green:'green',blue:'blue',yellow:'yellow',white:'white'};
const tubeTypes=new Map(Object.entries(parts).filter(([,part])=>part.group==='tube')
  .map(([type,part])=>[part.length,type]));
const vectorKey=(vector)=>Object.keys(directions).find(key=>
  directions[key].every((value,index)=>Math.abs(value-vector[index])<.00001));
const dot=(a,b)=>a.reduce((sum,value,index)=>sum+value*b[index],0);
const metadata=new Set(['material3','camera2']);

function placement(text) {
  const pose=text.split(',').map(token=>token.trim()?Number(token):NaN);
  if (pose.length!==7 || !pose.every(Number.isFinite)) return null;
  if (Math.abs(pose.slice(0,4).reduce((sum,value)=>sum+Math.abs(value),0)-4)>.00001) return null;
  const [w,x,y,z]=pose.slice(0,4).map(value=>Math.sign(value)*Math.sqrt(Math.abs(value)/4));
  return {
    q:[x,y,z,w],
    point:pose.slice(4).map(value=>value/10),
    x:[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)],
    y:[2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)],
    z:[2*(x*z+w*y),2*(y*z-w*x),1-2*(x*x+y*y)],
  };
}

function connectorFrom(pose,fields,color) {
  const mask=fields[2];
  if (fields.length!==6 || fields[5]!==0 || !Number.isInteger(mask) || mask<0 || mask>63 || fields[3]!==63-mask) return null;
  const arms=[];
  for (const [i,axis] of [pose.x,pose.y,pose.z].entries()) {
    for (const [bit,sign] of [[2*i,1],[2*i+1,-1]]) {
      if (!(mask & (1<<bit))) continue;
      const dir=vectorKey(axis.map(n=>n*sign));
      if (!dir) return null;
      arms.push(dir);
    }
  }
  const o=arms.sort().join(',');
  const type=Object.keys(parts).find(k=>parts[k].group==='joint' && k!=='wedge45' && orientations(k).includes(o));
  return type?makePart(type,pose.point,o,color):null;
}

function panelFrom(center,axisX,axisY,lengthX,lengthY,color) {
  const directionX=vectorKey(axisX), directionY=vectorKey(axisY);
  if (!directionX || !directionY) return null;
  const positive=(axis)=>axis.find(value=>Math.abs(value)>.001)>0;
  for (const type of ['p40','p30','p20']) {
    const [width,height]=parts[type].size;
    for (const orientation of orientations(type)) {
      const [u,v]=panelAxes(orientation).map(key=>directions[key]);
      if (!positive(u)||!positive(v)) continue;
      const aligns=(axis,other)=>Math.abs(dot(axis,other))>.99999;
      if ((width===lengthX && height===lengthY && aligns(u,axisX) && aligns(v,axisY)) ||
          (width===lengthY && height===lengthX && aligns(u,axisY) && aligns(v,axisX))) {
        return makePart(type,plus(plus(center,u,-width/2),v,-height/2),orientation,color);
      }
    }
  }
  return null;
}

export function previewQdf(text,title) {
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const header=/^(\d+)\s*,\s*(\d+)\s*;$/.exec(lines.shift()??'');
  if (!header || header[1]!==header[2] || !Number.isSafeInteger(Number(header[1]))) throw new Error('无法识别 QDF 历史版本头。');
  const step=Number(header[1]);
  const lengths={connector3:6,tube2:4,panel2:6,connector45_2:3,
    ...Object.fromEntries(Object.entries(fittingSpecs).map(([kind,[length]])=>[kind,length]))};
  const fittings=[];
  let inactive=0;
  const materials=new Map();
  for (const line of lines) {
    const match=/^material3\{\s*(\d+)\s*,\s*"([^"]+)"/.exec(line);
    if (match) {
      const name=match[2].toLowerCase().trim();
      if (Object.hasOwn(materialColors,name)) materials.set(Number(match[1]),materialColors[name]);
    }
  }
  const skipped=new Map();

  const items=[];
  for (const line of lines) {
    const kind=/^([\w-]+)\s*\{/.exec(line)?.[1]??'未知记录';
    if (metadata.has(kind)) continue;

    const data=/^[\w-]+\s*\{\s*(\d+)\s*,\s*\{([^{}]+)\}\s*,([^{}]+)\}$/.exec(line);
    const pose=data && placement(data[2]);
    const fields=data?.[3].split(',').map(token=>token.trim()?Number(token):NaN);
    const length=lengths[kind];
    if (length && fields?.every(Number.isFinite) && [length,length+1].includes(fields.length)) {
      const birth=fields[length-1], death=fields[length];
      if (Number.isSafeInteger(birth) && birth>=0 && (death===undefined || (Number.isSafeInteger(death) && death>=birth))) {
        if (birth>step || death<=step) { inactive++; continue; }
        fields.length=length;
        fields[length-1]=0;
      } else { skipped.set(kind,(skipped.get(kind)??0)+1); continue; }
    }
    const color=data && materials.get(Number(data[1]));
    let item=null;
    if (pose && color && Object.hasOwn(colors,color) && fields.every(Number.isFinite)) {
      if (kind==='connector3') item=connectorFrom(pose,fields,color);
      if (kind==='tube2' && fields.length===4 && fields[3]===0) {
        const type=tubeTypes.get(fields[1]/10), orientation=vectorKey(pose.x);
        if (type && orientation) {
          item=makePart(type,pose.point,orientation,color);
          if (Math.abs(fields[2])>1e-7) item.lengthAdjustment=fields[2]/10;
        }
      }
      if (kind==='connector45_2' && fields.length===3 && fields[1]===0 && fields[2]===0) {
        const outward=vectorKey(pose.x);
        const slope=vectorKey(pose.y.map((n,i)=>(n-pose.x[i])*Math.SQRT1_2));
        const o='mount:'+outward+','+slope;
        if (orientations('wedge45').includes(o)) item=makePart('wedge45',pose.point,o,color);
      }
      if (kind==='panel2' && fields.length===6 && fields[2]===0 && fields[4]===0 && fields[5]===0) {
        item=panelFrom(pose.point,pose.x,pose.y,fields[3]/10+5,fields[1]/10+5,color);
      }
    }
    if (item) { items.push(item); continue; }
    if (Object.hasOwn(fittingSpecs,kind) && pose && fields.length===length && fields.every(Number.isFinite)) {
      const f={kind,p:pose.point,q:pose.q,color:color??'graphite'};
      if (['panel2','textil2'].includes(kind)) {
        if (fields[2]===0 && fields[4]===0 && fields[1]>0 && fields[3]>0) f.size=[fields[1]/10,fields[3]/10];
        else { skipped.set(kind,(skipped.get(kind)??0)+1); continue; }
      }
      if (['tube2','round-tube2','alu2','alu-connector2'].includes(kind)) {
        f.length=fields[1]/10;
        f.adjustment=fields[2]/10 || 0;
      }
      if (kind==='connector3') {
        if (!Number.isInteger(fields[2]) || fields[2]<1 || fields[2]>63 || fields[2]+fields[3]!==63) {
          skipped.set(kind,(skipped.get(kind)??0)+1); continue;
        }
        f.mask=fields[2];
      }
      if (kind==='textil-round2') {
        if (![0,1].includes(fields[1])) { skipped.set(kind,(skipped.get(kind)??0)+1); continue; }
        f.variant=fields[1];
      }
      if (kind==='bearing2' && (fields[1]!==50 || fields[2]!==0)) { skipped.set(kind,(skipped.get(kind)??0)+1); continue; }
      fittings.push(f);
    }
    else skipped.set(kind,(skipped.get(kind)??0)+1);
  }
  if (!items.length && !fittings.length) throw new Error('文件中没有可转换的零件。');
  if (items.length+fittings.length>maxPlanRecords) throw new Error('方案超过 '+maxPlanRecords+' 条零件记录上限。');
  const minHeight=Math.min(...fittings.map(f=>f.p[1]),...items.flatMap(item=>partPoints(item).map(point=>point[1])));
  if (minHeight < -.0001) for (const item of [...items,...fittings]) item.p[1]-=minHeight;
  const plan=validatePlan({...emptyPlan(title),items,...(fittings.length?{fittings}:{})});
  return {plan,inactive,warnings:checkImportedFittings(plan),skipped:[...skipped]};
}
