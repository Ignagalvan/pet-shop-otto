import http from 'node:http'
import fs from 'node:fs/promises'
const file=new URL('../outputs/otto-excel-integrado-comparacion.html',import.meta.url)
http.createServer(async(req,res)=>{if(!['/','/otto-excel-integrado-comparacion.html'].includes(req.url)){res.writeHead(404);res.end('No encontrado');return}try{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(await fs.readFile(file))}catch{res.writeHead(500);res.end('No se pudo abrir la propuesta')}}).listen(3153,'127.0.0.1',()=>console.log('Comparación de planilla: http://127.0.0.1:3153'))
