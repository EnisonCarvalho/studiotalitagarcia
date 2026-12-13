import { brl } from './booking-rules';
import type { attendanceReport, financeReport } from './finance';
export type ReportSheet = { name: string; headers: string[]; rows: (string | number)[][] };
export function financialSheets(r:ReturnType<typeof financeReport>):ReportSheet[] {
 const detail=(kind:string)=>r.rows.filter(e=>kind==='expense'?e.kind!=='revenue':e.kind==='revenue').map(e=>[e.occurred_on,e.customer_name,e.service_name,e.description,e.amount_cents/100,e.category,e.origin==='automatic'?'Automático':'Manual',e.note]);
 return [{name:'Resumo',headers:['Indicador','Valor (R$)'],rows:[['Receitas',r.revenue/100],['Despesas',r.expenses/100],['Lucro',r.profit/100]]},
 {name:'Receitas',headers:['Data','Cliente','Serviço','Descrição','Valor (R$)','Categoria','Origem','Observação'],rows:detail('revenue')},
 {name:'Despesas',headers:['Data','Cliente','Serviço','Descrição','Valor (R$)','Categoria','Origem','Observação'],rows:detail('expense')},
 {name:'Fluxo de Caixa',headers:['Data','Descrição','Entrada (R$)','Saída (R$)','Saldo (R$)'],rows:r.cash.map(e=>[e.occurred_on,e.description,e.incoming/100,e.outgoing/100,e.balance/100])}];
}
export function attendanceSheets(r:ReturnType<typeof attendanceReport>):ReportSheet[] {return [
 {name:'Resumo',headers:['Indicador','Quantidade'],rows:[['Atendimentos realizados',r.total]]},
 {name:'Categorias',headers:['Categoria','Quantidade'],rows:r.categories.map(e=>[e.name,e.value])},
 {name:'Serviços',headers:['Serviço','Quantidade'],rows:r.services.map(e=>[e.name,e.value])},
 {name:'Histórico',headers:['Cliente','Serviço','Categoria','Data e hora (Fortaleza)','Valor original (R$)','Status','Origem'],rows:r.rows.map(e=>[e.customer_name,e.service_name,e.category,new Date(e.starts_at).toLocaleString('pt-BR',{timeZone:'America/Fortaleza'}),e.total_cents/100,'Concluído',e.origin])}];}
async function deliver(blob:Blob,name:string) {
 const file=new File([blob],name,{type:blob.type});
 if(matchMedia('(pointer: coarse)').matches&&navigator.canShare?.({files:[file]})) {
  try {await navigator.share({files:[file],title:name});return;} catch(e){if(e instanceof DOMException&&e.name==='AbortError')return;}
 }
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export async function makeExcel(sheets:ReportSheet[],period:string) {
 const {default:ExcelJS}=await import('exceljs');const book=new ExcelJS.Workbook();book.creator='Studio Talita Garcia';
 for(const s of sheets) {const ws=book.addWorksheet(s.name);ws.addRow(['Studio Talita Garcia',period]);ws.addRow(s.headers);ws.getRow(2).font={bold:true};s.rows.forEach(row=>ws.addRow(row));ws.columns.forEach((c,i)=>{c.width=i===3?38:24;if(s.headers[i]?.includes('(R$)')) c.numFmt='#,##0.00';});}
 const bytes=await book.xlsx.writeBuffer();return new Blob([new Uint8Array(bytes)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
export async function makePdf(sheets:ReportSheet[],period:string) {
 const {PDFDocument,StandardFonts,rgb}=await import('pdf-lib');const doc=await PDFDocument.create();const font=await doc.embedFont(StandardFonts.Helvetica);const bold=await doc.embedFont(StandardFonts.HelveticaBold);
 const safe=(text:string)=>[...text].map(c=>{try{font.encodeText(c);return c;}catch{return '?';}}).join('');
 for(const sheet of sheets) {
  let page=doc.addPage([595.28,841.89]);let y=795;
  const header=()=>{page.drawText('Studio Talita Garcia',{x:36,y:795,size:17,font:bold,color:rgb(.38,.28,.25)});page.drawText(safe(`${sheet.name} | ${period}`),{x:36,y:772,size:10,font});y=746;};header();
  const line=(text:string,size=10,heavy=false)=>{if(y<48){page=doc.addPage([595.28,841.89]);header();}page.drawText(safe(text),{x:36,y,size,font:heavy?bold:font});y-=15;};
  if(!sheet.rows.length)line('Nenhum registro neste período.');
  for(const row of sheet.rows){row.forEach((value,i)=>{const label=sheet.headers[i]??'';const formatted=typeof value==='number'&&label.includes('(R$)')?brl(Math.round(value*100)):String(value);const words=safe(`${label}: ${formatted}`).split(' ');let text='';for(const word of words){if(font.widthOfTextAtSize(`${text} ${word}`,10)>520){line(text);text=word;}else{text=text?`${text} ${word}`:word;}}line(text);});y-=10;}
 }
 const bytes=await doc.save();return new Blob([new Uint8Array(bytes)],{type:'application/pdf'});
}
export async function exportReport(format:'pdf'|'xlsx',sheets:ReportSheet[],period:string,name:string) {const blob=format==='pdf'?await makePdf(sheets,period):await makeExcel(sheets,period);await deliver(blob,`${name}.${format}`);}
