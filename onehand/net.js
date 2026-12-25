'use strict';
// server.js와의 연결
const Net = {
  ws: null,
  open(role, onMessage, onClose) {
    this.close();
    const ws = this.ws = new WebSocket(`ws://${location.host}/ws?role=${role}`);
    ws.onmessage = e => { if (this.ws === ws) onMessage(JSON.parse(e.data)); };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; onClose(); } };
  },
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); },
  close() { const ws = this.ws; this.ws = null; if (ws) ws.close(); },
};
