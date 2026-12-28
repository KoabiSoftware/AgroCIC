import type { Worksheet } from 'exceljs';
import {BadRequestException} from '@nestjs/common';
import { readSoilWorkbook,hashOriginal } from './soil-workbook';

// Only verified, independent workbooks may be evaluated. No eval, names,
// arbitrary functions, macros, links, or external network access.
export const officialWorkbookHashes = {
 cafe:'b825af941c30120be31bee3c021ef32ec16c93f1898bf48c5aa1b6d97a26c8f3',
 cacao:'f5cf10f131b8b7fcc12cde3f9c340ce99ed0043a26fce70206703eb8800e2ff9',
 arroz:'90dffe3be376ba362e1a43574535b1710aa6a36f08e8abbd5b3553bca8f52956'
} as const;
type Value=number|string|boolean|null;
type Node=()=>Value;
const addr=/^\$?[A-Z]{1,3}\$?[1-9][0-9]{0,3}$/i;
function finite(v:number){if(!Number.isFinite(v))throw new Error('nonfinite');return v;}
function num(v:Value):number {if(v==null)return 0;if(typeof v==='boolean')return Number(v);if(typeof v==='number')return v;if(v!==''&&Number.isFinite(Number(v)))return Number(v);throw new Error('numeric input required');}
function compare(a:Value,b:Value):number{
 if(a===null)a=typeof b==='string'?'':typeof b==='boolean'?false:0;
 if(b===null)b=typeof a==='string'?'':typeof a==='boolean'?false:0;
 if(typeof a==='string'&&typeof b==='string')return a.toUpperCase().localeCompare(b.toUpperCase());
 if(typeof a===typeof b)return a===b?0:a<b?-1:1;
 const rank=(v:Value)=>typeof v==='number'?0:typeof v==='string'?1:2;
 return rank(a)-rank(b);
}
class Parser {
 private index=0;
 private tokens:string[];
 constructor(formula:string, private readonly cell:(id:string)=>Value){
  const matched=formula.match(/"(?:[^"]|"")*"|\$?[A-Za-z]+\$?\d+|\d+(?:\.\d*)?(?:[Ee][+-]?\d+)?|\.\d+(?:[Ee][+-]?\d+)?|[A-Za-z_]+|<>|<=|>=|[(),+\-*/^%=<>]|\s+/g)??[];
  if(matched.join('')!==formula||formula.length>10000)throw new Error('Unsupported formula');
  this.tokens=matched.filter(t=>!/^\s+$/.test(t));
 }
 peek(){return this.tokens[this.index];}
 eat(t:string){if(this.peek()===t){this.index++;return true;}return false;}
 expect(t:string){if(!this.eat(t))throw new Error('Expected '+t);}
 next(){const t=this.tokens[this.index++];if(t==null)throw new Error('Unexpected end');return t;}
 parse():Node{const value=this.expr();if(this.peek()!==undefined)throw new Error('Unsupported suffix');return value;}
 expr():Node{
  const a=this.add(); const op=this.peek();
  if(!['=','<>','<','>','<=','>='].includes(op))return a;
  this.next();const b=this.add();return ()=>{const c=compare(a(),b());return ({'=':c===0,'<>':c!==0,'<':c<0,'>':c>0,'<=':c<=0,'>=':c>=0})[op]!;};
 }
 add():Node{let n=this.mul();while(['+','-'].includes(this.peek())){const a=n,op=this.next(),b=this.mul();n=()=>finite(op==='+'?num(a())+num(b()):num(a())-num(b()));}return n;}
 mul():Node{let n=this.power();while(['*','/'].includes(this.peek())){const a=n,op=this.next(),b=this.power();n=()=>finite(op==='*'?num(a())*num(b()):num(a())/num(b()));}return n;}
 power():Node{let n=this.unary();while(this.eat('^')){const a=n,b=this.unary();n=()=>finite(num(a())**num(b()));}return n;}
 unary():Node{if(this.eat('-')){const n=this.unary();return ()=>-num(n());}if(this.eat('+'))return this.unary();let n=this.atom();while(this.eat('%')){const a=n;n=()=>num(a())/100;}return n;}
 atom():Node{
  if(this.eat('(')){const x=this.expr();this.expect(')');return x;}
  const raw=this.next(),t=raw.toUpperCase();
  if(/^"/.test(raw))return ()=>raw.slice(1,-1).replace(/""/g,'"');
  if(/^(?:\d|\.\d)/.test(raw))return ()=>finite(Number(raw));
  if(addr.test(t))return ()=>this.cell(t.replace(/\$/g,''));
  if(t==='TRUE'||t==='FALSE')return ()=>t==='TRUE';
  this.expect('(');const args:Node[]=[];
  if(!this.eat(')')){do{args.push(this.expr());}while(this.eat(','));this.expect(')');}
  if(t==='IF'&&(args.length===2||args.length===3))return ()=>Boolean(args[0]())?args[1]():args[2]?.()??false;
  if(t==='AND'&&args.length)return ()=>args.map(a=>a()).every(Boolean);
  throw new Error('Unsupported function '+t);
 }
}
export function evaluateOfficialSheet(sheet:Worksheet,overrides:Record<string,number>={}) {
 const stack=new Set<string>(),memo=new Map<string,Value>();
 for(const [key,value] of Object.entries(overrides)){
  if(!addr.test(key)||!Number.isFinite(value)||sheet.getCell(key).formula||typeof sheet.getCell(key).value!=='number')throw new BadRequestException('Solo se permiten entradas numéricas originales, nunca fórmulas.');
 }
 const compute=(id:string):Value=>{
  if(Object.hasOwn(overrides,id))return overrides[id];
  if(memo.has(id))return memo.get(id)!;
  if(stack.has(id)||stack.size>100)throw new Error('Circular formula');
  stack.add(id);
  try{
   const c=sheet.getCell(id);
   if(c.isMerged&&c.master.address!==id)return compute(c.master.address);
   let v:Value;
   if(c.formula)v=new Parser(c.formula,compute).parse()()??0;
   else if(c.value===null||c.value===undefined)v=null;
   else if(['number','string','boolean'].includes(typeof c.value))v=c.value as Value;
   else throw new Error('Unrecognized cell value');
   memo.set(id,v);return v;
  }finally{stack.delete(id);}
 };
 const rows:{cell:string;formula:string;value:Value;cached:Value;matches:boolean;error?:string}[]=[];
 sheet.eachRow(row=>row.eachCell(c=>{
  if(!c.formula)return;
  const cached=['number','string','boolean'].includes(typeof c.result)?c.result as Value:null;
  try{
   const value=compute(c.address);
   const matches=typeof value==='number'&&typeof cached==='number'?Math.abs(value-cached)<=1e-8*Math.max(1,Math.abs(cached)):value===cached;
   rows.push({cell:c.address,formula:c.formula,value,cached,matches});
  }catch(error){rows.push({cell:c.address,formula:c.formula,value:null,cached,matches:false,error:error instanceof Error?error.message:'Formula error'});}
 }));
 return rows;
}
export async function inspectOfficialWorkbook(bytes:Buffer){
 const sha256=hashOriginal(bytes);
 const crop=Object.entries(officialWorkbookHashes).find(([,hash])=>hash===sha256)?.[0];
 if(!crop)throw new BadRequestException('Este libro no es uno de los tres originales independientes verificados.');
 const book=await readSoilWorkbook(bytes);
 return {crop,sha256,sheets:book.worksheets.map((sheet,index)=>{
  const rows=evaluateOfficialSheet(sheet);
  // The original sheets explicitly mark these empty cached formula results as type str.
  const emptyAddresses=crop==='cacao'?['S17','T17','N37']:['S18','T18','N38'];
  const typedEmpty=(r:typeof rows[number])=>emptyAddresses.includes(r.cell)&&r.value===''&&r.cached===null&&!r.error;
  // Never send the original person/parcel labels or cached sample measurements in the summary.
  return {sheet:index+1,total:rows.length,matches:rows.filter(r=>r.matches || typedEmpty(r)).length,mismatches:rows.filter(r=>!r.matches && !typedEmpty(r)).map(r=>({cell:r.cell,error:r.error??'Resultado distinto del valor guardado'}))};
 })};
}
