import { build } from 'esbuild';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if(process.platform!=='win32'||process.arch!=='x64'||process.versions.node.split('.')[0]!=='24')throw new Error('Build the Windows installer on Windows x64 using Node.js 24.');
await fs.access(path.join(root,'licenses',`node-${process.version}-LICENSE.txt`));
await build({
  entryPoints: [path.join(root, 'server/index.ts')],
  outfile: path.join(root, 'build/server.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node24',
  packages: 'external',
  sourcemap: false,
});

if (process.platform === 'win32') {
  const runtimeDir = path.join(root, 'build/server-runtime');
  const modulesDir = path.join(runtimeDir, 'modules');
  await fs.rm(runtimeDir, { recursive: true, force: true });
  await fs.mkdir(modulesDir, { recursive: true });
  await fs.copyFile(process.execPath, path.join(runtimeDir, 'node.exe'));
  await fs.copyFile(path.join(root, 'build/server.cjs'), path.join(runtimeDir, 'server.cjs'));
  const require = createRequire(import.meta.url);
  const Sqlite = require('better-sqlite3');
  const check = new Sqlite(':memory:');
  check.close();
  const lock = JSON.parse(await fs.readFile(path.join(root, 'package-lock.json'), 'utf8'));
  const pending = ['better-sqlite3', 'express'].map(name => locatePackage('', name, lock.packages));
  if(pending.some(value=>!value))throw new Error('Required runtime dependencies are missing from package-lock.json.');
  const requiredPaths=new Set(pending);
  const included = new Set();
  while (pending.length) {
    const relative = pending.pop();
    if (!relative || included.has(relative)) continue;
    included.add(relative);
    const pkg = lock.packages[relative];
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
      const dependency = locatePackage(relative, name, lock.packages);
      const optional=Object.hasOwn(pkg.optionalDependencies??{},name);
      if(!dependency&&!optional)throw new Error(`Missing runtime dependency: ${name}`);
      if (dependency) {pending.push(dependency);if(!optional)requiredPaths.add(dependency);}
    }
  }
  for (const relative of included) {
    const source = path.join(root, relative);
    const destination = path.join(modulesDir, relative.slice('node_modules/'.length));
    try { await fs.access(source); } catch { if(requiredPaths.has(relative))throw new Error(`Install the missing runtime dependency: ${relative}`);continue; }
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.cp(source, destination, { recursive: true, dereference: true });
  }
  const pkg=JSON.parse(await fs.readFile(path.join(root,'package.json'),'utf8'));
  await fs.writeFile(path.join(runtimeDir,'runtime-manifest.json'),JSON.stringify({appVersion:pkg.version,nodeVersion:process.version,nodeAbi:process.versions.modules,platform:process.platform,arch:process.arch,dependencies:[...included].sort().map(key=>({path:key,version:lock.packages[key].version}))},null,2)+'\n');
}

function locatePackage(from, name, packages) {
  let base = from;
  while (true) {
    const candidate = base ? `${base}/node_modules/${name}` : `node_modules/${name}`;
    if (packages[candidate]) return candidate;
    const marker = base.lastIndexOf('/node_modules/');
    if (marker >= 0) base = base.slice(0, marker);
    else if (base.startsWith('node_modules/')) base = '';
    else break;
  }
  return undefined;
}
