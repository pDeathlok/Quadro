import { parts } from './part-catalog.js';

export const inventoryNames = {
  ...Object.fromEntries(Object.entries(parts).filter(([,part])=>!part.external).map(([key,part])=>[key,part.name])),
  wedge45:'45° 斜接头', doubleTube:'双管连接件', clipTube:'开口管夹', t52:'52 cm 直管',
  bowTube:'弧形管', t15a135:'15 cm 特殊管 · 135°', t35a180:'35 cm 特殊管 · 180°',
  p40hole:'40 × 40 洞洞板', tubeScrew:'管螺丝', panelScrew:'板螺丝', key:'装配钥匙',
  proKey:'专业装配钥匙', anchor:'地面固定组件', ringFabric:'圆形织物', roofFabric:'顶篷织物',
  babyRoofFabric:'婴儿球池顶篷', ballRoofFabric:'球池围栏顶篷', swivelJoint:'柔性接头', pegJoint:'单臂插销接头', cableTie:'扎带', playBag:'游戏布袋', wood80:'80 cm 木芯',
  alum75:'75 cm 铝芯', wheel:'多功能轮', wheelLock:'轮锁', wheelBearing:'轮轴承', wheelTread:'轮胎外圈', caster:'橡胶脚轮',
  casterAdapter:'脚轮转接件', linerXS:'XS 泳池内衬', linerS:'S 泳池内衬', linerL:'L 泳池内衬', linerXXL:'XXL 泳池内衬',
  slideBody:'模块滑梯主体', slideFrame:'模块滑梯支撑框组件', slideLongScrew:'滑梯长螺丝', slideConeScrew:'滑梯锥形螺丝', slideMate:'滑梯连接配件',
  slideRunOut:'滑梯出口板', curveSlideBody:'弧形滑梯主体', curveSlideFrame:'弧形滑梯支撑框（管与接头）',
  curveSlideScrews:'弧形滑梯专用螺丝包', integratedSlide:'一体式滑梯', slideExtension:'滑梯延长垫',
  balls:'球池球', babyNet:'婴儿球池网', ballNet:'球池网', cubeCover:'立方体罩布',
  zipCover:'带拉链罩布', clampingStrip:'夹条', textileTriangle:'三角织物', textileSquare:'方形织物',
};
const mdb = (slug) => 'https://quadroworld.com/en/designs/by-product/' + slug;
const shop = (slug) => 'https://quadroshop.com/en/products/' + slug;
const manual = (name,page) => 'https://quadroworld.com/files/manuals/'+name+'.pdf#page='+page;
const legacy = (page) => 'https://quadroworld.com/sites/default/files/media/2019-03/erweiterungen_2018_kl.pdf#page='+page;
const chinaBundles = 'https://www.quadroshop.cn/collections/classic-bundles';
const chinaShop = (slug) => 'https://www.quadroshop.cn/products/' + slug;

const buildKits = [
  ['pyramid','31002','攀爬金字塔','Climbing Pyramid · Classic',manual('Kletterpyramide_Classic',24),
    {j5:3,j4:8,j3:15,j4flat:2,j3flat:6,j2corner:5,t35:64,tubeScrew:132,key:2}],
  ['parkour','31150 / 31100','攀爬跑酷','Climbing Parkour · 含地面固定组件版',manual('Kletterparkour',20),
    {j4:8,j3:12,j3flat:10,j2straight:2,j2corner:10,wedge45:8,doubleTube:2,t15:16,t35:38,p40:2,panelScrew:12,tubeScrew:116,key:2,anchor:1},true,'地面固定组件按说明书作为一组件登记。'],
  ['adventure','31000','探险套装','Adventure · Classic',manual('Adventure_Classic',11),
    {j4:8,j3:4,j3flat:4,j2straight:2,j2corner:14,wedge45:4,p40:8,doubleTube:2,t15:10,t35:34,tubeScrew:92,panelScrew:36,key:2}],
  ['basic','13120','基础搭建套装','Basic · 2025 配件表',manual('Basic',20),
    {j5:2,j4:10,j3:6,j4flat:2,j2straight:5,j3flat:8,j2corner:8,wedge45:4,t15:8,t35:46,p40:4,wheel:4,wheelLock:4,wheelBearing:4,ringFabric:1,tubeScrew:100,panelScrew:12,key:3},false,'说明书封面标 259 件，配件表逐项合计 231 件。'],
  ['basic-259','13120','基础搭建套装','Basic · 259 件旧版','https://www.notice-facile.com/en/manual/1004690/quadro%2Bbasic',
    {j5:2,j4:10,j3:6,j4flat:2,j2straight:5,j3flat:8,j2corner:8,wedge45:4,t15:8,t35:46,p40:4,wheel:4,wheelLock:4,wheelBearing:4,wheelTread:4,ringFabric:1,tubeScrew:116,panelScrew:20,key:3},
    true,'同货号另有 2025 年配件表。此模板适用于带 4 个轮胎外圈、116 枚管螺丝和 20 枚板螺丝的版本。'],
  ['beginner','11010','初学者套装','Beginner · Classic',manual('Beginner_Classic',11),
    {j4:4,j3:6,j3flat:5,j2straight:1,j2corner:5,wedge45:4,t15:8,t35:19,p40:1,tubeScrew:58,panelScrew:4,key:1}],
  ['evolution','14080','进化套装','Evolution (EVO) · Classic',manual('Evolution_Classic',24),
    {j5:4,j4:10,j3:12,j4flat:1,j2straight:4,j3flat:11,j2corner:12,wedge45:4,doubleTube:2,t15:18,t25:4,t35:60,p20:9,p40:8,wheel:2,wheelLock:2,wheelBearing:2,caster:2,casterAdapter:2,tubeScrew:170,panelScrew:72,key:5}],
  ['junior','13820','少年搭建套装','Junior',manual('Junior',20),
    {j5:2,j4:10,j3:6,j4flat:1,j2straight:7,j3flat:10,j2corner:10,wedge45:4,t15:2,t35:66,p40:5,ringFabric:2,tubeScrew:148,panelScrew:22,key:4}],
  ['starter','12840','入门套装','Starter',manual('Starter',20),
    {j5:2,j4:7,j3:6,j3flat:8,j2corner:8,j2straight:3,t35:48,p40:3,ringFabric:1,tubeScrew:100,panelScrew:12,key:2}],
  ['my-first','11960','我的第一套 QUADRO','My First QUADRO',manual('My_First_QUADRO',20),
    {j4:4,j3:7,j3flat:9,j2corner:4,j2straight:1,wedge45:4,t25:4,t35:30,p40:1,tubeScrew:72,panelScrew:4,key:1}],
  ['universal','14830','通用搭建套装','Universal',manual('Universal',20),
    {j5:2,j4:14,j3:8,j4flat:1,j3flat:10,j2corner:10,j2straight:11,wedge45:4,t15:2,t35:81,p40:8,ringFabric:2,roofFabric:1,tubeScrew:176,panelScrew:34,key:5}],
  ['ultimate','16699','旗舰搭建套装','Ultimate',manual('Ultimate',28),
    {j5:4,j4:23,j3:20,j4flat:2,j3flat:18,j2corner:17,j2straight:10,wedge45:8,doubleTube:4,t15:37,t25:4,t35:103,p20:14,p40:16,alum75:2,babyRoofFabric:1,tubeScrew:296,panelScrew:128,key:5}],
  ['furniture-s','50040','家具套装 S','Furniture Kit S · Classic',manual('Moebel_Kit_Classic',16),
    {j5:1,j4:6,j3:9,j3flat:2,j2corner:9,j2straight:1,t15:6,t35:35,p40:3,playBag:1,wood80:1,tubeScrew:82,panelScrew:12,key:1}],
  ['furniture-l','50080','家具套装 L','Furniture Kit L · Classic',manual('Moebel_Kit_Classic',16),
    {j5:4,j4:13,j3:14,j3flat:11,j2corner:13,j2straight:3,t15:23,t35:57,p20:4,p40:4,playBag:1,wood80:1,wheel:1,wheelLock:1,wheelBearing:1,tubeScrew:160,panelScrew:32,key:2}],
  ['expert','30500','专家搭建套装','Expert · 说明书版',manual('Expert',16),
    {j5:2,j4:10,j3:10,j4flat:1,j3flat:8,j2corner:6,j2straight:11,wedge45:4,t15:2,t35:67,p40:5,roofFabric:1,tubeScrew:151,panelScrew:24,key:3}],
];

const contentsOf = (id) => buildKits.find(([key])=>key===id)[5];
buildKits.push(
  ['adventure-home','71012 / 71013 / 71014','探险套装','Adventure · Home',manual('Adventure_Home',24),contentsOf('adventure')],
  ['beginner-home','71002 / 71003 / 71004','初学者套装','Beginner · Home',manual('Beginner_Home',24),contentsOf('beginner')],
  ['evolution-home','71022 / 71023 / 71024','进化套装','Evolution (EVO) · Home',manual('Evolution_Home',40),contentsOf('evolution')],
  ['pyramid-home','71052 / 71053 / 71054','攀爬金字塔','Climbing Pyramid · Home',manual('Kletterpyramide_Home',24),contentsOf('pyramid')],
  ['furniture-s-home','71072 / 71073 / 71074','家具套装 S','Furniture Kit S · Home',manual('Moebel_Kit_Home',44),contentsOf('furniture-s')],
  ['furniture-l-home','71092 / 71093 / 71094','家具套装 L','Furniture Kit L · Home',manual('Moebel_Kit_Home',44),contentsOf('furniture-l')],
);

const extensionKits = [
  ['upgrade','31009','升级套装','Upgrade Kit · 188 件版',legacy(9),
    {j4:6,j3flat:6,j2corner:8,j2straight:4,doubleTube:2,t15:16,t35:13,p20:2,p40:10,tubeScrew:62,panelScrew:56,key:3}],
  ['panel-s','90910 / 71042','面板套装 S','Panel Set S',shop('panel-set-s'),{p40:4,panelScrew:16,key:3}],
  ['panel-l','90913','面板套装 L','Panel Set L',shop('panel-set-l'),{p40:6,panelScrew:24,key:3}],
  ['panel-xxl','90912','面板套装 XXL','Panel Set XXL',shop('panel-set-xxl'),{p40:10,panelScrew:40,key:6}],
  ['half-panel-l','90916','半板套装 L','Half Panel Set L','https://www.quadroshop.cn/products/half-panel-set-l',{p20:6,panelScrew:24,key:3}],
  ['hole-panel-s','90918','洞洞板套装 S','Hole Panel Set S',chinaShop('hole-panel-set-s'),{p40hole:4,panelScrew:16,key:3}],
  ['hole-panel-l','90914','洞洞板套装 L','Hole Panel Set L',shop('hole-panel-set-l'),{p40hole:6,panelScrew:24,key:3}],
  ['hole-panel-xxl','90911','洞洞板套装 XXL','Hole Panel Set XXL',shop('hole-panel-set-xxl'),{p40hole:10,panelScrew:40,key:6}],
  ['curved-tubes','90980','弧形管套装','Curved Tube Set',shop('curved-tube-set'),{bowTube:4,tubeScrew:8,key:1}],
  ['integrated-slide','10040','一体式滑梯','Integrated Slide',shop('integrated-slide'),{integratedSlide:1}],
  ['modular-slide','10010','模块滑梯','Modular Slide · Classic',shop('modular-slide-frame'),
    {slideBody:1,slideRunOut:1,j2corner:2,j2straight:6,t15:4,t35:7,tubeScrew:22,slideLongScrew:2,slideConeScrew:4,slideMate:2,proKey:1},
    true,'支撑框和它内含的螺丝包已拆开统计，不重复计算总成。'],
  ['curved-slide','10020','弧形滑梯','Curved Slide',shop('curved-slide-frame'),
    {curveSlideBody:1,curveSlideFrame:1,slideRunOut:1,tubeScrew:32,panelScrew:2,slideLongScrew:2,slideMate:2,slideConeScrew:4,key:3},false,'螺丝按官方螺丝包（10025）拆开统计。支撑框的 16 根管和 12 个接头未公开规格，暂按组件登记。'],
  ['slip-and-slide','10035','滑梯延长垫','Slip And Slide Extension',shop('slip-and-slide'),{slideExtension:1}],
  ['pool-s','10960','泳池套装 S','Pool S · 04.2022 版',manual('Pool',2),
    {j4:2,j3:6,j3flat:2,j2straight:1,j2corner:8,t15:13,t35:9,t75:3,p20:1,linerS:1,key:3,panelScrew:6,tubeScrew:50}],
  ['pool-l','11670','泳池套装 L','Pool L · 04.2022 版',manual('Pool',2),
    {j4:4,j3:16,j3flat:4,j2straight:4,j2corner:4,t35:42,t75:4,p40:2,linerL:1,wood80:2,key:3,panelScrew:8,tubeScrew:92}],
  ['pool-xxl','11680','泳池套装 XXL','Pool XXL · 04.2022 版',manual('Pool',1),
    {j4:12,j3:20,j2straight:8,j2corner:4,t35:56,t75:6,p40:2,linerXXL:1,ringFabric:2,bowTube:4,key:3,panelScrew:8,tubeScrew:132}],
  ['special','10743','特殊扩展套装','Special Kit',shop('special-kit'),{j2corner:2,j4:2,wedge45:4,t15:6,bowTube:2,tubeScrew:20,key:1}],
  ['ball-pack','12600','500 个球池球','500 Balls',mdb('500-balls'),{balls:500}],
  ['baby-ballcage','10060','婴儿球池','Baby Ballcage · 扩展手册版',legacy(7),
    {j5:1,j4:3,j3:2,j2corner:4,j2straight:5,wedge45:4,t25:4,t35:9,t75:1,cableTie:24,babyNet:1,babyRoofFabric:1,tubeScrew:28,key:3}],
  ['ballcage','11040','球池围栏','Ballcage · 扩展手册版',legacy(7),
    {j4:5,j3:2,j4flat:2,j3flat:4,swivelJoint:6,pegJoint:4,t35:8,t52:2,t75:14,alum75:4,wheelLock:4,cableTie:24,ballNet:1,ballRoofFabric:1,tubeScrew:48,key:1}],
  ['cube-cover','00356','立方体罩布','Cube Cover',shop('cube-cover'),{cubeCover:1}],
  ['home-action','10741','家庭活动扩展','Home Action Kit',shop('home-action-kit'),{p40:9,playBag:1,roofFabric:1,t15:3,j4:2,j4flat:1,j2straight:3,wedge45:4,tubeScrew:6,panelScrew:36,key:1}],
  ['mobil','10390','移动套装','Mobil',shop('mobil'),{wheel:2,caster:2,wheelBearing:2,wheelLock:2,tubeScrew:2,key:1}],
  ['mobil-4','10630','四轮移动套装','Mobil 4',shop('mobil-4'),{wheel:4,wheelBearing:4,wheelLock:4}],
  ['playcube','50127','游戏方舱','PlayCube',mdb('playcube'),{},false,'商品页仅列套装，未公开完整配件表。'],
  ['textile','00350','织物套装','Textile Set',shop('textile-set'),{roofFabric:1,ringFabric:2}],
];

const rows = (entries, category) => entries.map(([id,sku,name,variant,source,contents,complete=true,note=''])=>
  [id,{id,sku,name,variant,source,contents,complete,category,note}]);

const individualKits=Object.fromEntries([...rows(buildKits,'build'),...rows(extensionKits,'extension')]);

const bundleDefinitions = [
  ['pyramid-upgrade','','金字塔＋升级','Climbing Pyramid + Upgrade Kit (CLUP)',{pyramid:1,upgrade:1},'climbing-pyramid-upgrade-kit'],
  ['beginner-evolution','','初学者＋进化','Beginner + Evolution',{beginner:1,evolution:1},'beginner-evolution'],
  ['huge-pyramid','14870','双金字塔＋升级坡道','Huge Pyramid With Ramp',{pyramid:2,upgrade:1},'2x-climbing-pyramid-upgrade-kit'],
  ['super-pyramid','31007','超级攀爬金字塔','Super Climbing Pyramid',{pyramid:2},'2x-climbing-pyramid'],
  ['evolution-slide','25620','进化＋模块滑梯','Evolution + Modular Slide',{evolution:1,'modular-slide':1},'evolution-modular-slide'],
  ['adventure-pyramid','','探险＋金字塔','Adventure + Climbing Pyramid',{adventure:1,pyramid:1},'adventure-climbing-pyramid'],
  ['pyramid-upgrade-slide','14860','双金字塔＋升级＋模块滑梯','Climbing Pyramid + Upgrade Kit + Modular Slide',{pyramid:2,upgrade:1,'modular-slide':1},'climbing-pyramid-upgrade-kit-modular-slide'],
  ['beginner-evolution-slide','','初学者＋进化＋模块滑梯','Beginner + Evolution + Modular Slide',{beginner:1,evolution:1,'modular-slide':1}],
  ['huge-pyramid-slide','','双金字塔＋升级坡道＋模块滑梯','Huge Pyramid With Ramp + Modular Slide',{pyramid:2,upgrade:1,'modular-slide':1},'huge-pyramid-with-ramp-modular-slide'],
  ['beginner-adventure','','初学者＋探险','Beginner + Adventure',{beginner:1,adventure:1}],
  ['double-adventure','','双探险','2x Adventure',{adventure:2}],
  ['adventure-pyramid-slide','','探险＋金字塔＋模块滑梯','Adventure + Climbing Pyramid + Modular Slide',{adventure:1,pyramid:1,'modular-slide':1}],
  ['adventure-slide','','探险＋模块滑梯','Adventure + Modular Slide',{adventure:1,'modular-slide':1}],
  ['evolution-xs','14082','进化＋XS 泳池内衬','Evolution + Pool Liner XS',{evolution:1},'evolution-pool-liner-xs',{linerXS:1}],
  ['double-beginner-adventure','','双初学者＋探险','2x Beginner + Adventure',{beginner:2,adventure:1}],
  ['parkour-pyramid-xl','','跑酷＋双金字塔＋升级＋面板＋滑梯','Climbing Parkour + 2x Climbing Pyramid + Upgrade Kit + Panel Set S + Panel Set XXL + Modular Slide',
    {parkour:1,pyramid:2,upgrade:1,'panel-s':1,'panel-xxl':1,'modular-slide':1},'climbing-parkour-2x-climbing-pyramid-upgrade-kit-panel-set-s-panel-set-xxl-modular-slide'],
];

const bundles = bundleDefinitions.map(([id,sku,name,variant,children,slug,extra])=>{
  const contents={...extra};
  const list=Object.entries(children);
  for (const [key,quantity] of list) {
    for (const [part,n] of Object.entries(individualKits[key].contents)) contents[part]=(contents[part]??0)+n*quantity;
  }
  return [id,{id,sku,name,variant,source:slug?chinaShop(slug):chinaBundles,contents,
    complete:list.every(([key])=>individualKits[key].complete),category:'bundle',
    note:'每套含 '+list.map(([key,quantity])=>quantity+' × '+individualKits[key].name).join('、')+(extra?'、1 × XS 泳池内衬':'')+'。'}];
});

export const kitCatalog = {...individualKits,...Object.fromEntries(bundles)};
