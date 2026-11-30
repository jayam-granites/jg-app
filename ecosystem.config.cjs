const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const root = __dirname
const logs = path.join(root, 'logs')
fs.mkdirSync(logs, { recursive: true })

// PM2 runs as a daemon; resolve real .exe paths instead of relying on shell PATH.
function resolveExe(name, extraDirs = []) {
  const env = {
    ...process.env,
    PATH: [...extraDirs, process.env.PATH || ''].join(path.delimiter),
  }
  const output = execFileSync('where.exe', [name], {
    env,
    encoding: 'utf8',
    windowsHide: true,
  })
  const found = output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => /\.exe$/i.test(line))
  if (!found) throw new Error(`${name} was not found in PATH`)
  return found
}

const bun = resolveExe('bun.exe', [path.join(process.env.USERPROFILE || '', '.bun', 'bin')])
const caddy = resolveExe('caddy.exe', [
  path.join(process.env.ProgramFiles || '', 'Caddy'),
  'C:\\Caddy',
])

// Better Auth only accepted one origin; WEB_ORIGINS lets every local access URL work.
const lanOrigins = Object.values(os.networkInterfaces())
  .flat()
  .filter((address) => address && address.family === 'IPv4' && !address.internal)
  .map((address) => `http://${address.address}`)
const hostname = os.hostname()
const webOrigins = [
  'http://jgapp.local',
  'http://api.jgapp.local',
  'http://localhost',
  'http://127.0.0.1',
  `http://${hostname}`,
  `http://${hostname}.local`,
  ...lanOrigins,
]

module.exports = {
  apps: [
    {
      name: 'jgapp-web',
      // Direct .exe + direct entry file avoids nested `bun run` children on Windows.
      script: bun,
      args: ['--env-file=apps/api/.env', path.join(root, 'apps', 'api', 'src', 'prod-server.ts')],
      cwd: root,
      interpreter: 'none',
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      kill_timeout: 10000,
      restart_delay: 2000,
      out_file: path.join(logs, 'jgapp-web-out.log'),
      error_file: path.join(logs, 'jgapp-web-error.log'),
      log_file: path.join(logs, 'jgapp-web.log'),
      time: true,
      env: {
        // Canonical public origin behind Caddy; .env values are left untouched.
        BETTER_AUTH_URL: 'http://jgapp.local',
        WEB_ORIGINS: webOrigins.join(','),
      },
    },
    {
      name: 'jgapp-caddy',
      script: caddy,
      args: ['run', '--config', 'Caddyfile', '--adapter', 'caddyfile'],
      cwd: root,
      interpreter: 'none',
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      kill_timeout: 5000,
      restart_delay: 2000,
      out_file: path.join(logs, 'jgapp-caddy-out.log'),
      error_file: path.join(logs, 'jgapp-caddy-error.log'),
      log_file: path.join(logs, 'jgapp-caddy.log'),
      time: true,
    },
  ],
}
