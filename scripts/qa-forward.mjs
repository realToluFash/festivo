import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

export function forwarder(target, name) {
  const upstream = new URL(target);
  const send = upstream.protocol === 'https:' ? httpsRequest : httpRequest;
  return (req, res, hold = 0) => {
    const out = send(
      {
        protocol: upstream.protocol,
        hostname: upstream.hostname,
        port: upstream.port,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, host: upstream.host },
      },
      (answer) => {
        answer.pause();
        let released = false;
        let closed = false;
        const pass = () => {
          if (closed) return;
          released = true;
          res.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(res);
        };
        const release = typeof hold === 'number' ? setTimeout(pass, hold) : hold.then(pass);
        res.on('close', () => {
          closed = true;
          if (typeof hold === 'number') clearTimeout(release);
          if (!released) answer.destroy();
        });
      },
    );
    out.on('error', (error) => {
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
      res.end(`${name}: ${error.message}\n`);
    });
    req.pipe(out);
  };
}
