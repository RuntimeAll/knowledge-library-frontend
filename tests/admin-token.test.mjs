import assert from 'node:assert/strict'
import test from 'node:test'
import { getToken, removeToken, setToken } from '../src/utils/auth.js'

// Run the installed js-cookie serializer against a document-like boundary.
// Test values only. Reloading the app reads the cookie without writing a new one.
function browser(t, protocol) {
  const writes = []
  let now = Date.UTC(2030, 0, 1)
  const jar = new Map()
  t.mock.method(Date, 'now', () => now)
  globalThis.location = { protocol }
  globalThis.document = {
    get cookie() {
      return [...jar].filter(([, entry]) => entry.expires > now)
        .map(([name, entry]) => name + '=' + entry.value).join('; ')
    },
    set cookie(line) {
      const [pair, ...attributes] = line.split('; ')
      const [name, value] = pair.split('=')
      const attrs = Object.fromEntries(attributes.map(item => {
        const [key, val] = item.split('=')
        return [key.toLowerCase(), val ?? true]
      }))
      writes.push({ name, ...attrs })
      if (attrs.secure && protocol !== 'https:') return
      jar.set(name, { value, expires: attrs.expires ? Date.parse(attrs.expires) : Infinity })
    }
  }
  t.after(() => {
    delete globalThis.document
    delete globalThis.location
  })
  return {
    writes,
    advance: seconds => { now += seconds * 1000 },
    restart() {
      for (const [name, entry] of jar) {
        if (entry.expires === Infinity) jar.delete(name)
      }
    }
  }
}

test('admin login persists for seven days on HTTPS, with no extension on read', t => {
  const { writes, advance, restart } = browser(t, 'https:')
  setToken('session-one')
  assert.deepEqual(writes, [{
    name: 'Admin-Token', path: '/', secure: true, samesite: 'Lax',
    expires: new Date(Date.now() + 7 * 86400000).toUTCString()
  }])
  restart()
  advance(7 * 86400 - 1)
  assert.equal(getToken(), 'session-one')
  assert.equal(writes.length, 1)
  advance(1)
  assert.equal(getToken(), undefined)
})

for (const protocol of ['http:', 'https:']) {
  test('renewed login and explicit cookie removal on ' + protocol, t => {
    const { writes, advance, restart } = browser(t, protocol)
    setToken('old-session')
    advance(86400)
    setToken('new-session')
    restart()
    advance(6 * 86400)
    assert.equal(getToken(), 'new-session')
    removeToken()
    restart()
    assert.equal(getToken(), undefined)
    const deletion = writes.at(-1)
    assert.ok(Date.parse(deletion.expires) < Date.now())
    assert.equal(deletion.secure, protocol === 'https:' ? true : undefined)
    for (const key of ['name', 'path', 'secure', 'samesite']) {
      assert.equal(deletion[key], writes[1][key])
    }
  })
}
