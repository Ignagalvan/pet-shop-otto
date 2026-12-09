import http from 'node:http'
import fs from 'node:fs/promises'
const file=new URL('../outputs/otto-propuesta-entrega.html',import.meta.url)
http.createServer(async(req,res)=>{if(req.url!=='/'&&req.url!=='/otto-propuesta-entrega.html'){res.writeHead(404);res.end('No encontrado');return}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(await fs.readFile(file))}).listen(3152,'127.0.0.1',()=>console.log('Demo independiente: http://127.0.0.1:3152'))
