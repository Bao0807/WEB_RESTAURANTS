import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer
} from '@nestjs/websockets';
import { RealtimeEvent, type RealtimeEventName } from '@restaurant/shared';
import { Server, Socket } from 'socket.io';

@WebSocketGateway({
  namespace: 'realtime',
  cors: {
    origin: '*'
  }
})
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer()
  server?: Server;

  handleConnection(client: Socket) {
    client.emit('system.connected', {
      socketId: client.id,
      namespace: '/realtime',
      events: RealtimeEvent
    });
  }

  @SubscribeMessage('system.ping')
  handlePing(@ConnectedSocket() client: Socket, @MessageBody() payload: unknown) {
    client.emit('system.pong', {
      payload,
      timestamp: new Date().toISOString()
    });
  }

  emitEvent(event: RealtimeEventName, payload: unknown) {
    this.server?.emit(event, payload);
  }
}
