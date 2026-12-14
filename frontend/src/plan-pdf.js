import * as T from 'three';
import { PDFDocument } from 'pdf-lib';
import { jointsFor, parts, partPoints, pointKey } from './model.js';
import { createLibrary, lighting } from './viewport.js';

const bearings = ['正前','右前','正右','右后','正后','左后','正左','左前'];
const elevation = T.MathUtils.degToRad(30);
const views = [
  ...bearings.map((name,index)=>{
    const degrees=index*45;
    const angle=T.MathUtils.degToRad(degrees);
    return [name+'方斜俯视 · '+degrees+'°', [Math.sin(angle),Math.tan(elevation),Math.cos(angle)]];
  }),
  ['正视图', [0,0,1]], ['后视图', [0,0,-1]],
  ['左视图', [-1,0,0]], ['右视图', [1,0,0]],
  ['俯视图', [0,1,0]], ['仰视图', [0,-1,0]],
];

export async function makePlanPdf(plan) {
  const pdf=await PDFDocument.create();
  pdf.setTitle(plan.title+' · 多视角');
  const renderer=new T.WebGLRenderer({antialias:true});
  const library=createLibrary();
  try {
    const scene=new T.Scene(), model=new T.Group();
    const joints=jointsFor(plan.items,plan.fittings).filter(joint=>joint.type);
    const nodes=new Set(joints.map(joint=>pointKey(joint.socket??joint.p)));
    for (const item of plan.items) {
      if (parts[item.type].group==='joint') continue;
      model.add(library.make(item));
      if (parts[item.type].group==='tube') {
        const open=partPoints(item).map(p=>!nodes.has(pointKey(p)));
        if (open.some(Boolean)) model.add(library.tubeEnds(item,open));
      }
    }
    for (const joint of joints) model.add(library.make(joint));
    for (const f of plan.fittings??[]) model.add(library.fitting(f));
    scene.add(model);
    const bounds=new T.Box3().setFromObject(model);
    const center=bounds.getCenter(new T.Vector3()), distance=bounds.getSize(new T.Vector3()).length()+1;
    const light=lighting(scene,false);
    light.position.add(center);
    light.target.position.copy(center);
    renderer.setClearColor(0xffffff);
    renderer.setSize(1600,950,false);

    const sheet=document.createElement('canvas');
    sheet.width=1680; sheet.height=1188;
    const ctx=sheet.getContext('2d');
    const camera=new T.OrthographicCamera(-1,1,1,-1,.01,3*distance);
    for (const [index,[label,axis]] of views.entries()) {
      const direction=new T.Vector3(...axis).normalize();
      camera.position.copy(center).addScaledVector(direction,distance);
      camera.up.set(0,1,0);
      if (axis[1]===1 || axis[1]===-1) camera.up.set(0,0,-axis[1]);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const projected=bounds.clone().applyMatrix4(camera.matrixWorldInverse);
      const size=projected.getSize(new T.Vector3());
      const aspect=1600/950;
      const halfHeight=Math.max(size.y,size.x/aspect,.05)*.55;
      camera.top=halfHeight; camera.bottom=-halfHeight;
      camera.right=halfHeight*aspect; camera.left=-camera.right;
      camera.updateProjectionMatrix();
      renderer.render(scene,camera);

      ctx.fillStyle='#fff'; ctx.fillRect(0,0,sheet.width,sheet.height);
      ctx.fillStyle='#253b40'; ctx.font='600 38px sans-serif';
      ctx.fillText(plan.title,54,64,1440);
      ctx.font='28px sans-serif'; ctx.fillText(label+(plan.fittings?.length?' · 导入配件含安装点与示意外形':''),54,118);
      ctx.fillStyle='#47605e'; ctx.font='24px sans-serif';
      ctx.fillText((index+1)+' / '+views.length,1515,114);
      ctx.fillStyle='#ccd8d6'; ctx.fillRect(54,145,1572,2);
      ctx.drawImage(renderer.domElement,40,185);
      const blob=await new Promise((resolve,reject)=>sheet.toBlob(
        result=>result?resolve(result):reject(new Error('页面图像生成失败')),'image/jpeg',.95));
      const image=await pdf.embedJpg(await blob.arrayBuffer());
      const page=pdf.addPage([841.89,595.28]);
      page.drawImage(image,{x:0,y:0,width:page.getWidth(),height:page.getHeight()});
    }
    return await pdf.save();
  } finally {
    library.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
