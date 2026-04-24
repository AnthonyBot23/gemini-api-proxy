const http = require('http');
const https = require('https');
const { URL } = require('url');

const TARGET = 'generativelanguage.googleapis.com';
const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  
  const options = {
    hostname: TARGET,
    port: 443,
    path: url.pathname + url.search,
    method: req.method,
    headers: { ...req.headers, host: TARGET },
  };
  
  // Remove proxy-specific headers
  delete options.headers['x-forwarded-for'];
  delete options.headers['x-forwarded-proto'];
  
  const proxyReq = https.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });
  
  proxyReq.on('error', (err) => {
    console.error('Proxy error:', err.message);
    res.writeHead(502);
    res.end('Bad Gateway');
  });
  
  req.pipe(proxyReq);
});

// Handle WebSocket upgrade
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url, `wss://${TARGET}`);
  
  const options = {
    hostname: TARGET,
    port: 443,
    path: url.pathname + url.search,
    method: req.method,
    headers: { ...req.headers, host: TARGET },
  };
  
  delete options.headers['x-forwarded-for'];
  delete options.headers['x-forwarded-proto'];
  
  const proxyReq = https.request(options);
  
  proxyReq.on('upgrade', (proxyRes, proxySocket, proxyHead) => {
    proxySocket.on('error', (err) => {
      console.error('Proxy WS error:', err.message);
      socket.destroy();
    });
    
    socket.on('error', (err) => {
      console.error('Client WS error:', err.message);
      proxySocket.destroy();
    });
    
    socket.write(
      `HTTP/1.1 ${proxyRes.statusCode} ${proxyRes.statusMessage}\r\n` +
      Object.entries(proxyRes.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n') +
      '\r\n\r\n'
    );
    
    if (proxyHead.length > 0) socket.write(proxyHead);
    if (head.length > 0) proxySocket.write(head);
    
    proxySocket.pipe(socket);
    socket.pipe(proxySocket);
  });
  
  proxyReq.on('error', (err) => {
    console.error('Proxy WS upgrade error:', err.message);
    socket.destroy();
  });
  
  proxyReq.end();
});

server.listen(PORT, () => {
  console.log(`Gemini API proxy listening on port ${PORT}`);
});
