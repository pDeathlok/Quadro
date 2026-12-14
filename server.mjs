import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError } from './storage.mjs';
import { createPlanStore,maxPlanBytes,planIdPattern } from './plan-store.mjs';

import {workshopInventory} from './inventory-store.mjs';

const root=fileURLToPath(new URL('.',import.meta.url));
const planDir=process.env.QUADRO_PLANS_DIR ? resolve(process.env.QUADRO_PLANS_DIR) : join(root,'plans');
const store=createPlanStore(planDir);
const inventory=workshopInventory(planDir,store);
const port=Number(process.env.QUADRO_PORT??4317);
const api='/api/v1';
const planRoute=new RegExp('^'+api+'/plans/('+planIdPattern+')$');
const assetRoute=/^\/assets\/[\w.-]+\.(js|css)$/;
const contentTypes={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};

function json(response,status,data,headers={}) {
  response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});
  response.end(JSON.stringify(data));
}

async function requestPlan(request) {
  if (request.headers['content-type']?.split(';',1)[0]!=='application/json') {
    throw new ApiError(415,'unsupported_content','请选择 JSON 方案。');
  }
  if (Number(request.headers['content-length'])>maxPlanBytes) {
    request.resume();
    throw new ApiError(413,'plan_too_large','方案文件超过 2 MB。');
  }
  const chunks=[];
  let size=0;
  for await (const chunk of request.iterator({destroyOnReturn:false})) {
    size+=chunk.length;
    if (size>maxPlanBytes) {
      request.resume();
      throw new ApiError(413,'plan_too_large','方案文件超过 2 MB。');
    }
    chunks.push(chunk);
  }
  try {return JSON.parse(Buffer.concat(chunks));}
  catch {throw new ApiError(400,'invalid_json','无法读取 JSON 方案。');}
}

async function serveFile(response,requestPath,method) {
  const start=requestPath==='/' || requestPath==='/index.html';
  const type=start?'html':requestPath.slice(requestPath.lastIndexOf('.')+1);
  if (!start && !assetRoute.test(requestPath)) return false;
  try {
    const file=await readFile(join(root,'frontend','dist',start?'index.html':requestPath.slice(1)));
    response.writeHead(200,{'Content-Type':contentTypes['.'+type],
      'Cache-Control':start?'no-cache':'public, max-age=31536000, immutable'});
    response.end(method==='HEAD'?undefined:file);
    return true;
  } catch (error) {
    if (error.code==='ENOENT') return false;
    throw error;
  }
}

async function handle(request,response) {
  const listeningPort=server.address().port;
  const hosts=['127.0.0.1:'+listeningPort,'localhost:'+listeningPort];
  if (!hosts.includes(request.headers.host)) throw new ApiError(403,'invalid_host','请通过本机工坊网址访问。');
  const {method}=request;
  const origin=request.headers.origin;
  if (!['GET','HEAD'].includes(method) && origin && !hosts.map((host)=>'http://'+host).includes(origin)) {
    throw new ApiError(403,'invalid_origin','请从工坊页面保存方案。');
  }
  const pathname=new URL(request.url,'http://'+request.headers.host).pathname;
  const match=pathname.match(planRoute);

  if (pathname===api+'/health' && method==='GET') return json(response,200,{app:'quadro-workshop'});
  if (pathname===api+'/inventory') {
    if (method==='GET') return json(response,200,await inventory.read());
    if (method==='PUT') {
      const revision=request.headers['if-match']?.match(/^"([a-f0-9]{64})"$/)?.[1];
      if (!revision) throw new ApiError(428,'revision_required','请先读取共享库存。');
      return json(response,200,await inventory.save(revision,await requestPlan(request)));
    }
  }
  if (pathname===api+'/plans') {
    if (method==='GET') return json(response,200,await store.list());
    if (method==='POST') {
      const record=await store.create(await requestPlan(request));
      return json(response,201,record,{Location:api+'/plans/'+record.id,ETag:'"'+record.revision+'"'});
    }
  }
  if (match) {
    const [,id]=match;
    if (method==='GET') {
      const record=await store.read(id);
      return json(response,200,record,{ETag:'"'+record.revision+'"'});
    }
    if (method==='PUT') {
      const revision=request.headers['if-match']?.match(/^"([a-f0-9]{64})"$/)?.[1];
      if (!revision) throw new ApiError(428,'revision_required','请先打开方案再保存。');
      const record=await store.save(id,revision,await requestPlan(request));
      return json(response,200,record,{ETag:'"'+record.revision+'"'});
    }
  }
  if (['GET','HEAD'].includes(method) && await serveFile(response,pathname,method)) return;
  throw new ApiError(404,'not_found','找不到该页面或方案。');
}

const server=createServer({requestTimeout:20_000},(request,response)=>{
  response.setHeader('X-Content-Type-Options','nosniff');
  response.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  handle(request,response).catch((error)=>{
    const request_id=randomUUID();
    if (!(error instanceof ApiError)) console.error(request_id,error);
    if (!response.destroyed && !response.writableEnded) json(response,error.status??500,
      {error:{code:error.code&&error instanceof ApiError?error.code:'server_error',message:error.status?error.message:'保存失败，请检查方案目录和服务器。',request_id}});
  });
});

server.on('error',(error)=>{
  console.error(error.code==='EADDRINUSE'?'工坊端口 '+port+' 已被占用。':error.message);
  process.exitCode=1;
});
server.listen(port,'127.0.0.1',()=>{
  const url='http://127.0.0.1:'+server.address().port;
  console.log('QUADRO 工坊 '+url);
  console.log('方案目录 '+planDir);
  if (process.argv.includes('--open') && process.platform==='darwin') execFile('/usr/bin/open',[url]);
});
