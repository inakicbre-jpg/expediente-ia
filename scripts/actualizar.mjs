import { writeFileSync } from "node:fs";

const FUENTES = [
  "https://news.google.com/rss/search?q=inteligencia+artificial&hl=es&gl=ES&ceid=ES:es",
  "https://news.google.com/rss/search?q=IA+robots+chatbots&hl=es&gl=ES&ceid=ES:es"
];

function limpiar(t=""){return t.replace(/<!\[CDATA\[|\]\]>/g,"").replace(/<[^>]+>/g,"").trim();}
async function titulares(){
  const lista=[];
  for(const url of FUENTES){
    const xml=await (await fetch(url)).text();
    for(const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)){
      const bloque=m[1];
      const titulo=limpiar(bloque.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
      const enlace=limpiar(bloque.match(/<link>([\s\S]*?)<\/link>/)?.[1]);
      const fuente=limpiar(bloque.match(/<source[^>]*>([\s\S]*?)<\/source>/)?.[1])||"Prensa";
      if(titulo&&enlace) lista.push({titulo,enlace,fuente});
    }
  }
  const vistos=new Set();
  return lista.filter(n=>{const k=n.titulo.toLowerCase().slice(0,60);if(vistos.has(k))return false;vistos.add(k);return true;}).slice(0,14);
}

const noticias=await titulares();
const prompt=`Eres el editor de EXPEDIENTE IA, un periódico digital llamativo sobre inteligencia artificial.
Te doy titulares reales de hoy. Elige los 6 más impactantes y escribe la edición en español.

REGLAS INNEGOCIABLES:
- "hecho": solo lo que dice el titular, sin inventar datos, cifras ni declaraciones.
- "teoria": especulación entretenida y claramente hipotética, en tono conspiranoico divertido, empezando por "¿Y si...?" o "Hay quien se pregunta si...". Nunca afirmes la teoría como verdad. Nada de acusar a personas concretas de delitos ni de teorías sobre salud, elecciones o grupos protegidos.
- "titular": llamativo y con gancho, pero sin afirmar como hecho algo que no esté en el titular original.
- "importancia": una frase de por qué le importa a una persona normal.
- Conserva "fuente" y "url" exactos de cada noticia elegida.

Responde SOLO con JSON válido:
{"noticias":[{"titular":"","hecho":"","teoria":"","importancia":"","fuente":"","url":""}]}

TITULARES DE HOY:
${noticias.map((n,i)=>`${i+1}. ${n.titulo} | ${n.fuente} | ${n.enlace}`).join("\n")}`;

const modelos=["gemini-3.8-flash","gemini-3.5-flash-lite"];
let datos=null, ultimoError=null;
for(const modelo of modelos){
  try{
    const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`,{
      method:"POST",
      headers:{"Content-Type":"application/json","x-goog-api-key":process.env.GEMINI_API_KEY},
      body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json"}})
    });
    if(!r.ok) throw new Error(modelo+" HTTP "+r.status+" "+(await r.text()).slice(0,300));
    const j=await r.json();
    datos=JSON.parse(j.candidates[0].content.parts[0].text);
    break;
  }catch(e){console.error(e);ultimoError=e;}
}
if(!datos) throw ultimoError;

const fecha=new Date().toLocaleDateString("es-ES",{day:"numeric",month:"long",year:"numeric",timeZone:"Europe/Madrid"}).toUpperCase();
writeFileSync("noticias.json",JSON.stringify({fecha,noticias:datos.noticias.slice(0,6)},null,2));
console.log("Edición guardada:",datos.noticias.length,"noticias");
