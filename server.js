import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distDir = path.join(__dirname, 'dist');
const port = Number(process.env.PORT) || 3000;

const app = express();

app.use(express.static(distDir));

app.use((req, res, next) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    res.sendFile(path.join(distDir, 'index.html'));
    return;
  }
  next();
});

app.listen(port, '0.0.0.0', () => {
  console.log(`Rewind server running at http://0.0.0.0:${port}`);
});
