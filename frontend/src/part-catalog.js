export const colors = {
  green: ['青草绿', '#079b57'], blue: ['海洋蓝', '#1477d7'],
  yellow: ['向日葵黄', '#f6c617'], red: ['珊瑚红', '#f34e51'],
  graphite: ['石墨灰', '#333740'], white: ['珍珠白', '#edf1ee'],
};

const straight = {
  X:[1,0,0], '-X':[-1,0,0], Y:[0,1,0], '-Y':[0,-1,0], Z:[0,0,1], '-Z':[0,0,-1],
};
const slope = Math.SQRT1_2;
export const directions = {...straight};
for (const [i,j] of [[0,1],[0,2],[1,2]]) {
  for (const signI of [1,-1]) for (const signJ of [1,-1]) {
    const key=(signI===1?'':'-')+'XYZ'[i]+(signJ===1?'+':'-')+'XYZ'[j];
    const vector=[0,0,0];
    vector[i]=signI*slope; vector[j]=signJ*slope;
    directions[key]=vector;
  }
}

const directionKeys=Object.keys(directions);
const orthogonal = Object.keys(straight);
const diagonal = directionKeys.filter((key)=>!Object.hasOwn(straight,key));
const mainAxes = ['X','Y','Z'];
const dot = (a,b)=>a.reduce((sum,value,i)=>sum+value*b[i],0);
const equal = (a,b)=>a.every((n,i)=>Math.abs(n-b[i])<1e-8);
const directionKey = (vector)=>directionKeys.find((key)=>equal(vector,directions[key]));
export const opposite = (key)=>opposites[key];
const opposites=Object.fromEntries(directionKeys.map((key)=>[key,directionKey(directions[key].map((n)=>-n))]));
export const signature = (arms) => [...arms].sort().join(',');
export const tubeDirection = (orientation) => orientation.replace(/^shop-roof:/,'');
export const panelAxes = (orientation) => orientation.includes('/') ? orientation.split('/') : [...orientation];

const tube = (length, color) => ({ name:length+' cm 直管', group:'tube', length, color });
const panel = (w,h,color) => ({ name:w===h ? w+' × '+h+' 面板' : '20 × 40 半板', group:'panel', size:[w,h], color });

const frames=[];
for (const x of directionKeys) for (const y of directionKeys) {
  const [a,b]=[directions[x],directions[y]];
  if (Math.abs(dot(a,b))>1e-8) continue;
  const z=directionKey([a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]);
  if (z) frames.push({X:x,Y:y,Z:z});
}

function rotationsOf(arms) {
  const poses=new Set([signature(arms)]);
  for (const frame of frames) {
    poses.add(signature(arms.map((arm)=>arm.startsWith('-')?opposite(frame[arm[1]]):frame[arm])));
  }
  return [...poses];
}
const connector = (name,arms)=>({name,group:'joint',arms,color:'graphite',orientations:rotationsOf(arms)});
const angleArms=['-Y','Y+Z'];
const anglePoses=new Set([signature(angleArms)]);
const mountPoses=[];
for (const slope of ['X+Y','-X+Y','Y+Z','Y-Z','X-Y','-X-Y','-Y+Z','-Y-Z']) {
  const horizontal=orthogonal.find((key)=>!key.includes('Y') && dot(straight[key],directions[slope])>0);
  mountPoses.push('mount:'+opposite(horizontal)+','+slope);
}
for (const a of directionKeys) for (const b of directionKeys) {
  if (Math.abs(dot(directions[a],directions[b])+slope)<1e-8) anglePoses.add(signature([a,b]));
}

export const parts = {
  t35:tube(35,'green'), t25:tube(25,'blue'), t15:tube(15,'yellow'),
  j3:connector('三向接头',['X','Y','Z']), p40:panel(40,40,'red'), p20:panel(40,20,'blue'),
  wedge45:{name:'45° 斜接头',group:'joint',arms:angleArms,color:'graphite',orientations:[...anglePoses,...mountPoses]},
  t10:tube(10,'blue'), t20:tube(20,'red'), t52:tube(52,'blue'), t75:tube(75,'green'),
  j2corner:connector('直角接头',['X','Z']), j2straight:connector('直通接头',['X','-X']),
  j3flat:connector('T 形接头',['X','-X','Z']),
  j4:connector('四向立体接头',['X','-X','Y','Z']), j4flat:connector('四向平面接头',['X','-X','Z','-Z']),
  j5:connector('五向接头',['X','-X','Y','Z','-Z']),j6:connector('六向接头',orthogonal),
  p30:panel(30,30,'yellow'),
  pTramp2:{name:'自有蹦床面 · 2 × 2 格',group:'panel',size:[80,80],color:'graphite',external:true},
};

export const common = ['t35','t25','t15','j3','p40','p20'];
const tubeOrientations=['X','Y','Z','-X','-Y','-Z',...diagonal];
const roofOrientations=diagonal.filter((direction)=>direction.includes('Y')).map((d)=>'shop-roof:'+d);
const panelOrientations=['XZ','XY','ZY','ZX','YX','YZ'];
const tiltedPanels=[];
const positiveDiagonals=diagonal.filter((key)=>!key.startsWith('-'));
for (const [i,a] of [...mainAxes,...positiveDiagonals].entries()) {
  for (const b of [...mainAxes,...positiveDiagonals].slice(i+1)) {
    if ((a.length>1||b.length>1) && Math.abs(dot(directions[a],directions[b]))<1e-8) tiltedPanels.push([a,b]);
  }
}

export function orientations(type) {
  const part=parts[type];
  if (part.group==='joint') return part.orientations;
  if (part.group==='tube') return type==='t25' ? [...tubeOrientations,...roofOrientations] : tubeOrientations;
  if (part.external) return ['XZ'];
  const square=part.size[0]===part.size[1];
  return [...(square?panelOrientations.slice(0,3):panelOrientations),
    ...tiltedPanels.flatMap(([a,b])=>square?[a+'/'+b]:[a+'/'+b,b+'/'+a])];
}
