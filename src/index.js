import { DurableObject } from "cloudflare:workers";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Ruta WebSocket: todas las conexiones entran a la misma instancia de DO
    if (url.pathname === "/ws") {
      const id = env.REIDIMORSE_ROOM.idFromName("global");
      const stub = env.REIDIMORSE_ROOM.get(id);
      return stub.fetch(request);
    }

    // El resto lo sirve el frontend estático
    return env.ASSETS.fetch(request);
  }
};

export class ReidiMorseRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sessions = new Map();
  }

  async fetch(request) {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);

    const sessionId = crypto.randomUUID();
    server.serializeAttachment({ sessionId });
    this.sessions.set(server, { sessionId });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    let data;
    try {
      data = JSON.parse(message);
    } catch {
      return;
    }

    if (data.type === "register") {
      const attachment = ws.deserializeAttachment();
      if (attachment) {
        attachment.code = data.code;
        ws.serializeAttachment(attachment);
      }
      return;
    }

    if (data.type === "send") {
      for (const [conn] of this.sessions.entries()) {
        if (conn.readyState !== WebSocket.OPEN) continue;
        const attachment = conn.deserializeAttachment();
        if (attachment && attachment.code === data.to) {
          conn.send(JSON.stringify({
            type: "receive",
            from: data.from,
            morse: data.morse,
            latin: data.latin,
            ts: Date.now()
          }));
        }
      }
    }
  }

  async webSocketClose(ws, code, reason, wasClean) {
    this.sessions.delete(ws);
    ws.close(code, reason);
  }
}
