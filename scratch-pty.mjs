import * as pty from 'node-pty';
try {
  const p = pty.spawn('cat', [], { cwd: process.cwd() });
  p.onData((d) => console.log('data', JSON.stringify(d)));
  p.write('x\r');
  setTimeout(() => { p.kill(); process.exit(); }, 500);
} catch (e) {
  console.log('ERR', e.message);
}
