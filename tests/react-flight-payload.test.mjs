import {describe,expect,it} from 'vitest'
import {extractInitialFlight} from '../scripts/lib/react-flight.mjs'

describe('initial React Flight extraction',()=>{
  it('concatenates only type-1 chunks and decodes JSON string escapes',()=>{
    const first='1:{"children":["home"]}\\n'
    const second='2:{"props":{"title":"café"}}\\n'
    const html=`<script>self.__next_f.push([0]);self.__next_f.push([1,${JSON.stringify(first)}]);self.__next_f.push([2,"ignored"]);self.__next_f.push([1,${JSON.stringify(second)}]);</script>`
    const result=extractInitialFlight(html)
    expect(result.calls).toBe(4)
    expect(result.chunkCount).toBe(2)
    expect(result.payload).toBe(first+second)
    expect(result.rawBytes).toBe(Buffer.byteLength(first+second,'utf8'))
    expect(result.standaloneGzipBytes).toBeGreaterThan(0)
  })

  it('does not mistake marker-like text inside a Flight string for another push',()=>{
    const payload='1:["quote \\" and bracket ] and self.__next_f.push([1,\\\"fake\\\"])]" ]'
    const html=`<script>self.__next_f.push([1,${JSON.stringify(payload)}]);</script>`
    const result=extractInitialFlight(html)
    expect(result.calls).toBe(1)
    expect(result.chunkCount).toBe(1)
    expect(result.payload).toBe(payload)
  })

  it('returns an empty measurement when the document has no Flight bootstrap',()=>{
    const result=extractInitialFlight('<html><body>static page</body></html>')
    expect(result.calls).toBe(0)
    expect(result.chunkCount).toBe(0)
    expect(result.rawBytes).toBe(0)
  })

  it('fails closed on malformed Next Flight push calls',()=>{
    expect(()=>extractInitialFlight('<script>self.__next_f.push([1,"broken")</script>')).toThrow('Malformed Next Flight push')
  })
})
