import { kitCatalog, inventoryNames } from './kit-catalog.js';
import { parts } from './part-catalog.js';

export const MAX_KITS = 999;
const MAX_PART_QTY = 9999;

export function customPartKey(name) {
  const clean = name.normalize('NFKC').trim().replace(/\s+/g,' ').slice(0,60);
  if (!clean) return '';
  const match = Object.entries(inventoryNames).find(([, value]) => value.normalize('NFKC').toLowerCase() === clean.toLowerCase());
  return match ? match[0] : 'other:' + clean;
}

export const inventoryPartName = (key) => inventoryNames[key] ?? key.slice(6);
export const validPartKey = (key) => Object.hasOwn(inventoryNames,key) ||
  (key.startsWith('other:') && key.length <= 66 && key.slice(6).trim().length > 0);

export function readLooseParts(value) {
  return Object.fromEntries(Object.entries(value ?? {}).filter(([key,n]) =>
    validPartKey(key) && Number.isInteger(n) && n >= 0 && n <= MAX_PART_QTY
  ).slice(0,400));
}

export function readKitInventory(raw) {
  const custom = {};
  const overrides = {};
  const quantities = {};
  for (const [id,value] of Object.entries(raw?.custom ?? {}).slice(0,150)) {
    if (!/^custom:[a-z0-9-]{1,68}$/i.test(id) || typeof value?.name !== 'string' || !value.name.trim()) continue;
    const contents = readLooseParts(value.contents);
    custom[id] = {
      id, name:value.name.trim().slice(0,80), sku:typeof value.sku==='string'?value.sku.trim().slice(0,40):'',
      contents, complete:Boolean(value.complete === true && Object.values(contents).some((n)=>n>0)), category:'custom',
    };
  }
  for (const [id,value] of Object.entries(raw?.overrides ?? {})) {
    if (!Object.hasOwn(kitCatalog,id) || !value || typeof value !== 'object') continue;
    const contents=readLooseParts(value.contents);
    overrides[id]={contents,complete:Boolean(value.complete === true && Object.values(contents).some((n)=>n>0))};
  }
  for (const [id,n] of Object.entries(raw?.quantities ?? {})) {
    if ((Object.hasOwn(kitCatalog,id)||Object.hasOwn(custom,id)) && Number.isInteger(n) && n>0 && n<=MAX_KITS) quantities[id]=n;
  }
  return {custom,overrides,quantities};
}

export function kitRecords(state) {
  return {
    ...Object.fromEntries(Object.entries(kitCatalog).map(([id,kit])=>[id,{...kit,...state.overrides[id]}])),
    ...state.custom,
  };
}

export function summarizeInventory(state, loose) {
  const records = kitRecords(state);
  const fromKits = {};
  const purchased = Object.entries(state.quantities);
  let boxCount = 0;
  let incomplete = 0;
  for (const [id,quantity] of purchased) {
    const kit = records[id];
    if (!kit) continue;
    boxCount+=quantity;
    if (!kit.complete) incomplete++;
    for (const [key,count] of Object.entries(kit.contents)) {
      fromKits[key]=(fromKits[key]??0)+count*quantity;
    }
  }
  const total={...fromKits};
  for (const [key,count] of Object.entries(loose)) total[key]=(total[key]??0)+count;
  return {records,fromKits,total,boxCount,incomplete};
}

export function shortageFor(key, needed, summary) {
  if (parts[key]?.external) return 0;
  const known = summary.total[key] ?? 0;
  if (known>=needed) return 0;
  if (summary.incomplete) return null;
  if (summary.boxCount || Object.hasOwn(summary.total,key)) return needed-known;
  return 0;
}
