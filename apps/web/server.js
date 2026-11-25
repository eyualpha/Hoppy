const path = require('path');
process.chdir(__dirname);

const http = require('http');
const next = require('next');

const port = parseInt(process.env.PORT || '3002', 10);
const dev = process.env.NODE_ENV !== 'production';
const app = next({ dev, dir: __dirname });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    const server = http.createServer((req, res) => {
      handle(req, res);
    });

    server.listen(port, '0.0.0.0', (err) => {
      if (err) throw err;
      console.log(`> Hoppy Frontend ready on http://localhost:${port}`);
      console.log(`> Environment: ${dev ? 'development' : 'production'}`);
    });
  })
  .catch((err) => {
    console.error('Failed to start Hoppy frontend server:', err);
    process.exit(1);
  });
