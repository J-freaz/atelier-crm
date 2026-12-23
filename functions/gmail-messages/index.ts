import {createMailHandler} from './handler.mjs';
// Release explicitly approved; set NANAYE_GMAIL_SEND_ENABLED=false to suspend sending.
Deno.serve(createMailHandler({readCharter:()=>Deno.readFile(new URL('./Nanaye-Charte-Agences-2027.pdf',import.meta.url)),env:(name:string)=>name==='NANAYE_GMAIL_SEND_ENABLED'?(Deno.env.get(name)||'true'):Deno.env.get(name)}));
