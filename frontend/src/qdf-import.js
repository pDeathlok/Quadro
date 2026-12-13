import { colors, directions, emptyPlan, makePart, orientations, panelAxes, partPoints, parts, plus, validatePlan } from './model.js';

const materialColors={black:'graphite',red:'red',green:'green',blue:'blue',yellow:'yellow',white:'white'};
const tubeTypes=new Map(Object.entries(parts).filter(([,part])=>part.group==='tube')
  .map(([type,part])=>[part.length,type]));
const vectorKey=(vector)=>Object.keys(directions).find(key=>
  directions[key].every((value,index)=>Math.abs(value-vector[index])<.00001));
const dot=(a,b)=>a.reduce((sum,value,index)=>sum+value*b[index],0);
const metadata=new Set(['material3','camera2']);

function placement(text) {
  const pose=text.split(',').map(Number);
  if (pose.length!==7 || !pose.every(Number.isFinite)) return null;
  if (Math.abs(pose.slice(0,4).reduce((sum,value)=>sum+Math.abs(value),0)-4)>.00001) return null;
  const [w,x,y,z]=pose.slice(0,4).map(value=>Math.sign(value)*Math.sqrt(Math.abs(value)/4));
  return {
    point:pose.slice(4).map(value=>value/10),
    x:[1-2*(y*y+z*z),2*(x*y+w*z),2*(x*z-w*y)],
    y:[2*(x*y-w*z),1-2*(x*x+z*z),2*(y*z+w*x)],
  };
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
  if (!/^0\s*,\s*0\s*;$/.test(lines.shift()??'')) {
    throw new Error('只能导入没有编辑历史的标准 QDF 文件。请先用原编辑器另存为静态方案。');
  }
  const materials=new Map();
  for (const line of lines) {
    const match=/^material3\{\s*(\d+)\s*,\s*"([^"]+)"/.exec(line);
    if (match) {
      const name=match[2].toLowerCase().trim();
      if (Object.hasOwn(materialColors,name)) materials.set(Number(match[1]),materialColors[name]);
    }
  }
  const skipped=new Map();
  let inferred=0;
  const items=[];
  for (const line of lines) {
    const kind=/^([\w-]+)\s*\{/.exec(line)?.[1]??'未知记录';
    if (metadata.has(kind)) continue;
    if (kind==='connector3') {inferred++;continue;}
    const data=/^[\w-]+\s*\{\s*(\d+)\s*,\s*\{([^{}]+)\}\s*,([^{}]+)\}$/.exec(line);
    const pose=data && placement(data[2]);
    const fields=data?.[3].split(',').map(Number);
    const color=data && materials.get(Number(data[1]));
    let item=null;
    if (pose && color && Object.hasOwn(colors,color) && fields.every(Number.isFinite)) {
      if (kind==='tube2' && fields.length===4 && fields[2]===0 && fields[3]===0) {
        const type=tubeTypes.get(fields[1]/10), orientation=vectorKey(pose.x);
        if (type && orientation) item=makePart(type,pose.point,orientation,color);
      }
      if (kind==='panel2' && fields.length===6 && fields[2]===0 && fields[4]===0 && fields[5]===0) {
        item=panelFrom(pose.point,pose.x,pose.y,fields[3]/10+5,fields[1]/10+5,color);
      }
    }
    if (item) items.push(item);
    else skipped.set(kind,(skipped.get(kind)??0)+1);
  }
  if (!items.length) throw new Error('文件中没有可转换的标准直管或面板。');
  const minHeight=Math.min(...items.flatMap(item=>partPoints(item).map(point=>point[1])));
  if (minHeight < -.0001) for (const item of items) item.p[1]-=minHeight;
  const plan=validatePlan({...emptyPlan(title),items});
  return {plan,inferred,skipped:[...skipped]};
}
