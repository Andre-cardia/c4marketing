// Handler Evolution real em VM sem fetch. Cliente de banco e segredo de teste simulados.
import assert from 'node:assert/strict'
import { webcrypto } from 'node:crypto'
import { runInNewContext } from 'node:vm'
import { build } from 'vite'

const [{output}] = await build({
  configFile: false, envFile: false, logLevel: 'error',
  plugins: [{
    name: 'cliente-em-memoria', enforce: 'pre',
    resolveId(id) { if (id.startsWith('https://esm.sh/@supabase/')) return '\0mock' },
    load(id) { if (id === '\0mock') return 'export const createClient = () => globalThis.client' },
  }],
  build: { write: false, lib: { entry: 'supabase/functions/evolution-webhook/index.ts', formats: ['es'] } },
})
const calls = []
const seen = new Set()
let nextResult
const acknowledged = new Set()
const writes = []
const client = {
  from(table) {
    if (table === 'crm_chat_instances' || table === 'crm_chat_messages') {
      const filters = {}
      return {
        select() { return this },
        eq(field, value) { filters[field] = value; return this },
        maybeSingle() {
          if (table === 'crm_chat_instances') {
            assert.deepEqual(filters, { evolution_instance_name:'demo' })
            return {data:{id:1,evolution_instance_name:'demo'}}
          }
          assert.deepEqual(filters, { instance_id:1, external_message_id:'saida' })
          return {data:{id:'original'}}
        },
      }
    }
    // Qualquer acesso a contatos ou conversas em uma repetição falha neste teste.
    assert.equal(table, 'crm_chat_webhook_events')
    return {
      insert({event_key}) {
        this.duplicate = seen.has(event_key)
        seen.add(event_key)
        return this
      },
      select(){ return this },
      single(){ return this.duplicate ? {error:{code:'23505'}} : {data:{id:'evento'}} },
      update({status}){ writes.push(status); return this },
      eq(){ return {error:null} },
    }
  },
  rpc(name, input) {
    assert.equal(name,'apply_chat_receipt')
    calls.push({...input})
    if (nextResult) {
      const result = nextResult
      nextResult = null
      return result
    }
    const key = JSON.stringify(input)
    if (acknowledged.has(key)) return {data:false}
    acknowledged.add(key)
    return {data:true}
  },
}
let handler
runInNewContext(output.find(x => x.type === 'chunk').code, {
  crypto:webcrypto, TextEncoder, URL, Response, client,
  Deno:{serve:fn=>{handler=fn},env:{get:k=>k==='EVOLUTION_WEBHOOK_TOKEN'?'teste':null}},
})
const key = {remoteJid:'00000000@s.whatsapp.net', fromMe:true, id:'saida'}
const receipt = {key, status:'DELIVERY_ACK'}
async function emit(data, instance='demo', token='teste', event='messages.update') {
  const response = await handler(new Request('https://local.invalid/hook?instance=demo', {
    method:'POST', headers:{'x-webhook-token':token},
    body:JSON.stringify({event, instance, data}),
  }))
  return {status:response.status,...await response.json()}
}
assert.equal((await emit(receipt,'demo','outro')).status,401)
assert.equal((await emit(receipt,'outra')).ignored,true)
const invalid=[
  {id:'saida',status:'read'},
  {key:{id:key.id, fromMe:true}, status:'read'},
  {key:{...key,fromMe:false},status:'READ'},
  {key:{...key,fromMe:'false'},status:'READ'},
  {key:{...key,remoteJid:'100@g.us'},status:'READ'},
  {...receipt,instanceName:'outra'},
  {...receipt,keyId:'outra'},
  {...receipt,remoteJid:'111@s.whatsapp.net'},
  {key, status:'UNREAD'}, {key,status:'NOT_DELIVERED'}, {key,status:'pending'},
]
assert.equal((await emit(invalid)).ignored,true)
assert.equal(calls.length,0)
nextResult = {data:false}
assert.equal((await emit(receipt)).ignored,true)
assert.equal((await emit(receipt)).processed,1)
assert.equal((await emit(receipt)).processed,0)
assert.deepEqual(writes.slice(-2),['ignored','processed'])
assert.deepEqual(calls,Array(3).fill({
  p_instance_name:'demo',p_recipient_jid:key.remoteJid,p_external_id:key.id,p_status:'delivered',
}))
const batch = [{keyId:key.id,remoteJid:key.remoteJid,fromMe:true,status:'READ'},...invalid]
nextResult = {error:{message:'falha simulada'}}
assert.equal((await emit(batch)).status,500)
assert.equal((await emit(batch)).processed,1)
assert.deepEqual(writes.slice(-2),['error','processed'])
assert.equal(calls[4].p_status,'read')
assert.equal(calls.length,5)
for (const event of ['messages.upsert','send.message']) {
  const echo = {...receipt,message:{conversation:'Prévia antiga'}}
  assert.equal((await emit(echo,'demo','teste',event)).processed,0)
  assert.equal((await emit(echo,'demo','teste',event)).processed,0)
}
assert.equal(calls.length,9)
assert.equal(acknowledged.size,2)
console.log('5E OK · recibo antecipado, falha transitória, repetição e ecos sem alteração da prévia. Sem envio.')
