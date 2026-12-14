import { parts, signature } from './part-catalog.js';

// Lengths count numeric fields after the placement tuple, including the birth step.
export const fittingSpecs = {
  'tube2':[4], 'panel2':[6], 'connector3':[6], 'alu2':[4], 'alu-connector2':[4], 'round-tube2':[4,'bowTube'],
  'bearing2':[4,'wheelBearing'], 'multi-wheel2':[2,'wheel'], 'steering-lock2':[2,'wheelLock'],
  'casters2':[2,'caster'], 'clamp2':[2,'doubleTube'], 'clip2':[3,'clipTube'],
  'slide2':[2,'slideBody'], 'slide-new2':[2,'integratedSlide'], 'curved-slide2':[2,'curveSlideBody'],
  'slide-end2':[2,'slideRunOut'], 'roof2':[2,'roofFabric'], 'textil-round2':[3,'other:弧形织物（型号待核）'],
  'textil2':[6,'other:矩形织物'], 'pool2':[2,'other:池体（型号待核）'],
};

export function fittingKey(f,folds) {
  if (folds?.has(f)) return 'ringFabric';
  if (f.kind==='connector3') {
    const arms=['X','-X','Y','-Y','Z','-Z'].filter((_,i)=>f.mask & (1<<i));
    return Object.keys(parts).find(key=>parts[key].group==='joint' && key!=='wedge45' && parts[key].orientations.includes(signature(arms))) ??
      'other:'+arms.length+' 口 QDF 接头';
  }
  if (f.kind==='tube2') return Object.hasOwn(parts,'t'+f.length)?'t'+f.length:'other:'+f.length+' cm 直管';
  if (f.kind==='panel2') {
    const size=f.size.map(n=>n+5).sort((a,b)=>a-b);
    return Object.keys(parts).find(k=>parts[k].group==='panel' && !parts[k].external &&
      [...parts[k].size].sort((a,b)=>a-b).every((n,i)=>n===size[i]))??'other:'+size.join(' × ')+' cm 面板';
  }
  if (f.kind==='alu2' || f.kind==='alu-connector2') return 'other:'+f.length+' cm '+(f.kind==='alu2'?'铝型材':'铝连接型材');
  return f.size ? 'other:矩形织物 '+f.size.join(' × ')+' cm' : fittingSpecs[f.kind][1];
}

export function rotated(q,v) {
  const [x,y,z,w]=q, [a,b,c]=v;
  const i=2*(y*c-z*b), j=2*(z*a-x*c), k=2*(x*b-y*a);
  return [a+w*i+y*k-z*j,b+w*j+z*i-x*k,c+w*k+x*j-y*i];
}

const samePoint=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))<0.01;

// A0121 uses two perpendicular 38 × 75 faces for one round textile.
// The unshared edge follows the ordinary QDF convention. The shared edge
// is one 40 cm frame bay away; the generic four-corner formula overshoots that edge.
export function roundTextileFolds(fittings) {
  const edges=[];
  for (const face of fittings) {
    if (face.kind!=='textil2' || face.size[0]!==38 || face.size[1]!==75) continue;
    const point=(x,y)=>rotated(face.q,[x,y,0]).map((v,i)=>v+face.p[i]);
    for (const sign of [-1,1]) {
      const outer=sign*21.5, fold=outer-sign*40;
      edges.push({face,across:rotated(face.q,[0,1,0]),outer:[point(-40,outer),point(40,outer)],
        fold:[point(-40,fold),point(40,fold)]});
    }
  }
  const matches=new Map();
  for (const edge of edges) {
    for (const other of edges) {
      if (other.face===edge.face || edge.face.color!==other.face.color ||
          Math.abs(edge.across.reduce((n,v,i)=>n+v*other.across[i],0))>0.0001) continue;
      if (!edge.fold.every(p=>other.fold.some(q=>samePoint(p,q)))) continue;
      const options=matches.get(edge.face)??[];
      options.push({edge,partner:other.face});
      matches.set(edge.face,options);
    }
  }
  const folds=new Map();
  for (const [face,options] of matches) {
    const [match]=options;
    if (options.length===1 && matches.get(match.partner)?.length===1) folds.set(face,match);
  }
  return folds;
}

export function fittingCount(fittings=[]) {
  return fittings.length-roundTextileFolds(fittings).size/2;
}

export function fittingWarnings(fittings,nodes=[],tubes=[]) {
  const warnings=[];
  const folds=roundTextileFolds(fittings);
  const used=new Set();
  function requireMatch(parent,kinds,offset,turn,label) {
    const delta=rotated(parent.q,offset);
    const target=parent.p.map((n,i)=>n+delta[i]);
    const axes=turn ? [[0,0,-1],[0,1,0]] : [[1,0,0],[0,1,0]];
    const near=(a,b)=>Math.hypot(...a.map((n,i)=>n-b[i]))<0.01;
    if (kinds.includes('multi-wheel2')) axes.pop(); // A wheel can rotate about its axle.
    const match=fittings.find(f=>f!==parent && kinds.includes(f.kind) && !used.has(f) && near(f.p,target) &&
      axes.every((axis,i)=>near(rotated(parent.q,axis),rotated(f.q,i===0?[1,0,0]:[0,1,0]))));
    if (match) used.add(match);
    else warnings.push(label+'，预期位置（cm）'+target.map(n=>+n.toFixed(2)).join('，'));
  }
  for (const f of fittings) {
    if (f.kind==='clamp2' || f.kind==='clip2') {
      const axis=rotated(f.q,[1,0,0]);
      const offset=rotated(f.q,f.kind==='clamp2'?[0,0,-5]:[0,5,0]);
      const onTube=p=>tubes.some(t=>{
        const relative=t.a.map((v,i)=>v-p[i]);
        const start=relative.reduce((n,v,i)=>n+v*axis[i],0);
        const end=t.b.reduce((n,v,i)=>n+(v-p[i])*axis[i],0);
        return start*end<=0.0001 &&
          Math.hypot(...relative.map((v,i)=>v-start*axis[i]))<0.01 &&
          Math.hypot(...t.b.map((v,i)=>v-p[i]-end*axis[i]))<0.01;
      });
      if (!onTube(f.p) || !onTube(f.p.map((v,i)=>v+offset[i])))
        warnings.push('管夹未匹配两根平行管，位置（cm）'+f.p.join('，'));
    }
    if (folds.has(f)) {
      const {edge}=folds.get(f);
      for (const [i,a] of edge.outer.entries()) {
        const b=edge.fold[i];
        if (![a,b].every(p=>nodes.some(n=>samePoint(p,n))) ||
            !tubes.some(t=>t.length===35 && ((samePoint(a,t.a) && samePoint(b,t.b)) ||
              (samePoint(b,t.a) && samePoint(a,t.b)))))
          warnings.push('圆形织物所在的框架边缺少 35 cm 管或端部接头（cm）'+a.map(Math.round).join('，')+' → '+b.map(Math.round).join('，'));
      }
    } else if (f.kind==='textil2') {
      const missing=[];
      for (const x of [-1,1]) for (const y of [-1,1]) {
        const delta=rotated(f.q,[x*(f.size[1]+5)/2,y*(f.size[0]+5)/2,0]);
        const corner=f.p.map((v,i)=>v+delta[i]);
        if (!nodes.some(p=>Math.hypot(...p.map((v,i)=>v-corner[i]))<0.01))
          missing.push(corner.map(v=>+v.toFixed(2)).join('，'));
      }
      if (missing.length) warnings.push('矩形织物有 '+missing.length+' 个预期固定点未匹配框架接头（cm）'+missing.join(' / '));
    }
    if (f.kind==='bearing2') {
      if (!nodes.some(p=>Math.hypot(...p.map((v,i)=>v-f.p[i]))<0.01)) warnings.push('轮轴承位置未匹配框架接头（cm）'+f.p.join('，'));
      requireMatch(f,['multi-wheel2'],[5,0,0],false,'轮轴承的轮位缺件或朝向不符');
      requireMatch(f,['steering-lock2'],[0,0,0],false,'轮轴承的轮锁位置或朝向待核');
    }
    if (f.kind==='slide2') requireMatch(f,['slide2','curved-slide2','slide-end2'],[0,-80,120],false,'模块滑梯出口待核');
    if (f.kind==='curved-slide2') requireMatch(f,['slide2','curved-slide2','slide-end2'],[60,-80,60],true,'弧形滑梯出口待核');
  }
  const near=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]))<0.01;
  const hasTube=(a,b,length)=>tubes.some(t=>t.length===length &&
    ((near(t.a,a) && near(t.b,b)) || (near(t.a,b) && near(t.b,a))));
  for (const f of fittings) {
    if (!['slide2','curved-slide2'].includes(f.kind) || used.has(f)) continue;
    const at=(x,y)=>rotated(f.q,[x,y,0]).map((v,i)=>v+f.p[i]);
    if (!hasTube(at(-20,0),at(20,0),35) || ![-20,20].every(x=>hasTube(at(x,0),at(x,20),15)))
      warnings.push('滑梯入口支撑待核（两根 15 cm 立管和一根 35 cm 横管），位置（cm）'+f.p.join('，'));
  }
  for (const f of fittings) if (['multi-wheel2','steering-lock2','slide-end2'].includes(f.kind) && !used.has(f))
    warnings.push('未匹配到主体的 '+f.kind+'（cm）'+f.p.map(n=>+n.toFixed(2)).join('，'));
  return warnings;
}
