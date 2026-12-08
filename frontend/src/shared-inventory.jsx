import React,{useState} from 'react';
import {inventoryPartName,summarizeInventory} from './kit-inventory.js';

export function ChooseInventory({options,unreadable,onChoose,busy}) {
  const [index,setIndex]=useState(0);
  const value=options[index].value;
  const stock=summarizeInventory(value.kitInventory,value.inventory);
  return <main className="workshop-loading inventory-choice">
    <h1>选择工坊共用的库存</h1>
    <p>选择最符合实物的一份历史记录，所有方案都将使用这份数量。</p>
    {unreadable?.length>0 && <p>以下方案暂时无法读取：{unreadable.join('、')}。可从其余记录中选择。</p>}
    <select aria-label="库存来源" value={index} onChange={e=>setIndex(Number(e.target.value))}>
      {options.map((option,i)=><option key={i} value={i}>{option.titles.join('、')}</option>)}
    </select>
    <div className="inventory-comparison">
      <p>{Object.entries(value.kitInventory.quantities).map(([id,n])=>stock.records[id].name+' × '+n).join('、') || '尚未登记套装'}</p>
      <details><summary>查看配件与散件</summary>
        {Object.entries(stock.total).map(([key,n])=><p key={key}>{inventoryPartName(key)} · 共 {n} 件，其中散件 {value.inventory[key]??0} 件</p>)}
        {Object.keys(stock.total).length===0 && <p>还没有配件数量记录。</p>}
      </details>
    </div>
    <button type="button" className="button primary" disabled={busy} onClick={()=>onChoose(value)}>采用这份库存</button>
  </main>;
}
