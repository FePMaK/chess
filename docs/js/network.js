export class NetworkClient {
  constructor(onMessage) {
    this.onMessage = onMessage;
    this.ws = null;
    this.queue = [];
  }

  connect(onOpen) {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}`;

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (this.ws.readyState === WebSocket.OPEN && onOpen) onOpen();
      else if (onOpen) this.queue.push(onOpen);
      return;
    }

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (onOpen) onOpen();
      while (this.queue.length > 0) {
        const fn = this.queue.shift();
        try {
          fn();
        } catch (_) {}
      }
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (this.onMessage) this.onMessage(msg);
      } catch (_) {}
    });

    ws.addEventListener('close', () => {
      if (this.ws === ws) this.ws = null;
    });

    ws.addEventListener('error', () => {
      if (this.onMessage) {
        this.onMessage({ type: 'ERROR', message: 'Ошибка соединения с сервером' });
      }
    });
  }

  send(payload) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(payload));
  }
}