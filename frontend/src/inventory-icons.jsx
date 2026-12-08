import React from 'react';
import { Aperture, Bolt, CircleDot, Disc3, Grid2X2, KeyRound, LockKeyhole, Nut, PackageOpen, Pin, Shapes,
  SquareDashed, Split, TentTree, Unplug, Waves } from 'lucide-react';

const accessories = {
  doubleTube:[Unplug,'连接件'], clipTube:[Pin,'管夹'], swivelJoint:[Split,'转动接头'], pegJoint:[Unplug,'插销'],
  tubeScrew:[Bolt,'管螺丝'], panelScrew:[Nut,'板螺丝'], slideLongScrew:[Bolt,'长螺丝'], slideConeScrew:[Nut,'锥形螺丝'],
  key:[KeyRound,'装配钥匙'], proKey:[KeyRound,'专业装配钥匙'], wheel:[Disc3,'轮组'], wheelLock:[LockKeyhole,'轮锁'],
  wheelBearing:[CircleDot,'轴承'], wheelTread:[CircleDot,'轮胎外圈'], caster:[Aperture,'脚轮'],
  casterAdapter:[Shapes,'脚轮转接件'], anchor:[Pin,'地面固定组件'],
  p40hole:[Grid2X2,'带孔面板'], ringFabric:[CircleDot,'圆形织物'], roofFabric:[TentTree,'顶篷'],
  babyRoofFabric:[TentTree,'顶篷'], ballRoofFabric:[TentTree,'顶篷'],
  balls:[Aperture,'球'], babyNet:[Grid2X2,'围网'], ballNet:[Grid2X2,'围网'],
  linerXS:[Waves,'内衬'], linerS:[Waves,'内衬'],linerL:[Waves,'内衬'],linerXXL:[Waves,'内衬'],
  cubeCover:[SquareDashed,'罩布'], zipCover:[SquareDashed,'罩布'],
};

export function InventoryAccessory({type}) {
  const [Icon,label]=accessories[type] ?? [PackageOpen,'其他配件'];
  return <span data-part-icon={type} className="inventory-icon" title={label} aria-hidden="true"><Icon size={17} strokeWidth={1.8} /></span>;
}
