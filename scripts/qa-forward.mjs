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
        const release = setTimeout(() => {
          released = true;
          res.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(res);
        }, hold);
        res.on('close', () => {
          clearTimeout(release);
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
