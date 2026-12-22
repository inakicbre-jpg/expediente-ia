import { writeFileSync } from "node:fs";

const FUENTES = [
  "https://news.google.com/rss/search?q=inteligencia+artificial&hl=es&gl=ES&ceid=ES:es",
  "https://feeds.weblogssl.com/xataka2",
  "https://feeds.weblogssl.com/genbeta",
  "https://hipertextual.com/feed"
];
const PALABRAS = /inteligencia artificial|\bIA\b|chatgpt|gemini|openai|anthropic|claude|robot|chatbot|modelo de lenguaje/i;
const esperar = ms => new Promise(r => setTimeout(r, ms));

function limpiar(t=""){return t.replace(/<!\[CDATA\[|\]\]>/g,"").replace(/<[^>]+>/g,"").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim();}
function foto(bloque){
  const m = bloque.match(/<media:content[^>]+url="([^"]+)"/)
         || bloque.match(/<media:thumbnail[^>]+url="([^"]+)"/)
         || bloque.match(/<enclosure[^>]+url="([^"]+)"[^>]*type="image/)
         || bloque.match(/<img[^>]+src="([^"]+)"/);
  const url = m ? m[1].replace(/&amp;/g,"&") : "";
  return /^https?:\/\//.test(url) ? url : "";
}
async function titulares(){
  const lista=[];
  for(const url of FUENTES){
    try{
      const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36","Accept":"application/rss+xml, application/xml, text/xml"}});
      const xml=await r.text();
      let encontrados=0;
      for(const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)){
        const bloque=m[1];
        const titulo=limpiar(bloque.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
        const enlace=limpiar(bloque.match(/<link>([\s\S]*?)<\/link>/)?.[1]);
        const fuente=limpiar(bloque.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1])||new URL(url).hostname.replace("www.","");
        if(titulo&&enlace&&PALABRAS.test(titulo)){lista.push({titulo,enlace,fuente,imagen:foto(bloque)});encontrados++;}
      }
      console.log(url,"->",encontrados,"titulares de IA");
    }catch(e){console.error("Fallo en",url,e.message);}
  }
  const vistos=new Set();
  return lista.filter(n=>{const k=n.titulo.toLowerCase().slice(0,60);if(vistos.has(k))return false;vistos.add(k);return true;})
              .sort((a,b)=>(b.imagen?1:0)-(a.imagen?1:0)).slice(0,14);
}

const noticias=await titulares();
console.log("Titulares totales:",noticias.length,"con foto:",noticias.filter(n=>n.imagen).length);
if(noticias.length===0) throw new Error("Ninguna fuente dio titulares de IA. Revisa las fuentes.");

const prompt=`Eres el editor de EXPEDIENTE IA, un periódico digital llamativo sobre inteligencia artificial.
Te doy titulares reales de hoy, cada uno con un número id. Elige los 6 más impactantes (si hay menos de 6, usa todos) y escribe la edición en español.

REGLAS INNEGOCIABLES:
- "id": el número exacto del titular elegido. No inventes ids.
- "hecho": solo lo que dice el titular, sin inventar datos, cifras ni declaraciones.
- "teoria": especulación entretenida y claramente hipotética, en tono conspiranoico divertido, empezando por "¿Y si...?" o "Hay quien se pregunta si...". Nunca afirmes la teoría como verdad. Nada de acusar a personas concretas de delitos ni de teorías sobre salud, elecciones o grupos protegidos.
- "titular": llamativo y con gancho, pero sin afirmar como hecho algo que no esté en el titular original.
- "importancia": una frase de por qué le importa a una persona normal.
- La lista "noticias" NUNCA puede ir vacía.

Responde SOLO con JSON válido:
{"noticias":[{"id":1,"titular":"","hecho":"","teoria":"","importancia":""}]}

TITULARES DE HOY:
${noticias.map((n,i)=>`id ${i+1}. ${n.titulo} | ${n.fuente}`).join("\n")}`;

const modelos=["gemini-3.8-flash","gemini-3.5-flash-lite"];
let datos=null, ultimoError=null;
for(const modelo of modelos){
  for(let intento=1; intento<=4 && !datos; intento++){
    try{
      console.log("Probando",modelo,"intento",intento);
      const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`,{
        method:"POST",
        headers:{"Content-Type":"application/json","x-goog-api-key":process.env.GEMINI_API_KEY},
        body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json"}})
      });
      if(!r.ok) throw new Error(modelo+" HTTP "+r.status+" "+(await r.text()).slice(0,300));
      const j=await r.json();
      const parsed=JSON.parse(j.candidates[0].content.parts[0].text);
      if(!Array.isArray(parsed.noticias)||parsed.noticias.length===0) throw new Error(modelo+" devolvió la lista vacía");
      datos=parsed;
    }catch(e){
      console.error(e.message);
      ultimoError=e;
      if(intento<4){console.log("Esperando 25 segundos antes de reintentar...");await esperar(25000);}
    }
  }
  if(datos) break;
}
if(!datos) throw ultimoError;

const edicion=datos.noticias.slice(0,6).map(n=>{
  const original=noticias[n.id-1]||{};
  return {titular:n.titular,hecho:n.hecho,teoria:n.teoria,importancia:n.importancia,
          fuente:original.fuente||"Prensa",url:original.enlace||"#",imagen:original.imagen||""};
});
const fecha=new Date().toLocaleDateString("es-ES",{day:"numeric",month:"long",year:"numeric",timeZone:"Europe/Madrid"}).toUpperCase();
writeFileSync("noticias.json",JSON.stringify({fecha,noticias:edicion},null,2));
console.log("Edición guardada:",edicion.length,"noticias,",edicion.filter(n=>n.imagen).length,"con foto");
