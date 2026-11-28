Deno.serve(async(req:Request)=>{
 const reply=(status:number,data:unknown)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 const token=req.headers.get("X-Device-Token");
 if(!token||token.length<16||token.length>256)return reply(401,{error:"unauthorized"});
 if(!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))return reply(415,{error:"json_required"});
 try{
 const reader=req.body?.getReader(); if(!reader)return reply(400,{error:"invalid_body"});
 let size=0;const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4096){await reader.cancel();return reply(413,{error:"payload_too_large"});}chunks.push(value);}
 let body;try{body=JSON.parse(await new Blob(chunks).text());}catch{return reply(400,{error:"invalid_json"});}
 if(!body||typeof body!=="object"||Array.isArray(body))return reply(400,{error:"invalid_body"});
 const {poste_id,evento_id,registrado_em,movimento_pir,intensidade,falha}=body;
 if(!Number.isInteger(poste_id)||poste_id<=0||poste_id>2147483647||typeof evento_id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(evento_id)||typeof registrado_em!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(registrado_em)||!Number.isFinite(Date.parse(registrado_em))||typeof movimento_pir!=="boolean"||![0,50,100].includes(intensidade)||typeof falha!=="boolean")return reply(400,{error:"invalid_fields"});
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,"0")).join("");
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return reply(500,{error:"configuration_error"});
 const res=await fetch(url+"/rest/v1/rpc/receber_telemetria",{method:"POST",headers:{"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({p_poste:poste_id,p_hash:hash,p_evento:evento_id,p_data:registrado_em,p_pir:movimento_pir,p_intensidade:intensidade,p_falha:falha})});
 if(!res.ok){console.error("ingestion_rpc_failed",res.status);return reply(503,{error:"storage_unavailable"});}
 const result=await res.json();
 switch(result){case "inserted":return reply(201,{status:result});case "duplicate":return reply(200,{status:result});case "unauthorized":return reply(401,{error:result});case "invalid":return reply(400,{error:result});case "conflict":return reply(409,{error:result});default:return reply(500,{error:"unexpected_result"});}
 }catch{ return reply(503,{error:"temporarily_unavailable"}); }
});