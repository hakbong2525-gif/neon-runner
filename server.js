const express = require('express');
const http = require('http');
const os = require('os');
const { WebSocketServer } = require('ws');
const QRCode = require('qrcode');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.static('public'));

// 처음 주소로 들어오면 게임 화면으로
app.get('/', (req, res) => res.redirect('/game.html'));

// 내 컴퓨터의 와이파이 주소 찾기 (내 컴퓨터에서 켤 때만 씀)
function getIP() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list) {
      if (n.family === 'IPv4' && !n.internal) return n.address;
    }
  }
  return 'localhost';
}
const PORT = process.env.PORT || 3000; // 온라인 서버는 PORT를 정해 줌
const IP = getIP();

// 게임 화면에 보여줄 QR 이미지 (방 번호가 들어간 폰 조종기 주소)
app.get('/qr', async (req, res) => {
  const room = String(req.query.room || '').replace(/[^A-Z0-9]/gi, '').slice(0, 8);
  let host = req.get('host');
  // 내 컴퓨터에서 localhost로 열었으면 폰이 들어올 수 있게 와이파이 주소로 바꿈
  if (/^(localhost|127\.0\.0\.1)/.test(host)) host = `${IP}:${PORT}`;
  const proto = req.get('x-forwarded-proto') || req.protocol;
  const url = `${proto}://${host}/pad.html?room=${room}`;
  res.type('png');
  res.send(await QRCode.toBuffer(url, { width: 300 }));
});

// 방마다 따로: 같은 방 번호끼리만 신호를 주고받음
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  ws.room = (q.get('room') || '').toUpperCase();
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (msg) => {
    if (!ws.room) return;
    for (const client of wss.clients) {
      if (client !== ws && client.room === ws.room && client.readyState === 1) client.send(msg.toString());
    }
  });
});

// 끊긴 연결 정리 + 온라인 서버가 연결을 끊지 않게 주기적으로 신호
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

server.listen(PORT, () => {
  console.log(`게임 화면: http://localhost:${PORT}/game.html`);
  console.log(`(폰은 게임 화면의 QR을 찍으세요)`);
});
