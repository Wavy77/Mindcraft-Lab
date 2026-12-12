import { randomUUID } from 'node:crypto';
import { BodyClient } from '../../src/native/body_client.js';

/** Concept-only bridge: no command router, planner, task, teleop, or motor imports. */
export function isLocalConceptRequest(req, host, mutate=true) {
  const local=new Set(['127.0.0.1','::1']);
  const expected=['127.0.0.1','localhost','[::1]'].map(name=>`${name}:${req.socket.localPort}`);
  return (local.has(host)||host==='localhost')&&local.has(req.socket.remoteAddress)&&expected.includes(req.headers.host)
    &&(!mutate||req.headers.origin===`http://${req.headers.host}`&&req.headers['content-type']?.split(';')[0]==='application/json');
}
export function createConceptAttentionControl({makeBody=()=>new BodyClient({peerRole:'CONCEPT_MONITOR',requestTimeoutMs:2000}),timeoutMs=2500}={}) {
  return async function control(input={}) {
    if(Object.keys(input).some(k=>k!=='intensity')||Object.hasOwn(input,'intensity')
      &&(typeof input.intensity!=='number'||!Number.isFinite(input.intensity)||input.intensity<0||input.intensity>1)) {
      const error=new Error('Intensity must be a number from 0 to 1.');error.statusCode=400;throw error;
    }
    const body=makeBody(),requestId=randomUUID();let timer,listener;
    const response=new Promise((resolve,reject)=>{
      listener=payload=>{if(payload.request_id===requestId)resolve(payload.primitive_attention);};
      body.on('concept.attention.response',listener);
      timer=setTimeout(()=>reject(new Error('Concept attention response timed out.')),timeoutMs);
    });
    // Avoid an unhandled response rejection if connection/ack fails first.
    response.catch(()=>{});
    try {
      await body.connect();
      const [status]=await Promise.all([response,body.request('concept.attention.request',{
        request_id:requestId,operation:Object.hasOwn(input,'intensity')?'set_exploration':'status',...input,
      })]);
      return {available:true,primitive_attention:status};
    }catch(error){error.statusCode??=503;throw error;}
    finally{clearTimeout(timer);body.off('concept.attention.response',listener);body.close();}
  };
}
