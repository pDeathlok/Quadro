import { fittingKey, roundTextileFolds } from './qdf-fittings.js';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { angleMount, colors, directions, jointsFor, updateTube, modelBounds, orientations, panelAxes, partPoints, parts, placementError, pointKey, plus, tubeDirection } from './model.js';
import { opposite } from './part-catalog.js';

const world = (point) => new T.Vector3(...point).multiplyScalar(.01);
const up = new T.Vector3(0,1,0);
const defaultAngle = new T.Vector3(.55,.43,1).normalize();
const poses = {
  iso: defaultAngle, top:new T.Vector3(0,1,.00001).normalize(),
  front:new T.Vector3(0,.00001,1).normalize(), right:new T.Vector3(1,.00001,0).normalize(),
};

export function createLibrary() {
  const meshes = {};
  const materials = new Map();
  const geometries = new Map();
  function geometry(key, create) {
    if (!geometries.has(key)) geometries.set(key,create());
    return geometries.get(key);
  }

  function material(color, style) {
    const key = color + style;
    if (!materials.has(key)) {
      const value = new T.Color(colors[color]?.[1] ?? colors.graphite[1]);
      if (style === 'selected') value.lerp(new T.Color('#53f5d9'),.42);
      const dimmed=style==='dimmed';
      const highlighted=style==='highlighted';
      if (dimmed) value.set('#82909d');
      if (highlighted) value.set('#ff7900');
      const translucent=dimmed || style==='ghost' || style==='blocked';
      materials.set(key,new T.MeshPhongMaterial({
        color:value, shininess:55, specular:0x393c39,
        emissive:highlighted ? 0xb43a00 : 0,
        transparent:translucent, opacity:dimmed ? .14 : translucent ? .46 : 1,
        depthWrite:!translucent,
      }));
    }
    return materials.get(key);
  }

  function addMesh(root, geo, mat) {
    const mesh = new T.Mesh(geo,mat);
    mesh.castShadow = !mat.transparent;
    mesh.receiveShadow = !mat.transparent;
    root.add(mesh);
    return mesh;
  }

  function lathe(length, radius, hollow = false) {
    return geometry('cyl'+length+'/'+radius+'/'+hollow, () => {
      const half = length/2;
      const round = .004;
      const inner = hollow ? radius*.73 : 0;
      const profile = [
        [inner,-half],[radius-round,-half],[radius-.001,-half+.0015],[radius,-half+round],
        [radius,half-round],[radius-.001,half-.0015],[radius-round,half],[inner,half],
      ];
      if (hollow) profile.push([inner,-half]);
      return new T.LatheGeometry(profile.map(([x,y]) => new T.Vector2(x,y)), 24);
    });
  }

  function cylinder(group, a, b, radius, mat, hollow = false) {
    const dir = b.clone().sub(a);
    const obj = addMesh(group,lathe(Math.round(dir.length()*10000)/10000,radius,hollow),mat);
    obj.position.copy(a).add(b).multiplyScalar(.5);
    obj.quaternion.setFromUnitVectors(up,dir.normalize());
    return obj;
  }

  function panelGeometry(w,h) {
    return geometry('panel'+w+'/'+h, () => {
      const x = w/2, y = h/2, r = .014;
      const s = new T.Shape();
      s.moveTo(-x+r,-y); s.lineTo(x-r,-y); s.quadraticCurveTo(x,-y,x,-y+r);
      s.lineTo(x,y-r); s.quadraticCurveTo(x,y,x-r,y); s.lineTo(-x+r,y);
      s.quadraticCurveTo(-x,y,-x,y-r); s.lineTo(-x,-y+r); s.quadraticCurveTo(-x,-y,-x+r,-y);
      for (const a of [-x+.025,x-.025]) for (const b of [-y+.025,y-.025]) {
        const hole = new T.Path();
        hole.absarc(a,b,.009,0,Math.PI*2,true);
        s.holes.push(hole);
      }
      const geo = new T.ExtrudeGeometry(s,{
        depth:.013, bevelEnabled:true, bevelThickness:.0035, bevelSize:.0035, bevelSegments:3, curveSegments:12,
      });
      geo.translate(0,0,-.0065);
      geo.computeVertexNormals();
      return geo;
    });
  }

  meshes.tube = (root,piece,mat) => {
    const [a,b] = partPoints(piece).map(world);
    const axis = b.clone().sub(a).normalize();
    const trim=piece.o.startsWith('shop-roof:') ? (a.distanceTo(b)-.25)/2 : .025;
    cylinder(root,a.addScaledVector(axis,trim),b.addScaledVector(axis,-trim),.0245,mat,true);
  };

  meshes.joint = (root,piece,mat) => {
    const center = world(piece.p);
    const mount=angleMount(piece);
    if (mount) {
      const bend=geometry('mount:'+piece.o,()=>{
        const origin=new T.Vector3();
        const out=new T.Vector3(...directions[mount.outward]);
        const slope=new T.Vector3(...directions[mount.slope]);
        const end=world(mount.socket).sub(center).addScaledVector(slope,.025);
        const curve=new T.CubicBezierCurve3(
          origin.addScaledVector(out,.022),out.clone().multiplyScalar(.13),
          end.clone().addScaledVector(slope,-.05),end,
        );
        return new T.TubeGeometry(curve,24,.0245,16,false);
      });
      addMesh(root,bend,mat).position.copy(center);
      return;
    }
    if (piece.type==='j2corner') {
      if (piece.thumbnail) {
        const [a,b]=piece.o.split(',').map(arm=>new T.Vector3(...directions[arm]));
        const tangent=.038, length=.088, radius=.017;
        const curve=new T.QuadraticBezierCurve3(a.clone().multiplyScalar(tangent),new T.Vector3(),b.clone().multiplyScalar(tangent));
        addMesh(root,geometry('corner-icon-bend',()=>new T.TubeGeometry(curve,16,radius,24,false)),mat);
        for (const axis of [a,b]) {
          cylinder(root,axis.clone().multiplyScalar(tangent),axis.clone().multiplyScalar(length),radius,mat,true);
        }
        return;
      }
      const elbow=geometry('elbow:'+piece.o,()=>{
        const [from,to]=piece.o.split(',').map(arm=>new T.Vector3(...directions[arm]).multiplyScalar(.025));
        const curve=new T.QuadraticBezierCurve3(from,new T.Vector3(),to);
        return new T.TubeGeometry(curve,12,.0245,16,false);
      });
      addMesh(root,elbow,mat).position.copy(center);
      return;
    }
    const core = addMesh(root,geometry('hub',() => new RoundedBoxGeometry(.052,.052,.052,4,.011)),mat);
    core.position.copy(center);
    for (const arm of piece.o.split(',').filter(Boolean)) {
      const end = center.clone().addScaledVector(new T.Vector3(...directions[arm]),piece.thumbnail ? .057 : .032);
      cylinder(root,center,end,piece.thumbnail ? .0185 : .0215,mat);
    }
  };

  meshes.panel = (root,piece,mat,style) => {
    const [width,height] = parts[piece.type].size.map((cm) => cm*.01);
    const [u,v] = panelAxes(piece.o).map((key)=>new T.Vector3(...directions[key]));
    const n = new T.Vector3().crossVectors(u,v);
    const panel = new T.Group();
    if (parts[piece.type].external) {
      // The center and the continuous sleeve border follow the same editable part.
      addMesh(panel,geometry('trampoline-sleeves',()=>new RoundedBoxGeometry(width-.012,height-.012,.012,4,.005)),mat);
      addMesh(panel,geometry('trampoline-center',()=>new RoundedBoxGeometry(width-.085,height-.085,.014,4,.006)),
        material(style==='blocked'?'red':'graphite',style));
    } else {
      addMesh(panel,panelGeometry(width-.028,height-.028),mat);
      if (Math.abs(n.y) > .5) panel.position.y += .016;
    }
    panel.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(u,v,n));
    panel.position.add(world(piece.p)).addScaledVector(u,width/2).addScaledVector(v,height/2);
    root.add(panel);
  };

  return {
    fitting(f,style='') {
      const root=new T.Group();
      root.position.copy(world(f.p));
      root.quaternion.fromArray(f.q);
      const mat=material(f.color,style);
      const rod=(a,b,r)=>cylinder(root,world(a),world(b),r,mat);
      if (f.kind==='multi-wheel2') {
        const rim=addMesh(root,geometry('wheel-rim',()=>new T.TorusGeometry(.115,.018,12,32)),mat);
        rim.rotation.y=Math.PI/2;
        for (let i=0;i<6;i++) rod([0,0,0],[0,11*Math.cos(i*Math.PI/3),11*Math.sin(i*Math.PI/3)],.007);
      } else if (f.kind==='connector3') {
        for (let i=0;i<6;i++) if (f.mask & (1<<i)) {
          const tip=[0,0,0]; tip[Math.floor(i/2)]=i%2?-4:4;
          rod([0,0,0],tip,.019);
        }
      } else if (['tube2','alu2','alu-connector2'].includes(f.kind)) {
        rod([0,0,0],[f.length+f.adjustment+(f.kind==='tube2'?5:0),0,0],f.kind==='tube2'?.0245:.01);
      } else if (f.kind==='round-tube2') {
        const radius=f.length+f.adjustment+5;
        let last=[0,0,0];
        for (let i=1;i<=16;i++) {
          const angle=i*Math.PI/32;
          const next=[radius*Math.sin(angle),radius*(1-Math.cos(angle)),0];
          rod(last,next,.0245);
          last=next;
        }
      } else if (['panel2','textil2'].includes(f.kind)) {
        const fabric=addMesh(root,geometry('fabric-sheet',()=>new T.BoxGeometry(1,1,.004)),mat);
        fabric.scale.set(f.size[1]/100,f.size[0]/100,1);
      } else if (['slide2','curved-slide2'].includes(f.kind)) {
        let previous=[0,0,0];
        for (let i=1;i<=12;i++) {
          const t=i/12, a=t*Math.PI/2;
          const next=f.kind==='slide2'?[0,-80*t,120*t]:[60*(1-Math.cos(a)),-80*t,60*Math.sin(a)];
          rod(previous,next,.025);
          previous=next;
        }
      } else {
        // The QDF gives the pose but no verified outer envelope for these parts.
        addMesh(root,geometry('fitting-anchor',()=>new T.OctahedronGeometry(.036)),mat);
        rod([0,0,0],[6,0,0],.007);
      }
      return root;
    },
    make(piece, style = '') {
      const root = new T.Group();
      const kind = parts[piece.type]?.group ?? 'joint';
      meshes[kind](root, piece, material(style === 'blocked' ? 'red' : piece.color,style),style);
      root.traverse((obj) => {obj.userData.id=piece.id;});
      return root;
    },
    tubeEnds(piece, ends, style) {
      const root = new T.Group();
      const [a,b] = partPoints(piece).map(world);
      const axis = b.clone().sub(a).normalize();
      const endpoints = [[a,axis],[b,axis.clone().negate()]];
      for (let i=0;i<2;i++) if (ends[i]) {
        const point = endpoints[i][0], direction = endpoints[i][1];
        cylinder(root,point.clone().addScaledVector(direction,-.0245),point.clone().addScaledVector(direction,.032),.0245,material(piece.color,style),true);
      }
      root.traverse((obj) => {obj.userData.id=piece.id;});
      return root;
    },
    dispose() {
      for (const geo of geometries.values()) geo.dispose();
      for (const mat of materials.values()) mat.dispose();
    },
  };
}

export function lighting(scene, shadow) {
  scene.add(new T.HemisphereLight(0xffffff,0x8191a4,2.12));
  const key = new T.DirectionalLight(0xfff7e9,2.1);
  key.position.set(-2,4,3);
  key.castShadow = shadow;
  if (shadow) {
    Object.assign(key.shadow.camera,{left:-2.1,right:2.1,top:2.1,bottom:-2.1,near:.1,far:14});
    key.shadow.mapSize.set(1536,1536);
    key.shadow.normalBias=.013;
    key.shadow.bias=-.00023;
    key.shadow.intensity=.37;
    key.shadow.radius=3;
  }
  scene.add(key,key.target);
  const fill = new T.DirectionalLight(0xffffff,.62);
  fill.position.set(4,2,-5);
  scene.add(fill);
  return key;
}

function buildThumbnails(renderer, library) {
  const scene = new T.Scene();
  lighting(scene,false);
  const camera = new T.OrthographicCamera(-1,1,1,-1,.01,10);
  renderer.setPixelRatio(1);
  renderer.setSize(224,170,false);
  renderer.setClearColor(0x000000,0);
  const urls = {};
  for (const [type, part] of Object.entries(parts)) {
    const cornerIcon=type==='j2corner';
    const o = cornerIcon ? 'X,Y' : part.group === 'joint' ? part.orientations[0] : part.group === 'panel' ? 'XY' : 'X';
    const piece = {id:type,type,p:[0,0,0],o,color:part.color,thumbnail:true};
    const item = library.make(piece);
    if (part.group === 'tube') item.rotation.z=.32;
    if (part.group === 'joint' && !cornerIcon) item.rotation.y=Math.PI;
    scene.add(item);
    const box = new T.Box3().setFromObject(item);
    const center = box.getCenter(new T.Vector3());
    const span = box.getSize(new T.Vector3()).length();
    const angle = cornerIcon ? new T.Vector3(.55,.42,1) : part.group === 'tube' ? new T.Vector3(-.46,.17,1)
      : part.group === 'panel' ? new T.Vector3(.07,.10,1) : new T.Vector3(-.85,.74,1);
    camera.position.copy(center).addScaledVector(angle.normalize(),2);
    camera.lookAt(center);
    const height = part.group === 'tube' ? Math.max(.18,Math.min(.5,span*.86))
      : span*(cornerIcon ? .92 : part.group === 'panel' ? .93 : 1.18);
    camera.left=-height*1.32/2; camera.right=height*1.32/2; camera.top=height/2; camera.bottom=-height/2;
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
    urls[type]=renderer.domElement.toDataURL('image/png');
    scene.remove(item);
  }
  return urls;
}

const shopAngle = new T.Vector3(1,.9,1.15).normalize();
const centralAngle = new T.Vector3(1.12,1.10,1.20).normalize();

function storefrontAwning(pitched=false) {
  const root = new T.Group();
  const makeStripes = (valance) => {
    const canvas = document.createElement('canvas');
    canvas.width=800;
    canvas.height=valance ? 160 : 400;
    const ctx=canvas.getContext('2d');
    for (let i=0;i<10;i++) {
      const x=i*80;
      ctx.fillStyle=i%2 ? '#fff1dc' : '#d82e43';
      if (valance) {
        ctx.beginPath();
        ctx.moveTo(x,0);ctx.lineTo(x+80,0);ctx.lineTo(x+80,114);
        ctx.quadraticCurveTo(x+80,158,x+40,158);
        ctx.quadraticCurveTo(x,158,x,114);ctx.closePath();ctx.fill();
      } else ctx.fillRect(x,0,80,400);
    }
    const texture=new T.CanvasTexture(canvas);
    texture.colorSpace=T.SRGBColorSpace;
    return texture;
  };
  const roof=new T.Mesh(new T.PlaneGeometry(.834,.437),new T.MeshBasicMaterial({
    map:makeStripes(false),side:T.DoubleSide,
  }));
  if (pitched) {
    roof.geometry.dispose();
    roof.geometry=new T.PlaneGeometry(.813,.299);
    roof.rotation.x=Math.PI/4;
    roof.position.set(.8,1.117,1.293);
    const otherSide=new T.Mesh(roof.geometry,roof.material);
    otherSide.rotation.x=-Math.PI/4;
    otherSide.position.set(.8,1.117,1.507);
    root.add(otherSide);
  } else {
    roof.rotation.x=-Math.PI/2;
    roof.position.set(.4,1.028,1.4);
  }
  const front=new T.Mesh(new T.PlaneGeometry(.834,.14),new T.MeshBasicMaterial({
    map:makeStripes(true),side:T.DoubleSide,alphaTest:.35,
  }));
  front.position.set(pitched?.8:.4,.959,pitched?1.626:1.619);
  root.add(roof,front);
  return root;
}

function reserveGrid() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const context=canvas.getContext('2d');
  for (const x of [0,256]) for (const y of [0,256]) {
    context.fillStyle=(x===y) ? '#c4dcd688' : '#d3e5e188';
    context.fillRect(x,y,256,256);
  }
  context.strokeStyle='#527771';
  context.lineWidth=4;
  context.setLineDash([12,10]);
  context.strokeRect(6,6,500,500);
  context.beginPath();
  context.moveTo(256,14);context.lineTo(256,498);
  context.moveTo(14,256);context.lineTo(498,256);context.stroke();
  context.setLineDash([]);
  context.fillStyle='#e8f2ef';
  context.fillRect(98,200,316,111);
  context.textAlign='center';
  context.fillStyle='#244e48';
  context.font='700 46px sans-serif';
  context.fillText('2 × 2 格',256,250);
  context.font='500 27px sans-serif';
  context.fillText('占地示意',256,290);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  const face=new T.Mesh(new T.PlaneGeometry(.80,.80),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}));
  face.rotation.x=-Math.PI/2;
  face.position.set(.8,-.024,.8);
  return face;
}

export class Viewport {
  constructor(host, callbacks) {
    this.host = host;
    this.callbacks = callbacks;
    this.data = {items:[],joints:[],mode:'select'};
    this.library = createLibrary();
    this.renderer = new T.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true});
    this.renderer.toneMapping = T.NoToneMapping;
    this.thumbnails = buildThumbnails(this.renderer,this.library);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.setClearColor(0xdce2eb,1);

    const canvas = this.renderer.domElement;
    canvas.setAttribute('aria-label','可旋转的 3D 搭建画布');
    canvas.setAttribute('role','img');
    canvas.className='scene-canvas';
    const makeHandle=(text, label, style)=>{
      const button=document.createElement('button');
      button.type='button';
      button.className='tube-handle '+style;
      button.textContent=text;
      button.title=label;
      button.setAttribute('aria-label',label);
      button.hidden=true;
      return button;
    };
    this.heightHandle=makeHandle('↕','拖动调整高度','tube-height-handle');
    this.endpointHandles=['A','B'].map((end)=>makeHandle(end,'拖动端点 '+end+' 改变方向','tube-endpoint-handle'));
    this.endpointMenu=document.createElement('div');
    this.endpointMenu.className='endpoint-menu';
    this.endpointMenu.hidden=true;
    const endAction=(label,action)=>{
      const button=document.createElement('button');
      button.type='button';
      button.textContent=label;
      button.className='button';
      button.addEventListener('click',()=>{
        const end=this.activeEnd;
        this.activeEnd=null;this.draw();this.callbacks.endpoint(action,end);
      });
      this.endpointMenu.append(button);
    };
    endAction('立起','stand');
    endAction('＋ 延伸','extend');
    this.handles=[...this.endpointHandles,this.heightHandle];
    this.feedback=document.createElement('div');
    this.feedback.className='drag-feedback';
    this.feedback.hidden=true;
    host.append(canvas,...this.handles,this.endpointMenu,this.feedback);
    this.scene = new T.Scene();
    this.scene.fog = new T.FogExp2(0xdce2eb,.052);
    this.light = lighting(this.scene,true);

    const ground = new T.Mesh(new T.PlaneGeometry(240,240),new T.MeshBasicMaterial({color:0xdbe2ed}));
    ground.rotation.x=-Math.PI/2;
    ground.position.y=-.026;
    const shadow = new T.Mesh(ground.geometry,new T.ShadowMaterial({opacity:.19,color:0x4b576b}));
    shadow.position.y=-.0258;
    shadow.rotation.copy(ground.rotation);
    shadow.receiveShadow=true;
    this.scene.add(ground,shadow);
    this.shadow=shadow;
    const grid = new T.GridHelper(24,120,0x9aa9bc,0x9cacc1);
    grid.position.y=-.025;
    grid.material.transparent=true;
    grid.material.opacity=.31;
    this.gridHeight = {value:1};
    grid.material.onBeforeCompile = (shader) => {
      shader.uniforms.canvasHeight=this.gridHeight;
      shader.fragmentShader='uniform float canvasHeight;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'diffuseColor.a *= 1.0 - smoothstep(0.56,0.93,gl_FragCoord.y/canvasHeight);\n#include <opaque_fragment>',
      );
    };
    grid.material.depthWrite=false;
    this.scene.add(grid);
    this.ground=ground;
    this.grid=grid;

    this.model = new T.Group();
    this.preview = new T.Group();
    this.anchors = new T.Group();
    this.openMarkers=new T.Group();
    this.guides=new T.Group();
    this.nodeGuide=new T.Line(
      new T.BufferGeometry().setAttribute('position',new T.BufferAttribute(new Float32Array(9),3)),
      new T.LineDashedMaterial({color:0x006b83,dashSize:.034,gapSize:.021,depthTest:false,depthWrite:false}),
    );
    this.nodeGuide.visible=false;
    this.nodeGuide.frustumCulled=false;
    this.nodeGuide.renderOrder=11;
    this.scene.add(this.model,this.preview,this.anchors,this.openMarkers,this.guides,this.nodeGuide);
    this.warnMat=new T.MeshBasicMaterial({color:0xc85a10,depthTest:false,depthWrite:false});
    this.dotGeo = new T.SphereGeometry(.0105,12,8);
    this.dotMat = new T.MeshBasicMaterial({color:0x12b197,transparent:true,opacity:.78,depthTest:false,depthWrite:false});
    this.activeDotMat = new T.MeshBasicMaterial({color:0x00836f,depthTest:false,depthWrite:false});
    this.groundPlane = new T.Plane(up,0);
    this.pointer = new T.Vector2();
    this.ray = new T.Raycaster();
    this.camera = new T.OrthographicCamera(-1,1,1,-1,.01,100);
    this.camera.position.copy(defaultAngle).multiplyScalar(3);
    this.controls = new OrbitControls(this.camera,canvas);
    this.controls.maxPolarAngle=Math.PI*.499;
    this.controls.minZoom=.12;
    this.controls.maxZoom=14;
    this.controls.enableDamping=false;
    this.draw = this.draw.bind(this);
    this.controls.addEventListener('change',this.draw);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);

    this.events = new AbortController();
    const listen = (target,type,fn) => target.addEventListener(type,fn,{signal:this.events.signal,capture:true});
    const on = (type,fn) => listen(canvas,type,fn);
    on('pointerdown',(event) => {
      if (event.button===0 && event.isPrimary && this.data.mode==='select') {
        const hit=this.hit(event);
        const part=hit && this.data.items.find(item=>item.id===hit.object.userData.id);
        if (part && (parts[part.type].group==='panel' || part.id===this.selectedPart?.id)) {
          if (this.beginPartDrag(event,event.shiftKey?'height':'plane',hit.point,null,part)) return;
        }
      }
      this.start={x:event.clientX,y:event.clientY,id:event.pointerId,button:event.button};
    });
    on('pointermove',(event) => {
      if (this.drag) {this.updatePartDrag(event); return;}
      if (!event.buttons && this.selectedPart) {
        canvas.style.cursor=this.hit(event)?.object.userData.id===this.selectedPart.id?'grab':'';
      }
      if (event.buttons || this.data.lockedNode || !['build','move'].includes(this.data.mode)) return;
      const {point}=this.locate(event);
      this.callbacks.hover(point);
    });
    on('pointerleave',() => {canvas.style.cursor=''; this.callbacks.hover(null);});
    on('pointercancel',(event) => {this.start=null; if(this.drag?.pointer===event.pointerId) this.cancelPartDrag();});
    on('lostpointercapture',(event) => {if(this.drag?.pointer===event.pointerId) this.cancelPartDrag();});
    on('pointerup',(event) => {
      if (this.finishPartDrag(event)) return;
      const start = this.start;
      this.start = null;
      if (!start || event.pointerId !== start.id || start.button !== 0
        || Math.hypot(event.clientX-start.x,event.clientY-start.y)>6 || this.data.mode === 'pan') return;
      if (['build','move'].includes(this.data.mode)) {
        const {point,nodes}=this.locate(event);
        if (nodes.length && this.data.build && parts[this.data.build.type].group==='tube') this.callbacks.lockNodes(nodes);
        else if (!this.data.lockedNode) this.callbacks.place(point);
      } else {
        const hit = this.hit(event);
        this.callbacks.select(hit?.object.userData.id ?? null);
      }
    });
    on('contextmenu',(event) => event.preventDefault());
    this.handles.forEach((handle,index)=>{
      listen(handle,'pointerdown',(event)=>{
        if (event.button===0 && event.isPrimary) this.beginPartDrag(event,index===2?'height':'endpoint',null,index);
      });
      listen(handle,'pointermove',(event)=>this.updatePartDrag(event));
      listen(handle,'pointerup',(event)=>this.finishPartDrag(event));
      for (const type of ['pointercancel','lostpointercapture']) {
        listen(handle,type,(event)=>{if(this.drag?.pointer===event.pointerId) this.cancelPartDrag();});
      }
    });
    this.endpointHandles.forEach((handle,i)=>listen(handle,'keydown',event=>{
      if (!['Enter',' '].includes(event.key)) return;
      event.preventDefault(); this.activeEnd=i; this.draw(); this.endpointMenu.querySelector('button:not([hidden])')?.focus();
    }));
    listen(this.heightHandle,'keydown',(event)=>{
      if (!this.selectedPart || !['ArrowUp','ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const piece=this.selectedPart;
      const p=[...piece.p];
      p[1]+=event.key==='ArrowUp'?5:-5;
      this.callbacks.movePart(piece.id,{p});
    });
  }

  hit(event) {
    this.setRay(event);
    return this.ray.intersectObjects(this.model.children,true)[0];
  }

  beginPartDrag(event, kind, hitPoint, endIndex, tube=this.selectedPart) {
    if (!tube || this.drag) return false;
    const plane=hitPoint && Math.abs(this.ray.ray.direction.y)>.15
      ? new T.Plane(up,-hitPoint.y) : null;
    const right=new T.Vector3(1,0,0).transformDirection(this.camera.matrixWorld);
    right.y=0;
    right.normalize();
    this.drag={
      tube,kind,plane,hitPoint,right,endIndex,target:event.currentTarget,pointer:event.pointerId,
      x:event.clientX,y:event.clientY,piece:tube,
      turn:kind==='endpoint'?this.turnTargets(tube,endIndex):null,
      units:this.viewHeight/this.camera.zoom/this.height,
      originals:this.model.children.filter((obj)=>obj.userData.id===tube.id),
    };
    this.activeEnd=null;
    this.guides.clear();
    if (kind==='endpoint') {
      const ends=partPoints(tube);
      this.endpointHandles[1-endIndex].classList.add('pivot');
      this.endpointHandles[1-endIndex].textContent='固定';
      for (const {piece} of this.drag.turn.targets) {
        this.marker(this.guides,partPoints(piece)[endIndex],this.dotMat,1.1);
      }
      this.marker(this.guides,ends[1-endIndex],this.activeDotMat,1.6);
    }
    this.draw();
    this.controls.enabled=false;
    this.start=null;
    event.currentTarget.setPointerCapture(event.pointerId);
    return true;
  }

  updatePartDrag(event) {
    const drag=this.drag;
    if (!drag || drag.pointer!==event.pointerId) return;
    const dx=event.clientX-drag.x, dy=event.clientY-drag.y;
    if (!drag.moved && Math.hypot(dx,dy)<3) return;
    drag.moved=true;
    this.host.classList.add('tube-dragging');
    for (const part of drag.originals) part.visible=false;

    const piece=drag.turn?this.rotatedTube(drag,dx,dy):this.translatedPart(drag,event,dx,dy);
    if (piece.o===drag.piece.o && piece.p.every((value,i)=>value===drag.piece.p[i]) && this.preview.children.length) return;
    drag.piece=piece;
    this.ghost(piece,Boolean(placementError(piece,this.data.items)));
  }

  translatedPart(drag,event,dx,dy) {
    let delta;
    if (drag.kind==='height') delta=new T.Vector3(0,-dy*drag.units,0);
    else if (drag.plane) {
      this.setRay(event);
      delta=this.ray.ray.intersectPlane(drag.plane,new T.Vector3())?.sub(drag.hitPoint);
    }
    if (!delta) {
      const depth=new T.Vector3().crossVectors(drag.right,up);
      delta=drag.right.clone().multiplyScalar(dx*drag.units).addScaledVector(depth,dy*drag.units);
    }
    const raw=drag.tube.p.map((origin,i)=>origin+delta.getComponent(i)*100);
    const p=raw.map(n=>Math.round(n/5)*5);
    if (parts[drag.tube.type].group==='panel') {
      if (drag.kind==='height') return {...drag.tube,p:[drag.tube.p[0],Math.max(0,p[1]),drag.tube.p[2]]};
      p[1]=drag.tube.p[1];
      return {...drag.tube,p};
    }
    return this.snapTube({...drag.tube,p},event.pointerType,drag.kind,raw);
  }

  snapTube(piece,pointerType,kind,raw=piece.p) {
    const ends=partPoints({...piece,p:raw});
    const limit=pointerType==='touch'?27:18;
    let best=Infinity, result=piece;
    for (const end of ends) {
      for (const target of this.targets??[]) {
        const delta=target.map((n,i)=>n-end[i]);
        if (delta.some((n,i)=>Math.abs(n)>10 || (kind==='height' && i!==1 && n!==0))) continue;
        const distance=Math.hypot(...delta);
        if (distance>10 || this.screenPoint(end).distanceTo(this.screenPoint(target))>limit || distance>=best) continue;
        const candidate={...piece,p:plus(raw,delta)};
        if (placementError(candidate,this.data.items)) continue;
        best=distance; result=candidate;
      }
    }
    return result;
  }

  marker(group,p,material,scale=1) {
    const mesh=new T.Mesh(this.dotGeo,material);
    mesh.scale.setScalar(scale);
    mesh.position.copy(world(p)); mesh.renderOrder=12;
    group.add(mesh);
    return mesh;
  }

  focusPoint(point) {
    const center=world(point);
    this.focusedPoint=pointKey(point);
    for (const marker of this.openMarkers.children) {
      const focus=marker.userData.key===this.focusedPoint;
      marker.material=focus?this.activeDotMat:this.warnMat;
      marker.scale.setScalar(focus?3.2:1.7);
    }
    this.camera.position.add(center.clone().sub(this.controls.target));
    this.controls.target.copy(center);
    this.controls.update();
    this.draw();
  }

  screenPoint(point) {
    const pos=world(point).project(this.camera);
    return new T.Vector2((pos.x+1)*this.width/2,(1-pos.y)*this.height/2);
  }

  turnTargets(tube,endIndex) {
    const ends=partPoints(tube);
    const pivot=ends[1-endIndex];
    const center=this.screenPoint(pivot);
    const vector=this.screenPoint(ends[endIndex]).sub(center);
    const roofFit=tube.o.startsWith('shop-roof:');
    const candidates=orientations(tube.type).filter((option)=>roofFit||!option.startsWith('shop-roof:'));
    if (roofFit) candidates.sort((a,b)=>Number(b.startsWith('shop-roof:'))-Number(a.startsWith('shop-roof:')));
    const targets=[];
    for (const option of candidates) {
      const end=partPoints({...tube,p:pivot,o:option})[1];
      const heading=this.screenPoint(end).sub(center);
      const prefix=option.startsWith('shop-roof:')?'shop-roof:':'';
      const o=endIndex===0?prefix+opposite(tubeDirection(option)):option;
      const piece={...tube,p:endIndex===0?end:pivot,o};
      if (heading.length()<12 || placementError(piece,this.data.items)) continue;
      targets.push({heading:heading.normalize(),piece});
    }
    return {vector,targets};
  }

  rotatedTube(drag,dx,dy) {
    const vector=drag.turn.vector.clone().add(new T.Vector2(dx,dy));
    if (vector.length()<8) return drag.piece;
    vector.normalize();
    let best=-Infinity;
    let piece=drag.piece;
    for (const target of drag.turn.targets) {
      const score=vector.dot(target.heading);
      if (score>best) {best=score; piece=target.piece;}
    }
    return piece;
  }

  finishPartDrag(event) {
    if (!this.drag || this.drag.pointer!==event.pointerId) return false;
    this.updatePartDrag(event);
    const {tube,piece,moved,endIndex,kind}=this.drag;
    this.cancelPartDrag();
    if (parts[tube.type].group==='panel') this.callbacks.select(tube.id);
    if (!moved && kind==='endpoint') {this.activeEnd=endIndex; this.draw();}
    if (moved && (piece.o!==tube.o || piece.p.some((value,i)=>value!==tube.p[i]))) {
      this.callbacks.movePart(tube.id,{p:piece.p,o:piece.o});
    }
    return true;
  }

  cancelPartDrag() {
    if (!this.drag) return false;
    const {target,pointer,originals}=this.drag;
    this.drag=null;
    this.guides.clear();
    this.endpointHandles.forEach((handle,i)=>{handle.classList.remove('pivot');handle.textContent=i?'B':'A';});
    if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
    for (const part of originals) part.visible=true;
    this.host.classList.remove('tube-dragging');
    this.clearGhost();
    this.controls.enabled=true;
    this.draw();
    return true;
  }

  updateTubeHandles() {
    const piece=this.drag?.piece ?? this.selectedPart;
    this.endpointMenu.hidden=!piece || this.activeEnd==null || !!this.drag;
    if (!piece) {
      for (const handle of this.handles) handle.hidden=true;
      return;
    }
    const corners=partPoints(piece).map(p=>this.screenPoint(p));
    const panel=parts[piece.type].group==='panel';
    const a=corners[0], b=corners[panel?3:1];
    const height=a.clone().add(b).multiplyScalar(.5).add(new T.Vector2(31,-27));
    if (a.distanceTo(b)<30) {a.x-=14; b.x+=14;}
    if (!this.endpointMenu.hidden) {
      this.endpointMenu.firstChild.hidden=['Y','-Y'].includes(tubeDirection(piece.o));
      const position=[a,b][this.activeEnd];
      this.endpointMenu.style.left=Math.max(4,Math.min(position.x-45,this.width-this.endpointMenu.offsetWidth-4))+'px';
      this.endpointMenu.style.top=Math.max(4,Math.min(position.y+23,this.height-48))+'px';
    }
    this.handles.forEach((handle,index)=>{
      const {x,y}=[a,b,height][index];
      const outside=x<0 || x>this.width || y<0 || y>this.height;
      handle.hidden=(panel && index<2) || (outside && this.drag?.target!==handle);
      if (handle.hidden) return;
      const inset=index===2?22:14;
      handle.style.left=Math.max(inset,Math.min(x,this.width-inset))+'px';
      handle.style.top=Math.max(inset,Math.min(y,this.height-inset))+'px';
    });
  }

  resize() {
    const {clientWidth:width,clientHeight:height} = this.host;
    if (!width || !height) return;
    const fitOnAspectChange = this.width && Math.abs(this.width/this.height-width/height)>.12;
    this.width=width; this.height=height;
    this.renderer.setSize(width,height,false);
    this.gridHeight.value=height*this.renderer.getPixelRatio();
    if (!this.viewHeight || fitOnAspectChange) this.fit();
    else this.updateProjection();
  }

  updateProjection() {
    if (!this.height) return;
    const halfW = this.viewHeight*this.width/this.height/2;
    this.camera.left=-halfW; this.camera.right=halfW;
    this.camera.top=this.viewHeight/2; this.camera.bottom=-this.viewHeight/2;
    this.camera.updateProjectionMatrix();
    this.draw();
  }

  fit(pose) {
    const {items,build,lockedNode}=this.data;
    const visible=build && lockedNode ? [...items,{...build,p:lockedNode}] : items;
    const {min,max} = modelBounds(visible);
    if (this.data.fittings?.length) {
      const box=new T.Box3().setFromObject(this.model);
      if (!box.isEmpty()) for (const [i,axis] of ['x','y','z'].entries()) {
        min[i]=Math.min(min[i],box.min[axis]*100);
        max[i]=Math.max(max[i],box.max[axis]*100);
      }
    }
    const center = world(min).add(world(max)).multiplyScalar(.5);
    const isCentral=['central-shop-v2','central-shop-v3'].includes(this.data.layout);
    const isShop=isCentral || this.data.layout==='shop-climb-2x2';
    const angle = isShop && (pose==='iso' || !this.viewHeight) ? (isCentral?centralAngle:shopAngle)
      : poses[pose] ?? this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(center);
    const span = world(max).distanceTo(world(min));
    const distance = Math.max(3.5,span*1.15);
    this.camera.far=Math.max(100,distance+span);
    this.camera.position.copy(center).addScaledVector(angle,distance);
    this.camera.zoom=1;
    this.camera.lookAt(center);
    this.camera.updateMatrixWorld(true);
    const relative = [];
    for (const x of [min[0],max[0]]) for (const y of [min[1],max[1]]) for (const z of [min[2],max[2]]) {
      relative.push(world([x,y,z]).applyMatrix4(this.camera.matrixWorldInverse));
    }
    const projectedW = Math.max(...relative.map((p)=>Math.abs(p.x)))*2+.07;
    const projectedH = Math.max(...relative.map((p)=>Math.abs(p.y)))*2+.07;
    const ratio = this.width && this.height ? this.width/this.height : 1;
    this.viewHeight = Math.max(.68,projectedH/.70,projectedW/(ratio*.76));
    if (this.data.items.length) {
      const screenUp = up.clone().applyQuaternion(this.camera.quaternion);
      const shift = -this.viewHeight*.033;
      this.camera.position.addScaledVector(screenUp,shift);
      this.controls.target.addScaledVector(screenUp,shift);
    }
    this.controls.update();
    this.light.position.copy(center).add(new T.Vector3(-2,4,3));
    this.light.target.position.copy(center);
    this.grid.position.x=Math.round(center.x);
    this.grid.position.z=Math.round(center.z);
    this.updateProjection();
  }

  apply(data) {
    const {items,joints,selected,mode,layer} = data;
    const old = this.data;
    if (this.drag && (old.items!==items || old.selected!==selected || old.mode!==mode)) this.cancelPartDrag();
    if (old.items!==items || old.selected!==selected || old.mode!==mode) this.activeEnd=null;
    this.data=data;
    this.selectedPart=mode==='select' ? items.find(item=>item.id===selected && ['tube','panel'].includes(parts[item.type].group)) : null;
    if (!this.selectedPart) this.renderer.domElement.style.cursor='';
    this.controls.mouseButtons.LEFT=mode === 'pan' ? T.MOUSE.PAN : T.MOUSE.ROTATE;
    this.controls.touches.ONE=mode === 'pan' ? T.TOUCH.PAN : T.TOUCH.ROTATE;

    if (old.items !== items || old.joints !== joints || old.selected !== selected || old.highlight !== data.highlight || old.fittings!==data.fittings) {
      this.model.clear();
      const activeJoints = new Map(joints.map((joint) => [pointKey(joint.socket??joint.p),joint]));
      const styleFor=piece=>data.highlight
        ? (piece.type===data.highlight?'highlighted':'dimmed')
        : (piece.id===selected?'selected':'');
      for (const item of items) if (parts[item.type].group !== 'joint') {
        const style = styleFor(item);
        const mesh = this.library.make(item,style);
        this.model.add(mesh);
        if (parts[item.type].group === 'tube') {
          const points = partPoints(item);
          const open = points.map((point) => !activeJoints.get(pointKey(point))?.type);
          if (open.some(Boolean)) this.model.add(this.library.tubeEnds(item,open,style));
        }
      }
      for (const joint of joints) if (joint.type) {
        this.model.add(this.library.make(joint,styleFor(joint)));
      }
      const folds=roundTextileFolds(data.fittings??[]);
      for (const f of data.fittings??[]) this.model.add(this.library.fitting(f,styleFor({type:fittingKey(f,folds)})));
      this.points = [...new Map(items.flatMap(partPoints).map((p)=>[pointKey(p),p])).values()];
    }

    if (old.items!==items || old.build!==data.build || old.mode!==mode || old.selected!==selected) {
      const ignored=mode==='move'?data.build?.id:this.selectedPart?.id;
      const others=items.filter(item=>item.id!==ignored);
      this.targets=[...new Map(others.filter(item=>parts[item.type].group!=='panel').flatMap(partPoints).map(p=>[pointKey(p),p])).values()];
      this.placementPoints=[...new Map(others.flatMap(partPoints).map(p=>[pointKey(p),p])).values()];
    }
    if (old.items!==items || old.showOpen!==data.showOpen) {
      this.openMarkers.clear();
      if (data.showOpen) for (const joint of joints) if (joint.open) {
        this.marker(this.openMarkers,joint.p,this.warnMat,2.1).userData.key=pointKey(joint.p);
      }
    }
    if (old.items !== items || old.mode !== mode || old.layer !== layer || old.build!==data.build) {
      this.anchors.clear();
      if (['build','move'].includes(mode) && this.points?.length <= 850) {
        for (const point of this.placementPoints ?? []) {
          const marker = new T.Mesh(this.dotGeo,this.dotMat);
          marker.position.copy(world(point)); marker.renderOrder=5;
          this.anchors.add(marker);
        }
      }
      this.groundPlane.constant=-layer*.01;
      this.grid.position.y=layer ? layer*.01 : -.025;
    }
    if (old.items!==items || old.layout!==data.layout) {
      const central=data.layout==='central-shop-v2';
      const showOld=data.layout==='shop-climb-2x2' && [0,40].every((x) =>
        items.some((item)=>item.type==='t35' && item.p[0]===x && item.p[1]===100 && item.p[2]===160 && item.o==='X'));
      const showNew=central && [40,120].every((x)=>[120,160].every((z)=>
        items.some((item)=>item.type==='t25' && item.p[0]===x && item.p[1]===100 && item.p[2]===z
          && item.o==='shop-roof:'+(z===120?'Y+Z':'Y-Z'))));
      if (showOld && !this.awning) { this.awning=storefrontAwning(); this.scene.add(this.awning); }
      if (showNew && !this.pitchedAwning) {
        this.pitchedAwning=storefrontAwning(true);
        this.scene.add(this.pitchedAwning);
      }
      if (central && !this.reserve) { this.reserve=reserveGrid(); this.scene.add(this.reserve); }
      if (this.awning) this.awning.visible=showOld;
      if (this.pitchedAwning) this.pitchedAwning.visible=showNew;
      if (this.reserve) this.reserve.visible=central;
    }
    this.draw();
  }

  clearGhost() {
    for (const mesh of this.hiddenJoints??[]) mesh.visible=true;
    this.hiddenJoints=[];
    this.feedback.hidden=true;
    this.preview.clear();
  }

  ghost(piece, blocked, lockedNode) {
    this.nodeGuide.visible=Boolean(lockedNode);
    if (lockedNode) {
      const [x,y,z]=lockedNode;
      const positions=this.nodeGuide.geometry.getAttribute('position');
      positions.setXYZ(0,x/100,y/100,z/100);
      positions.setXYZ(1,x/100,0,z/100);
      positions.setXYZ(2,x/100,0,0);
      positions.needsUpdate=true;
      this.nodeGuide.computeLineDistances();
    }
    this.clearGhost();
    if (piece) {
      this.preview.add(this.library.make(piece,blocked ? 'blocked' : 'ghost'));
      let connects=false,disconnects=false;
      if (!blocked && parts[piece.type].group==='tube') {
        const previous=this.data.items.find(item=>item.id===piece.id);
        const affected=new Set([...(previous?partPoints(previous):[]),...partPoints(piece)].map(pointKey));
        const next=jointsFor(updateTube(this.data.items,previous,piece));
        for (const key of affected) {
          const before=this.data.joints.find(j=>pointKey(j.p)===key);
          const after=next.find(j=>pointKey(j.p)===key);
          if (before?.type && (after?.type!==before.type || after?.o!==before.o)) {
            const mesh=this.model.children.find(obj=>obj.userData.id===before.id);
            if (mesh) {mesh.visible=false;this.hiddenJoints.push(mesh);}
            if (!after?.type) {this.marker(this.preview,before.p,this.warnMat,1.65);disconnects=true;}
          }
          if (after?.type) {
            if (after.type!==before?.type || after.o!==before?.o) {this.preview.add(this.library.make(after,'ghost'));connects=true;}
            this.marker(this.preview,after.p,this.activeDotMat,1.65);
          }
        }
      }
      const notes=[];
      if (blocked) notes.push('此处无法放置');
      if (connects) notes.push('绿色点将接合');
      if (disconnects) notes.push('橙色点将断开');
      if (notes.length) {this.feedback.textContent=notes.join(' · ');this.feedback.hidden=false;}
      const dot = new T.Mesh(this.dotGeo,this.activeDotMat);
      dot.position.copy(world(piece.p)); dot.renderOrder=13;
      if (lockedNode) dot.scale.setScalar(2.5);
      this.preview.add(dot);
    }
    this.draw();
  }

  setRay(event) {
    const box = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set((event.clientX-box.left)/box.width*2-1, -(event.clientY-box.top)/box.height*2+1);
    this.ray.setFromCamera(this.pointer,this.camera);
  }

  locate(event) {
    this.setRay(event);
    const {build,items}=this.data;
    const tube=build && parts[build.type].group==='tube';
    const near=[];
    for (const point of this.placementPoints ?? []) {
      const projected=world(point).project(this.camera);
      const dx=(projected.x-this.pointer.x)*this.width/2;
      const dy=(projected.y-this.pointer.y)*this.height/2;
      const distance=Math.hypot(dx,dy);
      if (distance<(event.pointerType==='touch'?27:18) && projected.z>=-1 && projected.z<1) {
        near.push({point,distance,depth:projected.z});
      }
    }
    near.sort((a,b)=>a.distance-b.distance || a.depth-b.depth);
    if (near.length) {
      const primary=tube?near.find(candidate=>!placementError({...build,p:candidate.point},items))??near[0]:near[0];
      const nodes=near.filter(candidate=>candidate!==primary).map(candidate=>candidate.point);
      return {point:primary.point,nodes:[primary.point,...nodes]};
    }
    const hit=this.ray.ray.intersectPlane(this.groundPlane,new T.Vector3());
    const p=hit?hit.toArray().map(value=>Math.round(value*20)*5):[0,this.data.layer,0];
    return {point:tube?this.snapTube({...build,p},event.pointerType).p:p,nodes:[]};
  }

  draw() {
    if (this.width && this.height) {
      this.renderer.render(this.scene,this.camera);
      this.updateTubeHandles();
    }
  }

  dispose() {
    this.resizeObserver.disconnect();
    this.events.abort();
    this.controls.dispose();
    this.library.dispose();
    this.dotGeo.dispose();
    this.nodeGuide.geometry.dispose();
    this.nodeGuide.material.dispose();
    this.dotMat.dispose();
    this.activeDotMat.dispose();
    this.warnMat.dispose();
    this.endpointMenu.remove();
    this.feedback.remove();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.shadow.material.dispose();
    this.grid.geometry.dispose();
    this.grid.material.dispose();
    this.light.shadow.dispose();
    const geometries=new Set(), materials=new Set();
    for (const root of [this.awning,this.pitchedAwning,this.reserve]) root?.traverse((item)=>{
      if (!item.isMesh) return;
      geometries.add(item.geometry);
      materials.add(item.material);
    });
    geometries.forEach((geometry)=>geometry.dispose());
    materials.forEach((material)=>{material.map.dispose();material.dispose();});

    this.renderer.dispose();
    for (const handle of this.handles) handle.remove();
    this.renderer.domElement.remove();
  }
}
