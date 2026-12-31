import { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, CheckCircle2, PiggyBank, RotateCcw, Save } from 'lucide-react';
import './NextExpensePlanner.css';

type Id = 'inspection' | 'auto-insurance' | 'car-tax' | 'fire-insurance' | 'earthquake' | 'refrigerator' | 'washing' | 'aircon';
type Entry = { due: string; amount: string; reserved: string };
type Storage = Partial<Record<Id, Entry>>;
const STORE = 'kurashi-yoho-next-expense-v1';
const MAX = 1000000000;
const empty: Entry = { due: '', amount: '', reserved: '' };
const items: { id: Id; group: string; name: string; help: string; link: string }[] = [
  { id:'inspection', group:'車', name:'車検', help:'車検証の満了日', link:'/car-inspection-when/' },
  { id:'auto-insurance', group:'車', name:'自動車保険', help:'保険証券の満期日', link:'/car-insurance-renewal/' },
  { id:'car-tax', group:'車', name:'自動車税', help:'納税通知書の支払期限', link:'/car-tax-savings/' },
  { id:'fire-insurance', group:'保険', name:'火災保険', help:'保険証券の満期日', link:'/fire-insurance-renewal/' },
  { id:'earthquake', group:'保険', name:'地震保険', help:'保険証券の満期日', link:'/earthquake-insurance-renewal/' },
  { id:'refrigerator', group:'家電', name:'冷蔵庫', help:'買い替える予定の年月', link:'/refrigerator-lifespan/' },
  { id:'washing', group:'家電', name:'洗濯機', help:'買い替える予定の年月', link:'/washing-machine-lifespan/' },
  { id:'aircon', group:'家電', name:'エアコン', help:'買い替える予定の年月', link:'/aircon-lifespan/' },
];
function number(input: string) {
  if (!/^\d{1,10}$/.test(input)) return null;
  const result = Number(input);
  return Number.isSafeInteger(result) && result <= MAX ? result : null;
}
function selectedFromUrl(): Id {
  const query = new URLSearchParams(window.location.search).get('plan') as Id;
  return items.some(x=>x.id===query) ? query : 'inspection';
}
function savedData(): Storage {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) || '{}') as Record<string, unknown>;
    if(!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const result: Storage = {};
    for(const item of items) {
      const entry = raw[item.id] as Entry | undefined;
      if(!entry || typeof entry !== 'object')continue;
      result[item.id] = {
        due: typeof entry.due==='string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(entry.due) ? entry.due : '',
        amount: typeof entry.amount==='string' && number(entry.amount)!==null ? entry.amount : '',
        reserved: typeof entry.reserved==='string' && number(entry.reserved)!==null ? entry.reserved : '',
      };
    }
    return result;
  }catch { return {}; }
}
function calculate(entry: Entry, today = new Date()) {
  const amount = number(entry.amount);
  const reserved = entry.reserved.trim()===''?0:number(entry.reserved);
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(entry.due);
  if(!match || amount===null || reserved===null)return null;
  const year=Number(match[1]), month=Number(match[2]);
  if(year<2000 || year>2100)return null;
  const months=(year-today.getFullYear())*12+month-today.getMonth()-1;
  const remaining=Math.max(0,amount-reserved);
  return {amount,reserved,months,remaining,monthly:remaining===0?0:Math.ceil(remaining/Math.max(1,months))};
}
const yen=(value:number)=>value.toLocaleString('ja-JP')+'円';
function track(event: string,id: Id) {
  (window as Window & { gtag?: (...args: unknown[])=>void }).gtag?.('event',event,{ planner_category:id,page_path:'/' });
}
export function NextExpensePlanner(){
  useEffect(()=>{if(window.location.hash==='#next-expense')requestAnimationFrame(()=>document.getElementById('next-expense')?.scrollIntoView());},[]);
  const [active,setActive]=useState<Id>(selectedFromUrl);
  const [stored,setStored]=useState<Storage>(savedData);
  const [draft,setDraft]=useState<Entry>(()=>savedData()[selectedFromUrl()]||{...empty});
  const [message,setMessage]=useState('');
  const item=items.find(x=>x.id===active)!;
  const result=calculate(draft);
  function choose(id:Id){setActive(id);setDraft(stored[id]||{...empty});setMessage('');track('planner_category_select',id)}
  function update(key:keyof Entry,value:string){setDraft(current=>({...current,[key]:value}));setMessage('')}
  function save(){
    if(!result){setMessage('予定年月と金額を正しく入力してください。');return}
    const next={...stored,[active]:{...draft}};
    try{localStorage.setItem(STORE,JSON.stringify(next));setStored(next);setMessage('この端末に保存しました。');track('planner_saved',active)}
    catch{setMessage('保存できませんでした。ブラウザーの設定を確認してください。')}
  }
  function clear(){
    if(stored[active]&&!window.confirm(item.name+'の保存データも削除しますか？'))return;
    const next={...stored};delete next[active];
    try{localStorage.setItem(STORE,JSON.stringify(next))}catch{}
    setStored(next);setDraft({...empty});setMessage('この項目をクリアしました。')
  }
  return <section id="next-expense" className="next-expense" aria-labelledby="next-expense-title">
    <div className="next-expense-head">
      <span className="compare-section-kicker">NEXT PAYMENT / FREE TOOL</span>
      <h2 id="next-expense-title">次の出費は、いつ・いくら？</h2>
      <p>車検・保険の更新や家電の買い替え。<strong>次回の年月と必要額</strong>から、毎月いくら準備するかを無料で計算します。</p>
    </div>
    <div className="next-expense-layout">
      <div className="next-expense-form">
        <h3><CalendarDays size={19}/> ① 調べたい項目を選択</h3>
        <div className="next-expense-categories" role="group" aria-label="更新・交換の項目">
          {items.map(x=><button key={x.id} type="button" data-testid={'planner-select-'+x.id} aria-pressed={active===x.id} className={active===x.id?'selected':''} onClick={()=>choose(x.id)}><small>{x.group}</small><span>{x.name}</span>{stored[x.id]&&<CheckCircle2 size={13} aria-label="保存済み"/>}</button>)}
        </div>
        <h3><PiggyBank size={19}/> ② 予定年月と費用を入力</h3>
        <p className="next-expense-hint">選択中：<strong>{item.name}</strong>。{item.help}を確認してください。</p>
        <div className="next-expense-fields">
          <label htmlFor="next-due">次回の予定年月<input id="next-due" type="month" min="2000-01" max="2100-12" value={draft.due} onChange={e=>update('due',e.target.value)} /></label>
          <label htmlFor="next-amount">次回に必要な金額（円）<input id="next-amount" type="number" inputMode="numeric" min="0" max={MAX} step="1" placeholder="実際の見積もり金額" aria-invalid={draft.amount!==''&&number(draft.amount)===null} value={draft.amount} onChange={e=>update('amount',e.target.value)} /></label>
          <label htmlFor="next-reserved">すでに準備した金額（円・任意）<input id="next-reserved" type="number" inputMode="numeric" min="0" max={MAX} step="1" placeholder="0" aria-invalid={draft.reserved!==''&&number(draft.reserved)===null} value={draft.reserved} onChange={e=>update('reserved',e.target.value)} /></label>
        </div>
        <p className="next-expense-small">金額は全国平均などを自動設定しません。契約書・納税通知書・見積もりを優先してください。保存した入力値はこの端末にのみ保管され、GA4へ送信しません。</p>
        <div className="next-expense-actions"><button type="button" onClick={save}><Save size={16}/> この予定を保存</button><button type="button" className="subtle" onClick={clear}><RotateCcw size={15}/> クリア</button></div>
        {message&&<p className="next-expense-message" role="status">{message}</p>}
      </div>
      <aside className="next-expense-result" aria-live="polite">
        <span className="next-expense-kicker">③ 今から準備する目安</span>
        {!result?<div className="next-expense-empty"><CalendarDays size={34}/><strong>予定年月と金額を入れると<br/>ここに結果が出ます</strong><p>登録不要。費用の概算には、自分の見積額を入力してください。</p></div>:<>
          <p className="next-expense-countdown">{result.months<0?'予定年月を過ぎています':result.months===0?'今月が予定月です':'予定月まであと '+result.months+'か月'}</p>
          <div className="next-expense-primary"><span>{result.months<0?'あと必要な金額':'毎月の準備額の目安'}</span><strong data-testid="planner-monthly">{yen(result.months<0?result.remaining:result.monthly)}</strong><small>{result.months<0?'契約先に期限と支払い方法を確認してください。':result.months===0?'今月中に準備する場合の残額です。':'月単位で割り、1円単位で切り上げています。'}</small></div>
          <div className="next-expense-breakdown"><p>予定額 <b>{yen(result.amount)}</b></p><p>準備済み <b>{yen(result.reserved)}</b></p><p>不足額 <b>{yen(result.remaining)}</b></p></div>
        </>}
        <a className="next-expense-link" href={item.link} onClick={()=>track('planner_guide_click',active)}>{item.name}の確認方法・詳しい計算 <ArrowRight size={17}/></a>
        <small className="next-expense-disclaimer">契約条件や満期日は必ず公式書類で確認してください。家電の交換時期は予測であり、実際の故障時期は確定できません。</small>
      </aside>
    </div>
  </section>;
}
