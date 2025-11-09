// This file MUST exist at src/types/fastify.d.ts
// It augments the 'fastify' module with WebSocket types.

// Import the type we need from the original package
import { SocketStream } from '@fastify/websocket';

// Use 'declare module' to add to Fastify's existing types
declare module 'fastify' {
  // 1. Tell Fastify that 'websocket: true' is a valid option
  interface RouteOptions {
    websocket?: boolean;
  }

  // 2. Define the WebSocket handler's signature
  type WebSocketHandler = (
    connection: SocketStream,
    req: FastifyRequest
  ) => void;

  // 3. Overload the 'RouteOptions' interface
  // This tells TypeScript: "IF websocket is true, THEN the handler MUST be a WebSocketHandler"
  interface RouteOptions<
    RawServer extends RawServerDefault = RawServerDefault,
    RawRequest extends IncomingMessage = IncomingMessage,
    RawReply extends ServerResponse = ServerResponse,
    RouteGeneric extends RouteGenericInterface = RouteGenericInterface,
    ContextConfig = unknown,
    SchemaCompiler = FastifySchema,
    TypeProvider = FastifyTypeProviderDefault,
    Logger = FastifyBaseLogger
  > {
    websocket?: boolean;
    handler: websocket extends true
      ? WebSocketHandler
      : RouteHandlerMethod<
          RawServer,
          RawRequest,
          RawReply,
          RouteGeneric,
          ContextConfig,
          SchemaCompiler,
          TypeProvider,
          Logger
        >;
  }
}