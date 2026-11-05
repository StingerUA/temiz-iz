const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.RUNNER_TEMP+'/browser-ai/node_modules/playwright');
const dir=path.resolve('browser-lab');
const server=http.createServer((req,res)=>{
 const name=path.basename(new URL(req.url,'http://localhost').pathname)||'litter.html';
 const file=path.join(dir,name);
 if(!fs.existsSync(file))return res.writeHead(404).end();
 const ext=path.extname(name);res.setHeader('Content-Type',ext==='.html'?'text/html':ext==='.jpg'?'image/jpeg':ext==='.js'?'text/javascript':'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(8787,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 const page=await browser.newPage();
 page.on('console',msg=>console.log('BROWSER',msg.type(),msg.text().slice(0,200)));
 for(const name of ['litter','face']){
  await page.goto('http://127.0.0.1:8787/'+name+'.html',{waitUntil:'load',timeout:90000});
  const result=await Promise.race([page.evaluate(()=>window.runTest()),new Promise((_,reject)=>setTimeout(()=>reject(Error(name+' timeout')),60000))]);
  console.log(name,JSON.stringify(result));
  if(name==='face' && !(result.portrait>0&&result.empty===0))throw Error('face detection smoke test failed');
  if(name==='litter' && result.length!==4)throw Error('litter output mismatch');
 }
 await browser.close();server.close();
})().catch(e=>{console.error(e);server.close();process.exit(1);});
