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
    // Recuperar conexiones tras hibernación
    this.sessions = new Map();
  }

  async fetch(request) {
    const upgrade = request.headers.get("Upgrade");
    if (!upgrade || upgrade !== "websocket") {
      return new Response("Expected WebSocket", { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // Hibernation API: acepta la conexión y permite que DO duerma
    this.ctx.acceptWebSocket(server);

    // Adjuntar un ID de sesión para recuperar estado tras hibernación
    const sessionId = crypto.randomUUID();
    server.serializeAttachment({ sessionId });
    this.sessions.set(server, { sessionId });

    return new Response(null, { status: 101, webSocket: client });
  }

  // Se llama cuando un cliente envía un mensaje
  async webSocketMessage(ws, message) {
    let data;
    try {
      data = JSON.parse(message);
    } catch {
      return;
    }

    // data = { type: "send", from, to, morse, latin }
    if (data.type === "send") {
      // Reenviar a TODOS los clientes conectados cuyo código coincida con "to"
      for (const [conn, meta] of this.sessions.entries()) {
        if (conn.readyState !== WebSocket.OPEN) continue;

        // El cliente debe haberse registrado con su código primero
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

    // data = { type: "register", code }
    if (data.type === "register") {
      const attachment = ws.deserializeAttachment();
      if (attachment) {
        attachment.code = data.code;
        ws.serializeAttachment(attachment);
      }
    }
  }

  async webSocketClose(ws, code, reason, wasClean) {
    this.sessions.delete(ws);
    ws.close(code, reason);
  }
}
