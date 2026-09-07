import express from 'express';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Server } from 'socket.io';
import { enterSchema, type ClientEvents, type ServerEvents, type Reply } from '../shared/protocol';
import { RoomManager } from './rooms';
import { BotRunner } from './bot-runner';

type Ack = (reply: Reply) => void;
export function createHokmServer(options: { botDelayMs?: number } = {}) {
 const app=express();
 app.disable('x-powered-by');
 app.use((_req,res,next)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self' ws: wss:; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  next();
 });
 app.get('/health',(_req,res)=>{res.setHeader('Cache-Control','no-store');res.json({ok:true});});
 app.use(express.static(resolve('dist/client'),{index:'index.html'}));
 const server=createServer(app);
 const io=new Server<ClientEvents,ServerEvents>(server,{
  maxHttpBufferSize:8192,
  allowRequest:(request,callback)=>{
   const origin=request.headers.origin;
   if(!origin) {callback(null,true);return;}
   try {
    const parsed=new URL(origin);
    const allowed=process.env.PUBLIC_ORIGIN ? parsed.origin===new URL(process.env.PUBLIC_ORIGIN).origin : parsed.host===request.headers.host;
    callback(allowed?null:'Origin not allowed',allowed);
   } catch {callback('Origin not allowed',false);}
  },
 });
 const manager=new RoomManager();
 const publish=(code:string|null)=>{
  if(code) {
   for(const view of manager.views(code)) io.to(view.socketId).emit('state',view.state);
   bots.update(code);
  }
 };
 const bots=new BotRunner(manager,publish,options.botDelayMs);
 const sweep=setInterval(()=>{for(const code of manager.expire())publish(code);},1000);
 sweep.unref();
 io.on('connection',socket=>{
  let windowStart=Date.now();let count=0;
  const run=(ack:Ack,action:()=>Extract<Reply,{ok:true}>)=>{
   // No acknowledgement means no action: malformed events cannot silently mutate a game.
   if(typeof ack!=='function') return;
   if(Date.now()-windowStart>10000){windowStart=Date.now();count=0;}
   if(++count>60){ack({ok:false,error:'Too many actions. Please wait a few seconds.'});return;}
   const oldCode=manager.roomCode(socket.id);
   try { const reply=action();publish(manager.roomCode(socket.id));ack(reply); }
   catch(error) {ack({ok:false,error:error instanceof Error?error.message:'Unable to complete that action.'});}
   finally {if(oldCode && oldCode!==manager.roomCode(socket.id))publish(oldCode);}
  };
  socket.on('create',(input,ack)=>run(ack,()=>{
   const parsed=enterSchema.omit({code:true}).safeParse(input);
   if(!parsed.success)throw new Error('Enter a name between 1 and 24 characters.');
   return {ok:true,...manager.create(socket.id,parsed.data.name)};
  }));
  socket.on('join',(input,ack)=>run(ack,()=>{
   const parsed=enterSchema.required({code:true}).safeParse(input);
   if(!parsed.success)throw new Error('Enter a name and a six-character room code.');
   return {ok:true,...manager.join(socket.id,parsed.data.name,parsed.data.code)};
  }));
  socket.on('resume',(input,ack)=>run(ack,()=>{
   const entry=manager.resume(socket.id,input);
   if(entry.replacedSocketId){
    const old=io.sockets.sockets.get(entry.replacedSocketId);
    old?.emit('replaced');old?.disconnect(true);
   }
   return {ok:true,credentials:entry.credentials,state:entry.state};
  }));
  socket.on('command',(input,ack)=>run(ack,()=>({ok:true,state:manager.command(socket.id,input)})));
  socket.on('leave',ack=>run(ack,()=>{manager.leave(socket.id);return {ok:true};}));
  socket.on('disconnect',()=>{const code=manager.roomCode(socket.id);manager.disconnect(socket.id);publish(code);});
 });
 async function close() {
  clearInterval(sweep);
  bots.close();
  const closing=new Promise<void>(done=>io.close(()=>done()));
  server.closeAllConnections();
  await closing;
 }
 return {server,io,close};
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
 const app=createHokmServer();
 const port=Number(process.env.PORT ?? 3001);
 if(!Number.isInteger(port) || port<1 || port>65535) throw new Error('PORT must be between 1 and 65535.');
 app.server.listen(port,'0.0.0.0',()=>console.log('Hokm server listening on http://localhost:'+port));
 const shutdown=()=>{void app.close().then(()=>process.exit(0));};
 process.once('SIGINT',shutdown);process.once('SIGTERM',shutdown);
}
