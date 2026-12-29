// Serve the actual static build on an ephemeral loopback port. Tests use
// independent browser profiles so storage and permissions cannot leak.
import { preview } from 'vite'
import { spawn } from 'node:child_process'
import { once } from 'node:events'

const browser = process.argv.includes('--webkit') ? 'webkit' : 'chrome'
const tests = ['menus', 'browser', 'touch', 'continue', 'photo', 'audio']
if (browser === 'chrome') tests.push('delivery', 'recovery')
const server = await preview({
  configFile: false,
  base: './',
  preview: { host: '127.0.0.1', port: 0, open: false },
})
try {
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
  for (const name of tests) {
    console.log('Running', name, 'in', browser)
    const child = spawn(process.execPath, ['tests/' + name + '.mjs', url], {
      env: { ...process.env, FLOP_BROWSER: browser },
      stdio: 'inherit',
    })
    const [code] = await once(child, 'exit')
    if (code !== 0) throw new Error(name + ' failed in ' + browser)
  }
} finally {
  await server.close()
}
