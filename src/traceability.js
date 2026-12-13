// ─── TRACEABILITY / RECALL MODULE ───────────────────────────────────────────
// Finished product lot codes, packaging material lots, ship log and trace report.
// All new data is ADDED alongside existing records; nothing existing is renamed or removed.
import { useState, useMemo } from "react";

// ─── shared little styles (mirrors App.js look) ─────────────────────────────
const inp = (x={})=>({ width:"100%", background:"rgba(255,255,255,0.06)", border:"1px solid rgba(255,255,255,0.13)", borderRadius:6, color:"#F5EDD8", padding:"8px 12px", fontSize:13, outline:"none", fontFamily:"inherit", boxSizing:"border-box", ...x });
const lbl = { fontSize:11, color:"rgba(255,255,255,0.42)", textTransform:"uppercase", letterSpacing:"0.09em", display:"block", marginBottom:5 };
const mkBtn=(bg,x={})=>({ background:bg, color:"#fff", border:"none", borderRadius:6, padding:"9px 20px", fontSize:13, fontWeight:700, cursor:"pointer", fontFamily:"inherit", letterSpacing:"0.04em", ...x });
const ghost=(x={})=>({ background:"transparent", border:"1px solid rgba(255,255,255,0.15)", borderRadius:6, color:"rgba(255,255,255,0.55)", cursor:"pointer", fontFamily:"inherit", fontSize:12, padding:"6px 14px", ...x });
const GOLD="#D4A853", PURPLE="#A855F7", ORANGE="#C8702A", GREEN="#3DAA6A", RED="#E8531A", TEAL="#1AB8CF";
const today = () => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }; // local date, not UTC
const esc = s => String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

export const PACK_SUPPLIERS = ["Donald Palmer","Soestern","Customer-supplied"];
export const SHIP_METHODS = ["Customer pickup","Our delivery","Freight / LTL","Parcel (UPS/FedEx)","Transfer (Mello Joy)","Other"];

// ─── NUMBERING ──────────────────────────────────────────────────────────────
// Highest number already used anywhere, so new numbers never restart.
export function maxNumber(orders, field){
  let max=0;
  (orders||[]).forEach(o=>{
    const vals = field==="po" ? [o.poNumber] : (o.products||[]).map(p=>p.batchNumber);
    vals.forEach(v=>{ const m=String(v||"").match(/(\d+)\s*$/); if(m) max=Math.max(max,parseInt(m[1],10)); });
  });
  return max;
}

// ─── DATES / CODES ──────────────────────────────────────────────────────────
export function normDate(d){
  if(!d) return "";
  const s=String(d).trim();
  let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if(m) return `${m[1]}-${m[2].padStart(2,"0")}-${m[3].padStart(2,"0")}`;
  m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/); if(m){ const y=m[3].length===2?"20"+m[3]:m[3]; return `${y}-${m[1].padStart(2,"0")}-${m[2].padStart(2,"0")}`; }
  const t=new Date(s); return isNaN(t)?"":t.toISOString().slice(0,10);
}
export function julian(dateStr){
  const d=normDate(dateStr); if(!d) return "";
  const [y,m,dd]=d.split("-").map(Number);
  const doy=Math.round((Date.UTC(y,m-1,dd)-Date.UTC(y,0,0))/86400000);
  return `${String(y).slice(-2)}${String(doy).padStart(3,"0")}`;
}
export function addMonths(dateStr, n=12){
  const d=normDate(dateStr); if(!d) return "";
  const [y,m,dd]=d.split("-").map(Number);
  const t=new Date(Date.UTC(y,m-1+n,dd)); return t.toISOString().slice(0,10);
}
const batchDigits = b => { const m=String(b||"").match(/(\d+)\s*$/); return m?m[1].padStart(4,"0"):"0000"; };
const LETTERS="ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

// Every finished code already in use (main runs + extra runs)
export function allCodes(orders){
  const set=new Set();
  (orders||[]).forEach(o=>Object.values(o.steps||{}).forEach(s=>{
    if(s&&s.finishedCode) set.add(s.finishedCode);
    (s&&s.extraRuns||[]).forEach(r=>r.finishedCode&&set.add(r.finishedCode));
  }));
  return set;
}
export function makeCode(packDate, batchNumber, taken){
  const base=`${julian(packDate||today())}-${batchDigits(batchNumber)}`;
  for(const L of LETTERS){ const c=base+L; if(!taken.has(c)){ taken.add(c); return c; } }
  const c=base+"Z"+Date.now()%100; taken.add(c); return c;
}
// Give codes to the main run and any extra run that doesn't have one yet. Never changes an existing code.
export function assignPackagingCodes(stepData, prod, orders){
  const taken=allCodes(orders);
  const out={...stepData};
  if(!out.finishedCode) out.finishedCode=makeCode(out.pkgDate, prod.batchNumber, taken);
  const fillQty=(lots,units)=>(lots||[]).map(l=>(l.qtyUsed===""||l.qtyUsed==null)&&units?{...l,qtyUsed:String(units)}:l);
  out.packLots=fillQty(out.packLots,out.unitsProduced);
  out.extraRuns=(out.extraRuns||[]).map(r=>{ const rr={...r,packLots:fillQty(r.packLots,r.unitsProduced)}; return rr.finishedCode?rr:{...rr, finishedCode:makeCode(rr.pkgDate, prod.batchNumber, taken)}; });
  if(!out.sourceBatch) out.sourceBatch=prod.batchNumber;
  return out;
}

// ─── INDEX: every finished run, with links back and forward ─────────────────
export function buildRuns(orders){
  const runs=[];
  (orders||[]).forEach(po=>(po.products||[]).forEach((prod,li)=>{
    const s=(po.steps||{})[`${prod.id}_packaging`]; if(!s) return;
    const base={ po, prod, line:li+1, step:s, sourceBatch:s.sourceBatch||prod.batchNumber, customerBoxCode:s.customerBoxCode||"" };
    runs.push({ ...base, key:`${po.id}_${prod.id}_main`, code:s.finishedCode||"", backfilled:!!s.codeBackfilled,
      packDate:normDate(s.pkgDate||s.packDate||(s.completedAt||"").slice(0,10)), bestBefore:s.bestBefore||"",
      units:s.unitsProduced||s.unitsProd||"", packLots:s.packLots||[], legacyMaterial:s.packagingMaterial||s.packMaterial||"",
      materialCodes:(s.materialCodes||[]).filter(c=>!(s.packLots||[]).some(l=>l.materialCode===c)) });
    (s.extraRuns||[]).forEach((r,ri)=>runs.push({ ...base, key:`${po.id}_${prod.id}_r${ri}`, code:r.finishedCode||"", backfilled:false,
      packDate:normDate(r.pkgDate), bestBefore:r.bestBefore||"", units:r.unitsProduced||"", packLots:r.packLots||[],
      customerBoxCode:r.customerBoxCode||base.customerBoxCode, legacyMaterial:"", materialCodes:[] }));
  }));
  return runs;
}

// Find the production line a batch number refers to (old batch numbers can repeat, so prefer the same order, then closest earlier date)
function resolveBatch(orders, batch, run){
  if(!batch) return null;
  if(batch===run.prod.batchNumber) return { po:run.po, prod:run.prod };
  const inSame=(run.po.products||[]).find(p=>p.batchNumber===batch); if(inSame) return { po:run.po, prod:inSame };
  let best=null;
  (orders||[]).forEach(po=>(po.products||[]).forEach(p=>{
    if(p.batchNumber!==batch) return;
    const rd=normDate(((po.steps||{})[`${p.id}_roast`]||{}).roastDate||po.date);
    if(run.packDate && rd && rd>run.packDate) return;
    if(!best||rd>best.rd) best={po,prod:p,rd};
  }));
  return best;
}

// All coffee/ingredient bags behind a run: roast, grind and blend steps of the line and of its source batch
export function coffeeSources(orders, receiving, run){
  const lines=[{po:run.po,prod:run.prod,why:"This line"}];
  if(run.sourceBatch && run.sourceBatch!==run.prod.batchNumber){
    const src=resolveBatch(orders, run.sourceBatch, run);
    if(src) lines.push({...src, why:`Source batch ${run.sourceBatch}`});
  }
  const out=[];
  lines.forEach(({po,prod,why})=>{
    ["roast","grinding","blending"].forEach(st=>{
      const s=(po.steps||{})[`${prod.id}_${st}`]; if(!s) return;
      const bags=(s.selectedBags||[]);
      const list = bags.length?bags:(st==="roast"?(prod.plannedBags||[]).map(b=>({...b,planned:true})):[]);
      list.forEach(b=>{
        const recs=(receiving||[]).filter(r=>r.origin===b.origin&&r.bagMarks===b.bagMarks);
        out.push({ step:st, why, batch:prod.batchNumber, poNumber:po.poNumber, stepDate:normDate(s.roastDate||s.grindDate||s.blendDate||(s.completedAt||"").slice(0,10)),
          origin:b.origin, bagMarks:b.bagMarks, bagsUsed:b.bagsUsed, planned:!!b.planned,
          receipts:recs.map(r=>({date:r.date,supplier:r.supplier,deliveryOrder:r.deliveryOrder,qty:r.qtyBags})) });
      });
    });
  });
  return out;
}

export function shipmentsFor(orders, code){
  const out=[];
  (orders||[]).forEach(po=>(po.shipments||[]).forEach(sh=>(sh.items||[]).forEach(it=>{
    if(it.code===code) out.push({ ...sh, poNumber:po.poNumber, qty:it.qty });
  })));
  return out;
}

export function searchRuns(orders, receiving, query){
  const q=String(query||"").trim().toUpperCase(); if(!q) return [];
  const runs=buildRuns(orders);
  return runs.filter(r=>{
    const hay=[r.code,r.prod.batchNumber,r.sourceBatch,r.po.poNumber,r.bestBefore,r.packDate,r.po.customer,r.prod.productName,r.customerBoxCode,r.legacyMaterial,
      ...r.packLots.flatMap(l=>[l.lotCode,l.materialCode,l.supplierLot,l.supplier,l.item]), ...(r.materialCodes||[]),
      ...coffeeSources(orders,receiving,r).flatMap(b=>[b.bagMarks,b.origin,...b.receipts.map(x=>x.deliveryOrder)]),
      ...(r.po.shipments||[]).filter(sh=>(sh.items||[]).some(i=>i.code===r.code)).flatMap(sh=>[sh.customerPO,sh.customer])];
    return hay.some(v=>v&&String(v).toUpperCase().includes(q));
  });
}

// ─── HISTORY BACKFILL ───────────────────────────────────────────────────────
// Returns only the orders that change, with codes added to past packaging steps (marked as backfilled).
export function backfillOrders(orders){
  const taken=allCodes(orders);
  const todo=[];
  orders.forEach(po=>(po.products||[]).forEach((prod,li)=>{
    const key=`${prod.id}_packaging`; const s=(po.steps||{})[key];
    if(s && !s.finishedCode) todo.push({po,prod,key,li,date:normDate(s.pkgDate||s.packDate||(s.completedAt||"").slice(0,10)||po.date)});
  }));
  todo.sort((a,b)=>(a.date||"").localeCompare(b.date||"")||String(a.po.createdAt||a.po.id).localeCompare(String(b.po.createdAt||b.po.id))||a.li-b.li);
  const changed=new Map();
  todo.forEach(t=>{
    const po=changed.get(t.po.id)||JSON.parse(JSON.stringify(t.po));
    po.steps[t.key]={ ...po.steps[t.key], finishedCode:makeCode(t.date, t.prod.batchNumber, taken), codeBackfilled:true, codeBackfilledAt:new Date().toISOString(),
      sourceBatch:po.steps[t.key].sourceBatch||t.prod.batchNumber };
    changed.set(t.po.id, po);
  });
  return { count:todo.length, orders:[...changed.values()] };
}
export const countMissingCodes = orders => buildRuns(orders).filter(r=>!r.code).length;

// ─── PACKAGING MATERIALS & DELIVERY LOTS ────────────────────────────────────
// Rows in the packaging_lots table are either a material (kind:"material") — what the bag/film is —
// or a delivery lot of a material — which delivery it came from. Lot code: MATERIAL-YYMM + letter, e.g. DS5LBKM-2607A.
export const isMaterial = r => r && r.kind==="material";
export const materialsOf = rows => (rows||[]).filter(isMaterial).sort((a,b)=>String(a.code).localeCompare(String(b.code)));
export const lotsOf = rows => (rows||[]).filter(r=>!isMaterial(r));
export const cleanCode = c => String(c||"").toUpperCase().replace(/\s+/g,"").replace(/[^A-Z0-9\-]/g,"");
export function nextMaterialLotCode(rows, materialCode, dateStr){
  const d=normDate(dateStr)||today();
  const base=`${cleanCode(materialCode)}-${d.slice(2,4)}${d.slice(5,7)}`;
  const taken=new Set(lotsOf(rows).map(l=>l.lotCode));
  for(const L of LETTERS){ if(!taken.has(base+L)) return base+L; }
  return base+"Z"+Date.now()%100;
}
// Every use of a lot across all packaging runs, with units used
export function lotUses(orders, lotId){
  const out=[];
  buildRuns(orders).forEach(r=>r.packLots.forEach(l=>{ if(l.lotId===lotId) out.push({ run:r, qty:Number(l.qtyUsed)||0 }); }));
  return out;
}
export function lotOnHand(lot, orders){
  const used=lotUses(orders, lot.id).reduce((s,u)=>s+u.qty,0);
  const adj=(lot.adjustments||[]).reduce((s,a)=>s+(Number(a.qty)||0),0);
  const received=Number(lot.unitsReceived ?? lot.qty)||0;
  return { received, used, adj, onHand: received+adj-used, countNeeded: !!lot.qtyUnknown };
}
// Kept for older callers
export const nextPackLotCode = (rows, dateStr) => nextMaterialLotCode(rows, "PK", dateStr);

function printLotLabels(lot, count){
  const n=Math.max(1,Math.min(200,parseInt(count,10)||1));
  const one=`<div class="lbl"><div class="code">${esc(lot.lotCode)}</div><div class="mat">${esc(lot.materialName||"")}</div>
    <div class="meta">Received ${esc(lot.date)} · ${esc(lot.supplier||"")}${lot.supplierLot?` · Supplier lot ${esc(lot.supplierLot)}`:""}</div></div>`;
  const html=`<!DOCTYPE html><html><head><title>${esc(lot.lotCode)} labels</title><style>
    @page{margin:10mm}body{font-family:Arial,sans-serif;margin:0}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
    .lbl{border:2px solid #000;border-radius:4px;padding:6mm;page-break-inside:avoid;height:58mm;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center}
    .code{font-family:monospace;font-size:30px;font-weight:700;letter-spacing:1px}.mat{font-size:16px;margin-top:4px}.meta{font-size:11px;color:#333;margin-top:6px}
    </style></head><body><div class="grid">${Array(n).fill(one).join("")}</div><script>window.onload=()=>window.print()<\/script></body></html>`;
  const old=document.getElementById("__lot_print__"); if(old) old.remove();
  const f=document.createElement("iframe"); f.id="__lot_print__"; f.style.cssText="position:fixed;top:-9999px;left:-9999px;width:900px;height:600px;border:none;";
  document.body.appendChild(f); f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(()=>f.remove(),10000);
}

// ═══ UI ═════════════════════════════════════════════════════════════════════

// Picker for packaging lots used in a run, with units used from each
function LotPicker({ value, onChange, packLots, orders, defaultQty }){
  const lots=lotsOf(packLots).filter(l=>l.status!=="Used up");
  const sel=value||[];
  return (
    <div>
      <select style={inp()} value="" onChange={e=>{
        const l=lots.find(x=>String(x.id)===e.target.value); if(!l) return;
        if(!sel.find(s=>s.lotId===l.id)) onChange([...sel,{lotId:l.id,lotCode:l.lotCode,materialCode:l.materialCode||"",item:l.materialName||l.item||"",supplier:l.supplier,supplierLot:l.supplierLot||"",qtyUsed:defaultQty||""}]);
      }}>
        <option value="">— Pick the packaging lot written on the case —</option>
        {lots.map(l=>{ const oh=lotOnHand(l,orders).onHand; return <option key={l.id} value={l.id} disabled={!!sel.find(s=>s.lotId===l.id)}>{l.lotCode} · {l.materialName||l.item} · {oh} on hand</option>; })}
      </select>
      {lots.length===0 && <div style={{ fontSize:11, color:RED, marginTop:5 }}>No packaging lots received yet. Log them in the Packaging Materials tab first.</div>}
      {sel.length>0 && <div style={{ display:"flex", flexDirection:"column", gap:5, marginTop:7 }}>
        {sel.map(s=><div key={s.lotId} style={{ display:"flex", alignItems:"center", gap:10, background:`${GOLD}14`, border:`1px solid ${GOLD}55`, borderRadius:6, padding:"5px 10px", fontSize:12, color:"#F5EDD8" }}>
          <b style={{ color:GOLD, fontFamily:"monospace" }}>{s.lotCode}</b><span style={{ flex:1 }}>{s.item}</span>
          <label style={{ ...lbl, margin:0 }}>Units used</label>
          <input style={inp({width:80,padding:"3px 6px"})} inputMode="decimal" placeholder={defaultQty?String(defaultQty):"units"} value={s.qtyUsed??""} onChange={e=>onChange(sel.map(x=>x.lotId===s.lotId?{...x,qtyUsed:e.target.value}:x))}/>
          <button onClick={()=>onChange(sel.filter(x=>x.lotId!==s.lotId))} style={{ background:"none", border:"none", color:RED, cursor:"pointer" }}>✕</button>
        </div>)}
      </div>}
    </div>
  );
}

// Extra traceability inputs shown inside the Packaging step form (new and edit)
export function PackagingTracePanel({ data, set, prod, po, orders, packLots }){
  const batches=useMemo(()=>{
    const list=[];
    (orders||[]).forEach(o=>(o.products||[]).forEach(p=>{ if(p.batchNumber && (o.steps||{})[`${p.id}_roast`]) list.push({b:p.batchNumber,label:`${p.batchNumber} · ${p.productName} · ${o.poNumber} ${o.customer} (${normDate((o.steps[`${p.id}_roast`]||{}).roastDate||o.date)})`, date:o.date}); }));
    return list.sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,150);
  },[orders]);
  const preview=data.finishedCode || makeCode(data.pkgDate||today(), prod.batchNumber, allCodes(orders));
  const runs=data.extraRuns||[];
  const setRun=(i,k,v)=>set("extraRuns",runs.map((r,idx)=>idx===i?{...r,[k]:v}:r));
  return (
    <div style={{ marginBottom:14, padding:13, background:`${GOLD}0F`, border:`1px solid ${GOLD}40`, borderRadius:9 }}>
      <div style={{ display:"flex", alignItems:"center", gap:12, flexWrap:"wrap", marginBottom:12 }}>
        <div style={{ fontSize:11, color:GOLD, textTransform:"uppercase", letterSpacing:"0.08em", fontWeight:700 }}>🏷 Finished Product Lot Code</div>
        <div style={{ fontFamily:"monospace", fontSize:20, fontWeight:700, color:"#F5EDD8", background:"rgba(0,0,0,0.35)", padding:"4px 12px", borderRadius:6, letterSpacing:"0.06em" }}>{preview}</div>
        <div style={{ fontSize:11, color:"rgba(255,255,255,0.45)" }}>{data.finishedCode?"Assigned — print this on every unit":"Assigned when you save (pack date + batch)"}</div>
      </div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(230px,1fr))", gap:"12px 15px" }}>
        <div>
          <label style={lbl}>Coffee came from (roast batch)</label>
          <select style={inp()} value={data.sourceBatch||prod.batchNumber||""} onChange={e=>set("sourceBatch",e.target.value)}>
            <option value={prod.batchNumber}>This line — {prod.batchNumber}</option>
            {batches.filter(x=>x.b!==prod.batchNumber).map((x,i)=><option key={x.b+i} value={x.b}>{x.label}</option>)}
          </select>
        </div>
        <div>
          <label style={lbl}>Customer-supplied box / pkg code</label>
          <input style={inp()} value={data.customerBoxCode||""} onChange={e=>set("customerBoxCode",e.target.value)} placeholder="Code printed on their boxes (if any)"/>
        </div>
        <div style={{ gridColumn:"1/-1" }}>
          <label style={lbl}>Packaging lots used (food-contact)</label>
          <LotPicker value={data.packLots} onChange={v=>set("packLots",v)} packLots={packLots} orders={orders} defaultQty={data.unitsProduced}/>
        </div>
      </div>

      <div style={{ marginTop:14 }}>
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between" }}>
          <div style={{ fontSize:11, color:"rgba(255,255,255,0.5)" }}>Packed this batch on another day or into another size? Add a run — it gets its own code.</div>
          <button onClick={()=>set("extraRuns",[...runs,{pkgDate:today(),unitsProduced:"",bestBefore:addMonths(today(),12),packLots:[],customerBoxCode:""}])} style={ghost({fontSize:11,padding:"4px 11px",color:GOLD,borderColor:`${GOLD}66`})}>+ Add pack run</button>
        </div>
        {runs.map((r,i)=>(
          <div key={i} style={{ marginTop:9, padding:11, background:"rgba(255,255,255,0.03)", border:"1px solid rgba(255,255,255,0.1)", borderRadius:8 }}>
            <div style={{ display:"flex", justifyContent:"space-between", marginBottom:8 }}>
              <div style={{ fontSize:12, color:GOLD, fontWeight:700 }}>Run {i+2} · <span style={{ fontFamily:"monospace" }}>{r.finishedCode||"code assigned on save"}</span></div>
              {!r.finishedCode && <button onClick={()=>set("extraRuns",runs.filter((_,x)=>x!==i))} style={{ background:"none", border:"none", color:RED, cursor:"pointer" }}>✕</button>}
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))", gap:"10px 12px" }}>
              <div><label style={lbl}>Pack date</label><input type="date" style={inp()} value={r.pkgDate||""} disabled={!!r.finishedCode} onChange={e=>setRun(i,"pkgDate",e.target.value)}/></div>
              <div><label style={lbl}>Units</label><input style={inp()} inputMode="decimal" value={r.unitsProduced||""} onChange={e=>setRun(i,"unitsProduced",e.target.value)}/></div>
              <div><label style={lbl}>Best before</label><input type="date" style={inp()} value={r.bestBefore||""} onChange={e=>setRun(i,"bestBefore",e.target.value)}/></div>
              <div><label style={lbl}>Size / note</label><input style={inp()} value={r.note||""} onChange={e=>setRun(i,"note",e.target.value)}/></div>
              <div style={{ gridColumn:"1/-1" }}><label style={lbl}>Packaging lots used</label><LotPicker value={r.packLots} onChange={v=>setRun(i,"packLots",v)} packLots={packLots} orders={orders} defaultQty={r.unitsProduced}/></div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Read-only summary inside a completed Packaging step
export function PackagingTraceSummary({ data }){
  if(!data) return null;
  const runs=[{label:"Run 1",finishedCode:data.finishedCode,pkgDate:data.pkgDate,unitsProduced:data.unitsProduced,bestBefore:data.bestBefore,packLots:data.packLots},...(data.extraRuns||[]).map((r,i)=>({label:`Run ${i+2}`,...r}))];
  return (
    <div style={{ marginTop:10, padding:"9px 11px", background:`${GOLD}0C`, border:`1px solid ${GOLD}33`, borderRadius:7 }}>
      {(data.materialCodes||[]).filter(c=>!(data.packLots||[]).some(l=>l.materialCode===c)).map(c=><div key={c} style={{ fontSize:11, color:GOLD, marginBottom:4 }}>Packaging material <b style={{ fontFamily:"monospace" }}>{c}</b> <span style={{ color:"rgba(255,255,255,0.45)" }}>(delivery not recorded)</span></div>)}
      {data.sourceBatch && <div style={{ fontSize:11, color:"rgba(255,255,255,0.5)", marginBottom:6 }}>Coffee from batch <b style={{ color:PURPLE }}>{data.sourceBatch}</b>{data.customerBoxCode&&<> · Customer box code <b style={{ color:"#F5EDD8" }}>{data.customerBoxCode}</b></>}</div>}
      {runs.map((r,i)=>(
        <div key={i} style={{ display:"flex", gap:12, flexWrap:"wrap", alignItems:"center", fontSize:12, padding:"3px 0" }}>
          <span style={{ fontFamily:"monospace", fontWeight:700, fontSize:14, color:r.finishedCode?"#F5EDD8":"rgba(255,255,255,0.3)" }}>{r.finishedCode||"no code yet"}</span>
          <span style={{ color:"rgba(255,255,255,0.5)" }}>{r.pkgDate||""} · {r.unitsProduced||"?"} units · best by {r.bestBefore||"—"}</span>
          {(r.packLots||[]).map(l=><span key={l.lotId} style={{ color:GOLD, fontSize:11 }}><b style={{ fontFamily:"monospace" }}>{l.lotCode}</b> {l.item}{l.qtyUsed?` × ${l.qtyUsed}`:""}</span>)}
        </div>
      ))}
    </div>
  );
}

// Shipments section inside a Production Order
export function ShipmentsPanel({ po, onSave }){
  const runs=buildRuns([po]).filter(r=>r.code);
  const [form,setForm]=useState(null);
  const ships=po.shipments||[];
  const start=()=>setForm({ id:Date.now(), date:today(), customer:po.customer||"", customerPO:"", method:"", carrierRef:"", loadedBy:"", notes:"", items:runs.map(r=>({code:r.code,product:r.prod.productName,qty:""})) });
  const save=()=>{
    const items=form.items.filter(i=>Number(i.qty)>0);
    if(!items.length) return alert("Enter a quantity for at least one lot code.");
    if(!form.loadedBy) return alert("Enter who loaded the order.");
    onSave([...ships,{...form,items}]); setForm(null);
  };
  return (
    <div style={{ marginTop:6, border:`1px solid ${TEAL}40`, borderRadius:12, overflow:"hidden" }}>
      <div style={{ background:`${TEAL}12`, padding:"11px 18px", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
        <div style={{ fontSize:14, fontWeight:700, color:TEAL }}>🚚 Shipments ({ships.length})</div>
        {!form && <button onClick={start} disabled={!runs.length} style={ghost({fontSize:11,padding:"5px 12px",color:TEAL,borderColor:`${TEAL}66`,opacity:runs.length?1:0.4})}>+ Record shipment</button>}
      </div>
      <div style={{ padding:"12px 18px" }}>
        {!runs.length && <div style={{ fontSize:12, color:"rgba(255,255,255,0.35)" }}>Complete a Packaging step first — shipments are recorded by finished lot code.</div>}
        {ships.map(sh=>(
          <div key={sh.id} style={{ fontSize:12, padding:"7px 0", borderBottom:"1px solid rgba(255,255,255,0.06)", display:"flex", gap:12, flexWrap:"wrap", alignItems:"center" }}>
            <b>{sh.date}</b><span>{sh.customer}</span><span style={{ color:TEAL }}>Cust PO {sh.customerPO||"—"}</span><span>{sh.method}</span>
            <span style={{ color:"rgba(255,255,255,0.5)" }}>loaded by {sh.loadedBy}</span>
            {sh.items.map(i=><span key={i.code} style={{ fontFamily:"monospace", color:GOLD }}>{i.code} × {i.qty}</span>)}
            <button onClick={()=>{ if(window.confirm("Delete this shipment record?")) onSave(ships.filter(s=>s.id!==sh.id)); }} style={{ marginLeft:"auto", background:"none", border:"none", color:RED, cursor:"pointer", fontSize:11 }}>Delete</button>
          </div>
        ))}
        {form && (
          <div style={{ marginTop:8 }}>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(170px,1fr))", gap:"11px 14px", marginBottom:11 }}>
              <div><label style={lbl}>Ship / pickup date</label><input type="date" style={inp()} value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></div>
              <div><label style={lbl}>Customer</label><input style={inp()} value={form.customer} onChange={e=>setForm({...form,customer:e.target.value})}/></div>
              <div><label style={lbl}>Customer's PO #</label><input style={inp()} value={form.customerPO} onChange={e=>setForm({...form,customerPO:e.target.value})}/></div>
              <div><label style={lbl}>How it left</label><select style={inp()} value={form.method} onChange={e=>setForm({...form,method:e.target.value})}><option value="">— select —</option>{SHIP_METHODS.map(m=><option key={m}>{m}</option>)}</select></div>
              <div><label style={lbl}>Carrier / tracking / driver</label><input style={inp()} value={form.carrierRef} onChange={e=>setForm({...form,carrierRef:e.target.value})}/></div>
              <div><label style={lbl}>Loaded by *</label><input style={inp()} value={form.loadedBy} onChange={e=>setForm({...form,loadedBy:e.target.value})}/></div>
            </div>
            <label style={lbl}>Quantity shipped per lot code</label>
            {form.items.map((it,i)=>(
              <div key={it.code} style={{ display:"flex", gap:10, alignItems:"center", marginBottom:6 }}>
                <span style={{ fontFamily:"monospace", color:GOLD, minWidth:120 }}>{it.code}</span>
                <span style={{ fontSize:12, color:"rgba(255,255,255,0.55)", flex:1 }}>{it.product}</span>
                <input style={inp({width:90})} inputMode="decimal" placeholder="units" value={it.qty} onChange={e=>setForm({...form,items:form.items.map((x,j)=>j===i?{...x,qty:e.target.value}:x)})}/>
              </div>
            ))}
            <div style={{ marginTop:8 }}><label style={lbl}>Notes</label><input style={inp()} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})}/></div>
            <div style={{ display:"flex", gap:10, marginTop:12 }}>
              <button onClick={save} style={mkBtn(TEAL,{padding:"8px 20px",fontSize:12})}>Save shipment</button>
              <button onClick={()=>setForm(null)} style={ghost()}>Cancel</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── PACKAGING MATERIALS: materials list + deliveries (lots) with counts ─────
const ADJ_REASONS=["Physical count correction","Damaged / thrown out","Returned to supplier","Used outside the CRM","Other"];
const th={ padding:"6px 8px", borderBottom:"1px solid rgba(255,255,255,0.1)", textAlign:"left", color:"rgba(255,255,255,0.4)", fontWeight:400 };
const td={ padding:"7px 8px", verticalAlign:"top" };

function MaterialsList({ materials, lots, onSave, onUpdate, onDelete }){
  const [d,setD]=useState({ code:"", name:"", notes:"" });
  const [editId,setEditId]=useState(null); const [ed,setEd]=useState({});
  const add=()=>{
    const code=cleanCode(d.code);
    if(!code||!d.name) return alert("Material code and description are required.");
    if(materials.some(m=>m.code===code)) return alert(`${code} is already on the list.`);
    onSave({ kind:"material", id:Date.now(), code, name:d.name, notes:d.notes, foodContact:"Yes", active:true, createdAt:new Date().toISOString() });
    setD({ code:"", name:"", notes:"" });
  };
  return (
    <div style={{ marginBottom:26 }}>
      <div style={{ fontSize:14, fontWeight:700, color:GOLD, marginBottom:4 }}>Materials list</div>
      <div style={{ fontSize:12, color:"rgba(255,255,255,0.45)", marginBottom:10 }}>The bags and film themselves (food contact), not the labels. One code per item — it never changes.</div>
      <div style={{ display:"grid", gridTemplateColumns:"160px 1fr 1fr auto", gap:10, alignItems:"end", marginBottom:10 }}>
        <div><label style={lbl}>Material code *</label><input style={inp()} value={d.code} placeholder="DS5LBKM" onChange={e=>setD({...d,code:e.target.value})}/></div>
        <div><label style={lbl}>What it is *</label><input style={inp()} value={d.name} placeholder="5 lb kraft bag" onChange={e=>setD({...d,name:e.target.value})}/></div>
        <div><label style={lbl}>Notes</label><input style={inp()} value={d.notes} onChange={e=>setD({...d,notes:e.target.value})}/></div>
        <button onClick={add} style={mkBtn(GOLD,{padding:"8px 16px",fontSize:12})}>+ Add</button>
      </div>
      {materials.length>0 && <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
        <thead><tr>{["Code","What it is","Notes","Deliveries",""].map(h=><th key={h} style={th}>{h}</th>)}</tr></thead>
        <tbody>{materials.map(m=>{
          const n=lots.filter(l=>l.materialCode===m.code).length;
          if(editId===m.id) return <tr key={m.id}><td style={td}><b style={{ fontFamily:"monospace" }}>{m.code}</b></td>
            <td style={td}><input style={inp({padding:"4px 8px"})} value={ed.name||""} onChange={e=>setEd({...ed,name:e.target.value})}/></td>
            <td style={td}><input style={inp({padding:"4px 8px"})} value={ed.notes||""} onChange={e=>setEd({...ed,notes:e.target.value})}/></td><td style={td}>{n}</td>
            <td style={td}><button onClick={()=>{onUpdate(ed);setEditId(null);}} style={ghost({padding:"2px 8px",fontSize:11,color:GOLD})}>Save</button> <button onClick={()=>setEditId(null)} style={ghost({padding:"2px 8px",fontSize:11})}>Cancel</button></td></tr>;
          return <tr key={m.id} style={{ borderBottom:"1px solid rgba(255,255,255,0.05)", opacity:m.active===false?0.45:1 }}>
            <td style={{ ...td, fontFamily:"monospace", fontWeight:700, color:GOLD }}>{m.code}</td><td style={td}>{m.name}</td><td style={td}>{m.notes}</td><td style={td}>{n}</td>
            <td style={{ ...td, whiteSpace:"nowrap" }}>
              <button onClick={()=>{setEditId(m.id);setEd(m);}} style={ghost({padding:"2px 8px",fontSize:11})}>Edit</button>{" "}
              <button onClick={()=>onUpdate({...m,active:m.active===false})} style={ghost({padding:"2px 8px",fontSize:11})}>{m.active===false?"Reactivate":"Retire"}</button>{" "}
              <button disabled={n>0} title={n?"Has deliveries — retire it instead":""} onClick={()=>{ if(window.confirm(`Delete material ${m.code}?`)) onDelete(m.id); }} style={ghost({padding:"2px 8px",fontSize:11,color:RED,opacity:n?0.3:1})}>Delete</button>
            </td></tr>;
        })}</tbody>
      </table>}
    </div>
  );
}

const LOT_EMPTY={ date:today(), materialCode:"", supplier:"", unitsReceived:"", cases:"", supplierLot:"", invoice:"", letterOnFile:"", notes:"" };
export function PackagingMaterialsLog({ lots:rows, orders, onSave, onUpdate, onDelete, tableMissing }){
  const [d,setD]=useState(LOT_EMPTY);
  const [flash,setFlash]=useState(null);
  const [open,setOpen]=useState({});          // per-lot panel: {id: "adjust"|"labels"|"edit"|"uses"}
  const [form,setForm]=useState({});
  const [showEmpty,setShowEmpty]=useState(false);
  if(tableMissing) return <SetupNotice what="packaging_lots"/>;
  const materials=materialsOf(rows), lots=lotsOf(rows);
  const activeMats=materials.filter(m=>m.active!==false);
  const mat=materials.find(m=>m.code===d.materialCode);
  const preview=d.materialCode?nextMaterialLotCode(rows,d.materialCode,d.date):"";
  const save=()=>{
    if(!d.materialCode) return alert("Pick the material.");
    if(!(Number(d.unitsReceived)>0)) return alert("Enter how many units (bags/pieces) came in.");
    const rec={ kind:"lot", id:Date.now(), date:d.date, materialCode:d.materialCode, materialName:mat?.name||"", lotCode:nextMaterialLotCode(rows,d.materialCode,d.date),
      supplier:d.supplier, supplierLot:d.supplierLot, unitsReceived:Number(d.unitsReceived), cases:d.cases, invoice:d.invoice, letterOnFile:d.letterOnFile, notes:d.notes,
      adjustments:[], status:"Active", createdAt:new Date().toISOString() };
    onSave(rec); setFlash(rec); setD({...LOT_EMPTY,date:today()});
  };
  const F=(k,label,extra={})=>(<div><label style={lbl}>{label}</label><input style={inp()} {...extra} value={d[k]} onChange={e=>setD({...d,[k]:e.target.value})}/></div>);
  const toggle=(id,what,init={})=>{ setOpen(o=>({...o,[id]:o[id]===what?null:what})); setForm(f=>({...f,[id]:init})); };
  const fv=(id,k)=>(form[id]||{})[k]??"";
  const setF=(id,k,v)=>setForm(f=>({...f,[id]:{...(f[id]||{}),[k]:v}}));

  const rowsShown=lots.map(l=>({ l, c:lotOnHand(l,orders) })).filter(x=>showEmpty || x.c.onHand>0 || x.l.status!=="Used up")
    .sort((a,b)=>String(b.l.date).localeCompare(String(a.l.date)));

  return (
    <div>
      <MaterialsList materials={materials} lots={lots} onSave={onSave} onUpdate={onUpdate} onDelete={onDelete}/>

      <div style={{ fontSize:14, fontWeight:700, color:GOLD, marginBottom:4 }}>Receive a delivery</div>
      <div style={{ fontSize:12, color:"rgba(255,255,255,0.45)", marginBottom:10 }}>Each delivery gets its own lot code. Write it on every case (or print labels) before the cases go on the shelf.</div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))", gap:"12px 16px", marginBottom:12 }}>
        {F("date","Date received",{type:"date"})}
        <div><label style={lbl}>Material *</label>
          <select style={inp()} value={d.materialCode} onChange={e=>setD({...d,materialCode:e.target.value})}>
            <option value="">— select —</option>{activeMats.map(m=><option key={m.id} value={m.code}>{m.code} · {m.name}</option>)}
          </select>
          {activeMats.length===0 && <div style={{ fontSize:11, color:RED, marginTop:4 }}>Add materials to the list above first.</div>}
        </div>
        <div><label style={lbl}>Supplier</label><input list="pk-suppliers" style={inp()} value={d.supplier} onChange={e=>setD({...d,supplier:e.target.value})}/><datalist id="pk-suppliers">{PACK_SUPPLIERS.map(x=><option key={x} value={x}/>)}</datalist></div>
        {F("unitsReceived","Units received (bags/pieces) *",{inputMode:"decimal"})}
        {F("cases","Number of cases")}
        {F("supplierLot","Supplier lot # (if on case)")}
        {F("invoice","PO / invoice / packing slip #")}
        <div><label style={lbl}>Food-contact letter / COA on file</label><select style={inp()} value={d.letterOnFile} onChange={e=>setD({...d,letterOnFile:e.target.value})}><option value="">— select —</option>{["Yes","No","Requested"].map(x=><option key={x}>{x}</option>)}</select></div>
        <div style={{ gridColumn:"1/-1" }}>{F("notes","Notes")}</div>
      </div>
      <div style={{ display:"flex", alignItems:"center", gap:14, flexWrap:"wrap" }}>
        <button onClick={save} style={mkBtn(GOLD)}>Save delivery</button>
        {preview && <span style={{ fontSize:12, color:"rgba(255,255,255,0.5)" }}>Lot code will be <b style={{ fontFamily:"monospace", fontSize:15, color:"#F5EDD8" }}>{preview}</b></span>}
      </div>
      {flash && <div style={{ marginTop:12, padding:12, border:`1px solid ${GREEN}66`, borderRadius:8, background:`${GREEN}12`, display:"flex", gap:12, alignItems:"center", flexWrap:"wrap" }}>
        <span style={{ color:GREEN }}>✓ Saved.</span><span>Write <b style={{ fontFamily:"monospace", fontSize:18 }}>{flash.lotCode}</b> on every case.</span>
        <button onClick={()=>printLotLabels(flash, flash.cases||1)} style={ghost({fontSize:12,color:GOLD,borderColor:`${GOLD}66`})}>🏷 Print {flash.cases||1} label{(Number(flash.cases)||1)!==1?"s":""}</button>
        <button onClick={()=>setFlash(null)} style={{ background:"none", border:"none", color:"rgba(255,255,255,0.4)", cursor:"pointer", marginLeft:"auto" }}>✕</button>
      </div>}

      <div style={{ marginTop:26, display:"flex", alignItems:"center", gap:12 }}>
        <div style={{ fontSize:14, fontWeight:700, color:GOLD }}>Packaging lots on hand</div>
        <label style={{ fontSize:12, color:"rgba(255,255,255,0.5)", display:"flex", gap:6, alignItems:"center", marginLeft:"auto" }}><input type="checkbox" checked={showEmpty} onChange={e=>setShowEmpty(e.target.checked)}/> Show used-up lots</label>
      </div>
      <div style={{ overflowX:"auto", marginTop:8 }}>
        <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
          <thead><tr>{["Lot code","Material","Received","Supplier / lot","Received","Used","Adj.","On hand",""].map((h,i)=><th key={i} style={th}>{h}</th>)}</tr></thead>
          <tbody>
            {rowsShown.length===0 && <tr><td colSpan={9} style={{ ...td, color:"rgba(255,255,255,0.3)", padding:20, textAlign:"center" }}>No packaging lots yet.</td></tr>}
            {rowsShown.map(({l,c})=>{
              const uses=lotUses(orders,l.id);
              return [
              <tr key={l.id} style={{ borderBottom:"1px solid rgba(255,255,255,0.05)", opacity:l.status==="Used up"?0.5:1 }}>
                <td style={{ ...td, fontFamily:"monospace", color:GOLD, fontWeight:700, fontSize:13 }}>{l.lotCode}</td>
                <td style={td}>{l.materialName||l.item}</td><td style={td}>{l.date}</td>
                <td style={td}>{l.supplier}{l.supplierLot?<div style={{ color:"rgba(255,255,255,0.45)" }}>lot {l.supplierLot}</div>:null}</td>
                <td style={td}>{c.countNeeded?"?":c.received}</td>
                <td style={td}><button onClick={()=>toggle(l.id,"uses")} style={{ background:"none", border:"none", color:"#F5EDD8", cursor:"pointer", textDecoration:"underline dotted", padding:0 }}>{c.used}</button></td>
                <td style={td}>{c.adj>0?"+":""}{c.adj||""}</td>
                <td style={{ ...td, fontWeight:700, color:c.countNeeded?GOLD:c.onHand<=0?RED:c.onHand<c.received*0.15?GOLD:GREEN }}>{c.countNeeded?"count needed":c.onHand}</td>
                <td style={{ ...td, whiteSpace:"nowrap" }}>
                  <button onClick={()=>toggle(l.id,"adjust",{mode:"count",qty:"",reason:ADJ_REASONS[0],notes:""})} style={ghost({padding:"2px 8px",fontSize:11})}>⚖ Adjust</button>{" "}
                  <button onClick={()=>toggle(l.id,"labels",{count:l.cases||1})} style={ghost({padding:"2px 8px",fontSize:11})}>🏷 Labels</button>{" "}
                  <button onClick={()=>toggle(l.id,"edit",{...l})} style={ghost({padding:"2px 8px",fontSize:11})}>Edit</button>{" "}
                  <button onClick={()=>onUpdate({...l,status:l.status==="Used up"?"Active":"Used up"})} style={ghost({padding:"2px 8px",fontSize:11})}>{l.status==="Used up"?"Reopen":"Used up"}</button>{" "}
                  <button disabled={uses.length>0} title={uses.length?"Used in packaging runs — can't delete":""} onClick={()=>{ if(window.confirm(`Delete ${l.lotCode}?`)) onDelete(l.id); }} style={ghost({padding:"2px 8px",fontSize:11,color:RED,opacity:uses.length?0.3:1})}>Delete</button>
                </td>
              </tr>,
              open[l.id] && <tr key={l.id+"x"}><td colSpan={9} style={{ padding:"10px 12px", background:"rgba(255,255,255,0.03)" }}>
                {open[l.id]==="adjust" && <div style={{ display:"flex", gap:10, alignItems:"flex-end", flexWrap:"wrap" }}>
                  <div><label style={lbl}>How</label><select style={inp({width:200})} value={fv(l.id,"mode")} onChange={e=>setF(l.id,"mode",e.target.value)}><option value="count">I counted — set on hand to</option><option value="delta">Add / remove units (+ / −)</option></select></div>
                  <div><label style={lbl}>{fv(l.id,"mode")==="count"?"Units counted":"Units (+ / −)"}</label><input style={inp({width:110})} inputMode="decimal" value={fv(l.id,"qty")} onChange={e=>setF(l.id,"qty",e.target.value)}/></div>
                  <div><label style={lbl}>Reason</label><select style={inp({width:220})} value={fv(l.id,"reason")} onChange={e=>setF(l.id,"reason",e.target.value)}>{ADJ_REASONS.map(x=><option key={x}>{x}</option>)}</select></div>
                  <div style={{ flex:1, minWidth:160 }}><label style={lbl}>Notes / by</label><input style={inp()} value={fv(l.id,"notes")} onChange={e=>setF(l.id,"notes",e.target.value)}/></div>
                  <button onClick={()=>{
                    const q=Number(fv(l.id,"qty")); if(fv(l.id,"qty")===""||isNaN(q)) return alert("Enter a number.");
                    const delta=fv(l.id,"mode")==="count"?q-c.onHand:q; if(!delta && !l.qtyUnknown) return alert("That matches what's on hand — nothing to adjust.");
                    onUpdate({...l,qtyUnknown:fv(l.id,"mode")==="count"?false:l.qtyUnknown,adjustments:[...(l.adjustments||[]),{date:today(),qty:delta,reason:fv(l.id,"reason"),notes:fv(l.id,"notes"),at:new Date().toISOString()}]});
                    setOpen(o=>({...o,[l.id]:null}));
                  }} style={mkBtn(GOLD,{padding:"8px 16px",fontSize:12})}>Save adjustment</button>
                  {(l.adjustments||[]).length>0 && <div style={{ width:"100%", fontSize:11, color:"rgba(255,255,255,0.5)", marginTop:6 }}>
                    {(l.adjustments||[]).map((a,i)=><div key={i}>{a.date} · {a.qty>0?"+":""}{a.qty} · {a.reason}{a.notes?` · ${a.notes}`:""}</div>)}
                  </div>}
                </div>}
                {open[l.id]==="labels" && <div style={{ display:"flex", gap:10, alignItems:"flex-end" }}>
                  <div><label style={lbl}>How many labels (one per case)</label><input style={inp({width:120})} inputMode="numeric" value={fv(l.id,"count")} onChange={e=>setF(l.id,"count",e.target.value)}/></div>
                  <button onClick={()=>printLotLabels(l,fv(l.id,"count"))} style={mkBtn(GOLD,{padding:"8px 16px",fontSize:12})}>🖨 Print labels</button>
                </div>}
                {open[l.id]==="edit" && <div>
                  <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))", gap:8 }}>
                    {[["date","Date received"],["supplier","Supplier"],["unitsReceived","Units received"],["cases","Cases"],["supplierLot","Supplier lot #"],["invoice","Invoice #"],["letterOnFile","Letter on file"],["notes","Notes"]].map(([k,t])=>
                      <div key={k}><label style={lbl}>{t}</label><input style={inp({padding:"5px 8px"})} value={fv(l.id,k)} onChange={e=>setF(l.id,k,e.target.value)}/></div>)}
                  </div>
                  <div style={{ fontSize:11, color:"rgba(255,255,255,0.4)", marginTop:6 }}>The lot code ({l.lotCode}) and material can't be changed once saved, because they may already be written on cases.</div>
                  <button onClick={()=>{ const f=form[l.id]; onUpdate({...l,...f,unitsReceived:Number(f.unitsReceived)||0,lotCode:l.lotCode,materialCode:l.materialCode,id:l.id}); setOpen(o=>({...o,[l.id]:null})); }} style={mkBtn(GOLD,{padding:"7px 16px",fontSize:12,marginTop:8})}>Save</button>
                </div>}
                {open[l.id]==="uses" && <div style={{ fontSize:12 }}>
                  {uses.length?uses.map((u,i)=><div key={i}><span style={{ fontFamily:"monospace", color:GOLD }}>{u.run.code||"(no code)"}</span> · {u.run.prod.productName} · {u.run.po.customer} · {u.run.po.poNumber} · packed {u.run.packDate} · <b>{u.qty||"?"}</b> units</div>)
                    :<span style={{ color:"rgba(255,255,255,0.4)" }}>Not used in any packaging run yet.</span>}
                </div>}
              </td></tr>];
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── SHIP LOG (all shipments across orders) ─────────────────────────────────
export function ShipLog({ orders, onOpenPO }){
  const rows=[];
  orders.forEach(po=>(po.shipments||[]).forEach(sh=>rows.push({...sh,po})));
  rows.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const needShip=orders.filter(po=>buildRuns([po]).some(r=>r.code&&!r.backfilled) && !(po.shipments||[]).length);
  return (
    <div>
      <div style={{ fontSize:13, color:"rgba(255,255,255,0.5)", marginBottom:14 }}>Whoever loads the order records the shipment inside the Production Order (🚚 Shipments section). This tab shows every shipment in one place.</div>
      {needShip.length>0 && <div style={{ marginBottom:16, padding:12, border:`1px solid ${GOLD}44`, borderRadius:9, background:`${GOLD}0C` }}>
        <div style={{ fontSize:12, color:GOLD, fontWeight:700, marginBottom:6 }}>Packed but no shipment recorded ({needShip.length})</div>
        <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>{needShip.slice(0,40).map(po=><button key={po.id} onClick={()=>onOpenPO(po.id)} style={ghost({fontSize:11,padding:"4px 10px",color:GOLD,borderColor:`${GOLD}55`})}>{po.poNumber} · {po.customer}</button>)}</div>
      </div>}
      {rows.length===0 ? <div style={{ padding:36, textAlign:"center", color:"rgba(255,255,255,0.25)", border:"1px dashed rgba(255,255,255,0.08)", borderRadius:10 }}>No shipments recorded yet.</div> :
      <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
        <thead><tr style={{ color:"rgba(255,255,255,0.4)", textAlign:"left" }}>{["Date","Customer","Cust PO #","Our PO","Lot codes × qty","How","Carrier / ref","Loaded by"].map(h=><th key={h} style={{ padding:"6px 8px", borderBottom:"1px solid rgba(255,255,255,0.1)" }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map(r=>(
          <tr key={r.id} style={{ borderBottom:"1px solid rgba(255,255,255,0.05)" }}>
            <td style={{ padding:"7px 8px" }}>{r.date}</td><td style={{ padding:"7px 8px" }}>{r.customer}</td><td style={{ padding:"7px 8px", color:TEAL }}>{r.customerPO}</td>
            <td style={{ padding:"7px 8px" }}><button onClick={()=>onOpenPO(r.po.id)} style={{ background:"none", border:"none", color:PURPLE, cursor:"pointer", padding:0 }}>{r.po.poNumber}</button></td>
            <td style={{ padding:"7px 8px", fontFamily:"monospace", color:GOLD }}>{r.items.map(i=>`${i.code} × ${i.qty}`).join(", ")}</td>
            <td style={{ padding:"7px 8px" }}>{r.method}</td><td style={{ padding:"7px 8px" }}>{r.carrierRef}</td><td style={{ padding:"7px 8px" }}>{r.loadedBy}</td>
          </tr>))}</tbody>
      </table>}
    </div>
  );
}

// ─── TRACE / RECALL ─────────────────────────────────────────────────────────
function traceDetail(orders, receiving, run){
  const sources=coffeeSources(orders, receiving, run);
  const ships=run.code?shipmentsFor(orders, run.code):[];
  const shipped=ships.reduce((s,x)=>s+(Number(x.qty)||0),0);
  return { sources, ships, shipped };
}

function printTrace(query, results, orders, receiving){
  const blocks=results.map(run=>{
    const { sources, ships, shipped }=traceDetail(orders, receiving, run);
    const src=sources.map(b=>`<tr><td>${esc(b.step)}</td><td>${esc(b.batch)} (${esc(b.poNumber)})</td><td>${esc(b.origin)}</td><td><b>${esc(b.bagMarks)}</b></td><td>${esc(b.bagsUsed||"?")}${b.planned?" (planned)":""}</td><td>${b.receipts.map(r=>`${esc(r.date)} · ${esc(r.supplier)} · DO ${esc(r.deliveryOrder||"—")}`).join("<br>")||"—"}</td></tr>`).join("");
    const pk=run.packLots.map(l=>`<tr><td>${esc(l.lotCode)}</td><td>${esc(l.item)}</td><td>${esc(l.qtyUsed||"")}</td><td>${esc(l.supplier)}</td><td>${esc(l.supplierLot)}</td></tr>`).join("");
    const sh=ships.map(s=>`<tr><td>${esc(s.date)}</td><td>${esc(s.customer)}</td><td>${esc(s.customerPO)}</td><td>${esc(s.qty)}</td><td>${esc(s.method)}</td><td>${esc(s.carrierRef)}</td><td>${esc(s.loadedBy)}</td></tr>`).join("");
    return `<div class="run"><h2>${esc(run.code||"(no code)")}</h2>
      <div class="meta">${esc(run.prod.productName)} · ${esc(run.po.customer)} · Our ${esc(run.po.poNumber)} line ${run.line} · Batch ${esc(run.prod.batchNumber)}${run.sourceBatch!==run.prod.batchNumber?` (coffee from ${esc(run.sourceBatch)})`:""}<br>
      Packed ${esc(run.packDate||"—")} · Best before ${esc(run.bestBefore||"—")} · Units produced <b>${esc(run.units||"?")}</b> · Units shipped <b>${shipped}</b>${run.customerBoxCode?` · Customer box code ${esc(run.customerBoxCode)}`:""}</div>
      <h3>Coffee &amp; ingredients (backward)</h3>${src?`<table><tr><th>Step</th><th>Batch</th><th>Origin</th><th>Bag marks / lot</th><th>Bags</th><th>Received</th></tr>${src}</table>`:"<p>No bag records on this line.</p>"}
      <h3>Packaging materials (backward)</h3>${(run.materialCodes||[]).length?`<p>Material known, delivery not recorded: <b>${run.materialCodes.map(esc).join(", ")}</b></p>`:""}${pk?`<table><tr><th>Packaging lot</th><th>Material</th><th>Units used</th><th>Supplier</th><th>Supplier lot</th></tr>${pk}</table>`:`${(run.materialCodes||[]).length?"":`<p>${run.legacyMaterial?`Recorded as text only: “${esc(run.legacyMaterial)}”`:"No packaging lots recorded."}</p>`}`}
      <h3>Shipped to (forward)</h3>${sh?`<table><tr><th>Date</th><th>Customer</th><th>Cust PO</th><th>Qty</th><th>How</th><th>Carrier/ref</th><th>Loaded by</th></tr>${sh}</table>`:"<p>No shipment recorded.</p>"}</div>`;
  }).join("");
  const html=`<!DOCTYPE html><html><head><title>Trace report ${esc(query)}</title><style>
    body{font-family:Arial,sans-serif;font-size:11px;color:#222;margin:24px}h1{font-size:18px;margin:0}h2{font-size:15px;margin:16px 0 4px;font-family:monospace}h3{font-size:11px;text-transform:uppercase;color:#666;margin:10px 0 4px}
    table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:3px 6px;text-align:left;vertical-align:top}th{background:#f3efe6}.run{page-break-inside:avoid;border-top:2px solid #a07820;margin-top:12px}.meta{color:#444}.tag{font-size:10px;border:1px solid #0d8b9e;color:#0d8b9e;padding:1px 5px;font-family:Arial}
    .sig{margin-top:28px;display:flex;gap:40px}.sig div{border-top:1px solid #999;padding-top:4px;width:220px}</style></head><body>
    <h1>Delicious Sips — Traceability / Mock Recall Report</h1>
    <div>Search: <b>${esc(query)}</b> · ${results.length} finished lot${results.length!==1?"s":""} · Printed ${esc(new Date().toLocaleString())}</div>
    ${blocks||"<p>No matching lots.</p>"}
    <div class="sig"><div>Performed by</div><div>Start / end time</div><div>Reviewed by</div></div>
    <script>window.onload=()=>window.print()<\/script></body></html>`;
  const old=document.getElementById("__trace_print__"); if(old) old.remove();
  const f=document.createElement("iframe"); f.id="__trace_print__"; f.style.cssText="position:fixed;top:-9999px;left:-9999px;width:900px;height:600px;border:none;";
  document.body.appendChild(f); f.contentDocument.open(); f.contentDocument.write(html); f.contentDocument.close();
  setTimeout(()=>f.remove(),10000);
}

export function TraceRecall({ orders, receiving, onBackfill, onOpenPO }){
  const [q,setQ]=useState("");
  const [busy,setBusy]=useState(false);
  const [msg,setMsg]=useState("");
  const results=useMemo(()=>searchRuns(orders,receiving,q),[orders,receiving,q]);
  const missing=countMissingCodes(orders);
  return (
    <div>
      <div style={{ fontSize:13, color:"rgba(255,255,255,0.5)", marginBottom:10 }}>Type anything printed on a bag or on paperwork: a finished lot code, best-by date, batch, green bag mark, DO #, packaging lot (e.g. DS5LBKM-2607A, or the supplier's lot), customer, or customer PO #.</div>
      <div style={{ display:"flex", gap:10, marginBottom:16 }}>
        <input autoFocus style={inp({fontSize:15,padding:"10px 14px"})} value={q} onChange={e=>setQ(e.target.value)} placeholder="e.g. 26334-0073A   ·   3-1743-0181   ·   DS5LBKM-2607A   ·   2027-11-30"/>
        <button disabled={!results.length} onClick={()=>printTrace(q,results,orders,receiving)} style={mkBtn(GOLD,{whiteSpace:"nowrap",opacity:results.length?1:0.4})}>🖨 Print report</button>
      </div>
      {q && <div style={{ fontSize:12, color:"rgba(255,255,255,0.45)", marginBottom:10 }}>{results.length} finished lot{results.length!==1?"s":""} found</div>}
      {results.slice(0,60).map(run=>{
        const { sources, ships, shipped }=traceDetail(orders, receiving, run);
        return (
          <div key={run.key} style={{ marginBottom:12, border:`1px solid ${GOLD}33`, borderRadius:10, padding:"12px 15px", background:"rgba(255,255,255,0.02)" }}>
            <div style={{ display:"flex", gap:12, alignItems:"center", flexWrap:"wrap" }}>
              <span style={{ fontFamily:"monospace", fontSize:17, fontWeight:700, color:GOLD }}>{run.code||"(no code)"}</span>
              <span style={{ fontSize:13 }}>{run.prod.productName}</span>
              <span style={{ fontSize:12, color:"rgba(255,255,255,0.5)" }}>{run.po.customer}</span>
              <button onClick={()=>onOpenPO(run.po.id)} style={{ background:"none", border:"none", color:PURPLE, cursor:"pointer", fontSize:12 }}>{run.po.poNumber} →</button>
              <span style={{ marginLeft:"auto", fontSize:12, color:"rgba(255,255,255,0.55)" }}>packed {run.packDate||"—"} · best by {run.bestBefore||"—"} · {run.units||"?"} made · {shipped} shipped</span>
            </div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))", gap:12, marginTop:10, fontSize:12 }}>
              <div><div style={{ ...lbl, color:ORANGE }}>Coffee & ingredients</div>
                {sources.length?sources.map((b,i)=><div key={i}><b style={{ color:ORANGE }}>{b.origin}</b> {b.bagMarks} <span style={{ color:"rgba(255,255,255,0.45)" }}>× {b.bagsUsed||"?"} · {b.step} {b.batch}{b.planned?" (planned)":""} · {b.receipts.map(r=>`DO ${r.deliveryOrder||"—"} ${r.supplier||""}`).join("; ")||"no receiving record"}</span></div>)
                  :<div style={{ color:RED }}>No bag records on this line</div>}
              </div>
              <div><div style={{ ...lbl, color:GOLD }}>Packaging</div>
                {run.packLots.length?run.packLots.map(l=><div key={l.lotId}><b style={{ color:GOLD, fontFamily:"monospace" }}>{l.lotCode}</b> {l.item}{l.qtyUsed?` × ${l.qtyUsed}`:""} · {l.supplier}{l.supplierLot?` lot ${l.supplierLot}`:""}</div>)
                  :(run.materialCodes||[]).length?null:<div style={{ color:"rgba(255,255,255,0.4)" }}>{run.legacyMaterial?`Text only: “${run.legacyMaterial}”`:"None recorded"}</div>}
                {(run.materialCodes||[]).map(c=><div key={c}><b style={{ color:GOLD, fontFamily:"monospace" }}>{c}</b> <span style={{ color:"rgba(255,255,255,0.45)" }}>delivery not recorded</span></div>)}
                {run.customerBoxCode && <div>Customer box code {run.customerBoxCode}</div>}
              </div>
              <div><div style={{ ...lbl, color:TEAL }}>Shipped to</div>
                {ships.length?ships.map(s=><div key={s.id}>{s.date} · {s.customer} · PO {s.customerPO||"—"} · <b>{s.qty}</b> · {s.method}</div>):<div style={{ color:"rgba(255,255,255,0.4)" }}>No shipment recorded</div>}
              </div>
            </div>
          </div>);
      })}

      <div style={{ marginTop:28, padding:14, border:"1px dashed rgba(255,255,255,0.15)", borderRadius:10 }}>
        <div style={{ fontSize:13, fontWeight:700, marginBottom:4 }}>Codes for past packaging runs</div>
        <div style={{ fontSize:12, color:"rgba(255,255,255,0.5)", marginBottom:10 }}>
          {missing ? `${missing} past packaging run${missing!==1?"s have":" has"} no finished lot code. This adds a code to each (from its pack date and batch). It only adds fields — nothing existing is changed or removed.` : "Every packaging run has a lot code."}
        </div>
        {missing>0 && <button disabled={busy} onClick={async()=>{ if(!window.confirm(`Add lot codes to ${missing} past packaging runs?`)) return; setBusy(true); try{ const n=await onBackfill(); setMsg(`✓ Added codes to ${n} runs.`); }catch(e){ setMsg("Error: "+e.message); } setBusy(false); }} style={mkBtn(TEAL,{opacity:busy?0.5:1})}>{busy?"Working…":"Add codes to past runs"}</button>}
        {msg && <span style={{ marginLeft:12, fontSize:12, color:GREEN }}>{msg}</span>}
      </div>
    </div>
  );
}

export function SetupNotice({ what }){
  return <div style={{ padding:24, border:`1px solid ${RED}55`, borderRadius:10, color:"#F5EDD8", fontSize:13 }}>
    The <code>{what}</code> table hasn't been created in the database yet. Run <code>supabase/traceability_setup.sql</code> in the Supabase SQL editor (it only adds new tables — existing data is untouched), then reload.
  </div>;
}
