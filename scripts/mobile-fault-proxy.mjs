// A relay between a simulated phone and a local test server that can lose the connection on
// request, for the device tests of both phone apps. It only ever listens and connects on this
// machine. Start the server with VERGE_ORIGIN=http://127.0.0.1:3100 PORT=3110, then:
//   node scripts/mobile-fault-proxy.mjs 3100 3110 3199
//   POST http://127.0.0.1:3199/<mode>   normal | down | lose-reply
// "down" refuses everything. "lose-reply" lets the next change through to the server and then
// drops the connection before the phone hears back; after that the relay is normal again.
import { createServer, request } from 'node:http';

const [listen, target, control] = process.argv.slice(2).map(Number);
if (![listen, target, control].every((p) => p > 1023 && p < 65536)) throw new Error('Give three ports.');
const modes = ['normal', 'down', 'lose-reply'];
let mode = 'normal';

createServer((req, res) => {
  if (mode === 'down') { req.socket.destroy(); return; }
  const losing = mode === 'lose-reply' && req.method === 'POST';
  if (losing) mode = 'normal';
  const onward = request({ host: '127.0.0.1', port: target, method: req.method, path: req.url, headers: req.headers }, (reply) => {
    if (losing) { reply.resume(); reply.on('end', () => req.socket.destroy()); return; }
    res.writeHead(reply.statusCode, reply.headers); reply.pipe(res);
  });
  onward.on('error', () => req.socket.destroy());
  req.pipe(onward);
}).listen(listen, '127.0.0.1');
createServer((req, res) => {
  const asked = req.url.slice(1);
  if (req.method === 'POST' && modes.includes(asked)) mode = asked;
  res.end(mode);
}).listen(control, '127.0.0.1', () => console.log(`relay ${listen} -> ${target}, control ${control}`));
